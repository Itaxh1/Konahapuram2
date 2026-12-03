"use client"

import { useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { IS_PHONE, TEX_TIER, groundMaskTexture, groundVariationTexture, seeded } from "./textures"

// Wind-blown grass blades in a square patch that travels with the camera.
// Each blade has a fixed spot in the world (its root, wrapped into the patch), so grass doesn't
// slide as you walk: blades simply appear at the far edge and fade out behind.
// A mask painted from the paths and building footprints keeps grass off the walkways.

const WORLD = 300 // the mask covers -150..150 on x and z (the walkable area)

// Places with no grass, matching the layout in village-scene.jsx: [x, z, radius]
const CLEARINGS = [
  [0, 0, 20.5], // temple plaza and its ring path
  [26, 26, 9.4], // koi pond
  [50, 0, 6.8], // machiya
  [50, -50, 6.8],
  [50, 50, 6.8],
  [-50, 50, 6.8],
  [28, -28, 6.8],
  [-50, -50, 6.5], // pagoda
  [-50, 0, 7.5], // shrine
  [12, -61, 5.8], // forge
  [0, 50, 12.5], // market square
  [-30, 70, 11], // bandit camp
  [0, 76, 10], // training ground
  [-9.6, -36, 4.5], // ramen stall
]
// [x, z, width, depth] rectangles
const RECTS = [[-26, 26, 17.2, 12.2]] // rock garden
// Trodden earth: the ring around the plaza and the ground in front of each building. [x, z, radius]
const EARTH = [
  [0, 0, 19.6],
  [50, 0, 6],
  [50, -50, 6],
  [50, 50, 6],
  [-50, 50, 6],
  [28, -28, 6],
  [-50, -50, 6],
  [-50, 0, 6.6],
  [12, -61, 5.4],
  [0, 50, 13.2],
  [-30, 70, 10.4],
  [0, 76, 9.6],
]

/** The painted ground layout (grass, earth, worn verges), shared by the grass blades and the ground. */
export const layoutMask = (paths) => groundMaskTexture(paths, { clearings: CLEARINGS, rects: RECTS, dirt: EARTH, world: WORLD })

// One merged geometry of many blades. Each blade: 3 quads tapering to a tip, unit height.
function bladesGeometry(count, size, seed) {
  const r = seeded(seed)
  const VERTS = 7
  const position = new Float32Array(count * VERTS * 3)
  const normal = new Float32Array(count * VERTS * 3)
  const root = new Float32Array(count * VERTS * 2)
  const blade = new Float32Array(count * VERTS * 3)
  const index = new Uint32Array(count * 5 * 3)
  const levels = [0, 0.38, 0.72]
  for (let i = 0; i < count; i++) {
    const rx = r() * size
    const rz = r() * size
    const angle = r() * Math.PI
    const ca = Math.cos(angle)
    const sa = Math.sin(angle)
    const width = 0.016 + r() * 0.02
    const height = 0.2 + r() * 0.3 + (r() > 0.93 ? 0.22 : 0)
    const leanA = r() * Math.PI * 2
    const lean = 0.05 + r() * 0.14
    const variation = r()
    let v = i * VERTS
    const put = (x, y) => {
      position[v * 3] = x * ca
      position[v * 3 + 1] = y
      position[v * 3 + 2] = x * sa
      normal[v * 3 + 1] = 1 // lit like the ground beneath, so blades blend in instead of flickering
      root[v * 2] = rx
      root[v * 2 + 1] = rz
      blade[v * 3] = height
      blade[v * 3 + 1] = Math.cos(leanA) * lean
      blade[v * 3 + 2] = Math.sin(leanA) * lean
      v++
    }
    for (const y of levels) {
      const w = width * (1 - y * 0.85)
      put(-w, y)
      put(w, y)
    }
    put(0, 1)
    const b = i * VERTS
    let j = i * 15
    for (let l = 0; l < 2; l++) {
      const a0 = b + l * 2
      index.set([a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2], j)
      j += 6
    }
    index.set([b + 4, b + 5, b + 6], j)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.BufferAttribute(position, 3))
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3))
  g.setAttribute("aRoot", new THREE.BufferAttribute(root, 2))
  g.setAttribute("aBlade", new THREE.BufferAttribute(blade, 3))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  // vertices are moved in the shader, so bounds can't be known here
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
  return g
}

function grassMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform vec2 uCenter;
uniform float uSize;
uniform sampler2D uMask;
uniform sampler2D uVariation;
attribute vec2 aRoot;
attribute vec3 aBlade;
varying float vT;
varying float vVar;
varying float vTall;
varying vec3 vGround;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec2 rel = mod(aRoot - uCenter + 0.5 * uSize, uSize) - 0.5 * uSize;
vec2 rootW = uCenter + rel;
float edge = 1.0 - smoothstep(0.6, 1.0, length(rel) / (0.5 * uSize));
vec3 lay = texture2D(uMask, rootW / ${WORLD.toFixed(1)} + 0.5).rgb;
float mask = smoothstep(0.3, 0.9, lay.r) * (1.0 - lay.b * 0.45);
// the ground's own variation at the root, so blades over dry or lush patches match the soil
vec3 var1 = texture2D(uVariation, rootW / 130.0).rgb;
vec3 var2 = texture2D(uVariation, rootW / 470.0 + 0.37).rgb;
float dry = clamp(var1.g * 0.9 + var2.g * 0.4, 0.0, 0.85);
// dry patches well away from paths grow into tall, golden pampas grass that sways hard
float tall = smoothstep(0.16, 0.46, dry) * smoothstep(0.6, 0.97, lay.r);
float h = aBlade.x * edge * mask * (1.25 + tall * 2.1);
float t = position.y;
float bend = t * t * h;
float wind = sin(uTime * 1.9 + rootW.x * 0.33 + rootW.y * 0.26) * 0.55
           + sin(uTime * 0.83 + rootW.x * 0.07 - rootW.y * 0.09) * 0.45;
float gust = 0.5 + 0.5 * sin(uTime * 0.37 + rootW.x * 0.021 + rootW.y * 0.017);
vec3 transformed = vec3(position.x * clamp(h * 5.0, 0.0, 1.0), t * h, position.z * clamp(h * 5.0, 0.0, 1.0));
transformed.xz += aBlade.yz * bend + vec2(0.24, 0.13) * wind * bend * (1.0 + gust * 0.8);
transformed.y -= 0.09;
transformed.xz += rootW;
vT = t;
vTall = tall;
vVar = fract(sin(dot(aRoot, vec2(12.9898, 78.233))) * 43758.5453);
vGround = vec3(mix(0.78, 1.15, var1.r), dry, var1.b + lay.b * 0.5);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vT;
varying float vVar;
varying float vTall;
varying vec3 vGround;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 gBase = vec3(0.05, 0.072, 0.03);
vec3 gTip = vec3(0.25, 0.3, 0.1);
vec3 gDry = vec3(0.5, 0.42, 0.19);
vec3 gCol = mix(gBase, gTip, smoothstep(0.0, 1.0, vT));
gCol = mix(gCol, gDry * (0.4 + 0.6 * vT), max(step(0.8, vVar) * 0.6, vTall * 0.85));
// pampas plumes: pale, feathery tips on some of the tall blades
float plume = vTall * step(0.55, fract(vVar * 17.0)) * smoothstep(0.8, 0.97, vT);
gCol = mix(gCol, vec3(0.74, 0.66, 0.5), plume);
gCol *= 0.75 + 0.45 * vVar;
gCol *= vGround.x;
gCol = mix(gCol, gCol * vec3(1.3, 1.1, 0.6), vGround.y);
gCol = mix(gCol, gCol * vec3(0.9, 1.05, 0.85), clamp(vGround.z, 0.0, 1.0) * 0.4);
// a few blades carry a flower at the tip: white, yellow and violet
float bloom = step(0.965, fract(vVar * 37.0)) * smoothstep(0.82, 0.95, vT);
float hue = fract(vVar * 113.0);
vec3 flower = hue < 0.45 ? vec3(0.85, 0.83, 0.75) : hue < 0.8 ? vec3(0.8, 0.62, 0.12) : vec3(0.45, 0.28, 0.62);
gCol = mix(gCol, flower, bloom);
diffuseColor.rgb = gCol;`,
      )
  }
  return m
}

/** Grass blades around the viewer. `paths` are the village's path segments, kept clear of grass. */
// Built once per page: React can render the village more than once before showing it (a Suspense
// retry, or dev mode's double render), and these take a while.
const blades = new Map()
function cachedBlades(count, size) {
  const key = `${count}:${size}`
  if (!blades.has(key)) blades.set(key, bladesGeometry(count, size, 7))
  return blades.get(key)
}

export function Grass({ paths, count = IS_PHONE || TEX_TIER === 0 ? 30000 : 60000, size = 50 }) {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uSize: { value: size },
      uMask: { value: layoutMask(paths) },
      uVariation: { value: groundVariationTexture() },
    }),
    [paths, size],
  )
  const geometry = useMemo(() => cachedBlades(count, size), [count, size])
  const material = useMemo(() => grassMaterial(uniforms), [uniforms])
  const forward = useMemo(() => new THREE.Vector3(), [])

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime
    // centre the patch a little ahead of the camera, where the eye is
    state.camera.getWorldDirection(forward)
    forward.y = 0
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1)
    forward.normalize()
    uniforms.uCenter.value.set(state.camera.position.x + forward.x * size * 0.28, state.camera.position.z + forward.z * size * 0.28)
  })

  return <mesh geometry={geometry} material={material} frustumCulled={false} receiveShadow />
}
