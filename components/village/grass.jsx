"use client"

import { useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { seeded } from "./textures"

// Wind-blown grass blades in a square patch that travels with the camera.
// Each blade has a fixed spot in the world (its root, wrapped into the patch), so grass doesn't
// slide as you walk: blades simply appear at the far edge and fade out behind.
// A mask painted from the paths and building footprints keeps grass off the walkways.

const WORLD = 300 // the mask covers -150..150 on x and z (the walkable area)
const MASK_SIZE = 1024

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
]
// [x, z, width, depth] rectangles
const RECTS = [[-26, 26, 17.2, 12.2]] // rock garden

function maskTexture(paths) {
  const c = document.createElement("canvas")
  c.width = c.height = MASK_SIZE
  const g = c.getContext("2d")
  const k = MASK_SIZE / WORLD
  const px = (v) => (v / WORLD + 0.5) * MASK_SIZE
  g.fillStyle = "#fff"
  g.fillRect(0, 0, MASK_SIZE, MASK_SIZE)
  g.lineCap = "round"
  // a soft grey margin first, then the clear core, so blades shorten towards the edges
  for (const [shade, extra] of [
    ["#777", 1.6],
    ["#000", 0.5],
  ]) {
    g.strokeStyle = shade
    g.fillStyle = shade
    for (const [a, b, w = 4.5] of paths) {
      g.lineWidth = (w + extra) * k
      g.beginPath()
      g.moveTo(px(a[0]), px(a[1]))
      g.lineTo(px(b[0]), px(b[1]))
      g.stroke()
    }
    for (const [x, z, r] of CLEARINGS) {
      g.beginPath()
      g.arc(px(x), px(z), (r + extra * 0.5) * k, 0, Math.PI * 2)
      g.fill()
    }
    for (const [x, z, w, d] of RECTS) {
      const W = (w + extra) * k
      const D = (d + extra) * k
      g.fillRect(px(x) - W / 2, px(z) - D / 2, W, D)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.flipY = false
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.minFilter = THREE.LinearFilter
  t.generateMipmaps = false
  t.needsUpdate = true
  return t
}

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
    const width = 0.022 + r() * 0.026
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
attribute vec2 aRoot;
attribute vec3 aBlade;
varying float vT;
varying float vVar;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec2 rel = mod(aRoot - uCenter + 0.5 * uSize, uSize) - 0.5 * uSize;
vec2 rootW = uCenter + rel;
float edge = 1.0 - smoothstep(0.6, 1.0, length(rel) / (0.5 * uSize));
float mask = smoothstep(0.3, 0.9, texture2D(uMask, rootW / ${WORLD.toFixed(1)} + 0.5).r);
float h = aBlade.x * edge * mask;
float t = position.y;
float bend = t * t * h;
float wind = sin(uTime * 1.9 + rootW.x * 0.33 + rootW.y * 0.26) * 0.55
           + sin(uTime * 0.83 + rootW.x * 0.07 - rootW.y * 0.09) * 0.45;
vec3 transformed = vec3(position.x * clamp(h * 5.0, 0.0, 1.0), t * h, position.z * clamp(h * 5.0, 0.0, 1.0));
transformed.xz += aBlade.yz * bend + vec2(0.24, 0.13) * wind * bend;
transformed.y -= 0.09;
transformed.xz += rootW;
vT = t;
vVar = fract(sin(dot(aRoot, vec2(12.9898, 78.233))) * 43758.5453);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vT;
varying float vVar;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 gBase = vec3(0.04, 0.075, 0.02);
vec3 gTip = vec3(0.16, 0.25, 0.065);
vec3 gDry = vec3(0.36, 0.32, 0.12);
vec3 gCol = mix(gBase, gTip, smoothstep(0.0, 1.0, vT));
gCol = mix(gCol, gDry * (0.55 + 0.45 * vT), step(0.82, vVar) * 0.6);
gCol *= 0.75 + 0.45 * vVar;
diffuseColor.rgb = gCol;`,
      )
  }
  return m
}

/** Grass blades around the viewer. `paths` are the village's path segments, kept clear of grass. */
export function Grass({ paths, count = 46000, size = 50 }) {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2() },
      uSize: { value: size },
      uMask: { value: maskTexture(paths) },
    }),
    [paths, size],
  )
  const geometry = useMemo(() => bladesGeometry(count, size, 7), [count, size])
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
