"use client"

// Real-looking fire: flames drawn by a noise shader on camera-facing cards (rising, licking,
// flickering), embers drifting up, a little smoke, and a light that breathes with it.

import { useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { getMaterials } from "./materials"
import { Collider } from "./props"
import { TEX_TIER } from "./textures"

const FLAME_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  // face the camera around the vertical axis
  vec3 center = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 toCam = normalize(vec3(cameraPosition.x - center.x, 0.0, cameraPosition.z - center.z));
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
  float sx = length(modelMatrix[0].xyz);
  float sy = length(modelMatrix[1].xyz);
  vec3 world = center + right * position.x * sx + vec3(0.0, position.y * sy, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`

const FLAME_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uIntensity;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
void main() {
  vec2 uv = vUv;
  float t = uTime * 1.6 + uSeed * 10.0;
  // turbulence rising through the flame, stronger towards the tip
  vec2 q = vec2(uv.x * 2.2, uv.y * 1.6 - t);
  float n = fbm(q + vec2(fbm(q * 1.7 + t * 0.3), 0.0) * 0.6);
  float x = (uv.x - 0.5) * 2.0;
  x += (n - 0.5) * 0.9 * uv.y;
  // teardrop: wide at the base, licking up to a point
  float width = mix(0.95, 0.05, pow(uv.y, 0.8));
  float body = 1.0 - smoothstep(width * 0.55, width, abs(x));
  float height = 1.0 - smoothstep(0.35, 1.0, uv.y + (n - 0.5) * 0.55);
  float base = smoothstep(0.0, 0.08, uv.y);
  float f = clamp(body * height * base * (0.7 + n * 0.8), 0.0, 1.0);
  // colour ramp: deep red edges, orange body, a yellow-white core
  vec3 col = mix(vec3(0.6, 0.05, 0.0), vec3(1.0, 0.35, 0.02), smoothstep(0.08, 0.4, f));
  col = mix(col, vec3(1.0, 0.75, 0.25), smoothstep(0.4, 0.7, f));
  col = mix(col, vec3(1.0, 0.97, 0.85), smoothstep(0.75, 0.98, f));
  gl_FragColor = vec4(col * f * 2.6 * uIntensity, 1.0);
}`

const EMBER_VERTEX = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uHeight;
varying float vLife;
void main() {
  float life = fract(uTime * (0.35 + aSeed * 0.3) + aSeed * 7.0);
  vec3 p = position;
  p.y = life * uHeight * (0.7 + aSeed * 0.6);
  p.x += sin(uTime * 2.0 + aSeed * 30.0) * 0.25 * life + position.x * life * 1.5;
  p.z += cos(uTime * 1.7 + aSeed * 20.0) * 0.25 * life + position.z * life * 1.5;
  vLife = life;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (2.5 + aSeed * 3.0) * (1.0 - life) * 60.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
}`
const EMBER_FRAGMENT = /* glsl */ `
varying float vLife;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * (1.0 - vLife);
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.15) * a * 3.0, 1.0);
}`

const smokeTex = (() => {
  let tex = null
  return () => {
    if (tex || typeof document === "undefined") return tex
    const c = document.createElement("canvas")
    c.width = c.height = 128
    const g = c.getContext("2d")
    for (let i = 0; i < 9; i++) {
      const x = 40 + Math.random() * 48
      const y = 40 + Math.random() * 48
      const r = 20 + Math.random() * 26
      const grad = g.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, "rgba(255,255,255,0.35)")
      grad.addColorStop(1, "rgba(255,255,255,0)")
      g.fillStyle = grad
      g.fillRect(0, 0, 128, 128)
    }
    tex = new THREE.CanvasTexture(c)
    return tex
  }
})()

/** The flames themselves, embers and smoke; size 1 is a campfire about a metre tall. */
export function Flames({ position = [0, 0, 0], size = 1, light = true, smoke = true }) {
  const group = useRef()
  const lightRef = useRef()
  const mats = useMemo(
    () =>
      [0, 1, 2, 3].map(
        (i) =>
          new THREE.ShaderMaterial({
            vertexShader: FLAME_VERTEX,
            fragmentShader: FLAME_FRAGMENT,
            uniforms: { uTime: { value: 0 }, uSeed: { value: i * 0.37 + Math.random() }, uIntensity: { value: i === 0 ? 1 : 0.75 } },
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          }),
      ),
    [],
  )
  const embers = useMemo(() => {
    const n = Math.round(40 * size)
    const pos = new Float32Array(n * 3)
    const seed = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 0.5 * size
      pos[i * 3 + 2] = (Math.random() - 0.5) * 0.5 * size
      seed[i] = Math.random()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1))
    const mat = new THREE.ShaderMaterial({
      vertexShader: EMBER_VERTEX,
      fragmentShader: EMBER_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uHeight: { value: 3.2 * size } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    return { g, mat }
  }, [size])
  const smokeMats = useMemo(
    () => Array.from({ length: 6 }, () => new THREE.SpriteMaterial({ map: smokeTex(), color: "#5d5650", transparent: true, depthWrite: false, opacity: 0 })),
    [],
  )
  const smokeRef = useRef()
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    mats.forEach((m) => (m.uniforms.uTime.value = t))
    embers.mat.uniforms.uTime.value = t
    if (lightRef.current) {
      const f = 0.82 + Math.sin(t * 11) * 0.07 + Math.sin(t * 23.7) * 0.05 + Math.sin(t * 4.3) * 0.06
      lightRef.current.intensity = 26 * size * f
      lightRef.current.position.set(Math.sin(t * 7) * 0.06, 0.9 * size, Math.cos(t * 9) * 0.06)
    }
    if (smokeRef.current) {
      smokeRef.current.children.forEach((sp, i) => {
        const k = (t * 0.12 + i / 6) % 1
        sp.position.set(Math.sin(t * 0.4 + i * 2) * 0.4 * k, (1.2 + k * 4.5) * size, Math.cos(t * 0.3 + i) * 0.3 * k)
        const sc = (0.6 + k * 2.6) * size
        sp.scale.set(sc, sc, sc)
        smokeMats[i].opacity = Math.sin(k * Math.PI) * 0.22
      })
    }
  })
  return (
    <group ref={group} position={position}>
      {/* a tall main flame and three shorter licks around it */}
      <mesh material={mats[0]} position={[0, 0.85 * size, 0]} scale={[1.0 * size, 1.7 * size, 1]}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {[
        [-0.22, 0.6, 1.2],
        [0.24, 0.55, 1.05],
        [0.02, 0.5, 0.95],
      ].map(([x, s, h], i) => (
        <mesh key={i} material={mats[i + 1]} position={[x * size, (0.6 * h) * size, (i - 1) * 0.12 * size]} scale={[s * size, 1.2 * h * size, 1]}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
      <points geometry={embers.g} material={embers.mat} frustumCulled={false} />
      {smoke && (
        <group ref={smokeRef}>
          {smokeMats.map((mat, i) => (
            <sprite key={i} material={mat} />
          ))}
        </group>
      )}
      {light && TEX_TIER > 0 && <pointLight ref={lightRef} color="#ff8a3a" distance={14 * size} decay={1.6} castShadow={false} />}
    </group>
  )
}

/** A bonfire: crossed logs in a ring of stones, burning. */
export function Bonfire({ position, size = 1.3, light = true }) {
  const m = getMaterials()
  const char = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2a1c14", roughness: 1, emissive: "#ff4a10", emissiveIntensity: 0.25 }), [])
  return (
    <group position={position}>
      {Array.from({ length: 11 }, (_, i) => {
        const a = (i / 11) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 0.85 * size, 0.1, Math.sin(a) * 0.85 * size]} material={m.stoneDark} castShadow>
            <dodecahedronGeometry args={[0.2 * size, 0]} />
          </mesh>
        )
      })}
      {Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 0.28 * size, 0.32 * size, Math.sin(a) * 0.28 * size]} rotation={[Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]} material={i % 2 ? char : m.bark} castShadow>
            <cylinderGeometry args={[0.07 * size, 0.09 * size, 0.95 * size, 7]} />
          </mesh>
        )
      })}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.6 * size, 20]} />
        <meshStandardMaterial color="#1a120d" emissive="#ff5a18" emissiveIntensity={0.6} roughness={1} />
      </mesh>
      <Flames position={[0, 0.1, 0]} size={size} light={light} />
      <Collider position={[0, 0.5, 0]} size={[1.8 * size, 1, 1.8 * size]} />
    </group>
  )
}

/** An iron brazier on three legs, burning. */
export function Brazier({ position, height = 1.2 }) {
  const m = getMaterials()
  return (
    <group position={position}>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 0.22, height / 2, Math.sin(a) * 0.22]} rotation={[Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18]} material={m.iron} castShadow>
            <cylinderGeometry args={[0.025, 0.03, height, 6]} />
          </mesh>
        )
      })}
      <mesh position={[0, height, 0]} material={m.iron} castShadow>
        <cylinderGeometry args={[0.36, 0.22, 0.28, 14, 1, true]} />
      </mesh>
      <mesh position={[0, height + 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.32, 14]} />
        <meshStandardMaterial color="#1a120d" emissive="#ff6a20" emissiveIntensity={1.2} roughness={1} />
      </mesh>
      <Flames position={[0, height + 0.05, 0]} size={0.55} smoke={false} light={false} />
      <Collider position={[0, height / 2, 0]} size={[0.7, height, 0.7]} />
    </group>
  )
}

// ---------- smoke columns ----------

// Soft, lumpy puffs: many overlapping blobs with a ragged edge, white so the shader colours them.
const puffTex = (() => {
  let tex = null
  return () => {
    if (tex || typeof document === "undefined") return tex
    const S = 256
    const c = document.createElement("canvas")
    c.width = c.height = S
    const g = c.getContext("2d")
    let seed = 7
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2
      const d = Math.pow(rnd(), 0.7) * S * 0.3
      const x = S / 2 + Math.cos(a) * d
      const y = S / 2 + Math.sin(a) * d
      const r = S * (0.06 + rnd() * 0.14)
      const grad = g.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, `rgba(255,255,255,${0.16 + rnd() * 0.14})`)
      grad.addColorStop(1, "rgba(255,255,255,0)")
      g.fillStyle = grad
      g.fillRect(0, 0, S, S)
    }
    tex = new THREE.CanvasTexture(c)
    return tex
  }
})()

const SMOKE_VERTEX = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uHeight;
uniform float uWidth;
uniform vec2 uWind;
varying vec2 vUv;
varying float vLife;
varying float vDist;
void main() {
  vUv = uv;
  float life = fract(uTime * (0.045 + aSeed * 0.02) + aSeed * 13.7);
  vLife = life;
  // rises, slows, leans downwind and spreads as it climbs
  float h = uHeight * (1.0 - pow(1.0 - life, 1.6));
  vec3 center = vec3(0.0, h, 0.0);
  center.xz += uWind * pow(life, 1.4) * uHeight * 0.55;
  center.x += sin(aSeed * 40.0 + uTime * 0.3) * uWidth * 0.25 * life;
  center.z += cos(aSeed * 31.0 + uTime * 0.27) * uWidth * 0.25 * life;
  float size = uWidth * mix(0.3, 1.25, sqrt(life)) * (0.8 + fract(aSeed * 7.3) * 0.4);
  float a = aSeed * 6.283 + life * (fract(aSeed * 3.1) - 0.5) * 2.0;
  vec2 corner = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * size;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec4 world = modelMatrix * vec4(center, 1.0);
  world.xyz += right * corner.x + up * corner.y;
  vec4 mv = viewMatrix * world;
  vDist = -mv.z;
  gl_Position = projectionMatrix * mv;
}`

const SMOKE_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform vec3 uDark;
uniform vec3 uLight;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uGlow;
varying vec2 vUv;
varying float vLife;
varying float vDist;
void main() {
  float a = texture2D(uMap, vUv).a;
  a *= smoothstep(0.0, 0.08, vLife) * (1.0 - smoothstep(0.55, 1.0, vLife)) * uOpacity;
  if (a < 0.004) discard;
  vec3 col = mix(uDark, uLight, smoothstep(0.0, 0.8, vLife));
  // the fire lights the underside of the column
  col += vec3(1.0, 0.42, 0.12) * uGlow * (1.0 - smoothstep(0.0, 0.16, vLife));
  float fog = 1.0 - exp(-pow(uFogDensity * vDist, 2.0));
  col = mix(col, uFogColor, fog * 0.85);
  gl_FragColor = vec4(col, a);
}`

/**
 * A tall column of smoke rising from a fire and leaning downwind: soft puffs on camera-facing
 * cards, one draw call. Darker and denser low down, thinning and paling as it climbs.
 */
export function SmokeColumn({ position = [0, 0, 0], height = 24, width = 4, count = 26, opacity = 0.55, glow = 0.35 }) {
  const { geometry, material } = useMemo(() => {
    const base = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = base.index
    g.setAttribute("position", base.attributes.position)
    g.setAttribute("uv", base.attributes.uv)
    const seeds = new Float32Array(count)
    for (let i = 0; i < count; i++) seeds[i] = (i + Math.random() * 0.6) / count
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 1))
    g.instanceCount = count
    const material = new THREE.ShaderMaterial({
      vertexShader: SMOKE_VERTEX,
      fragmentShader: SMOKE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uHeight: { value: height },
        uWidth: { value: width },
        uWind: { value: new THREE.Vector2(0.86, 0.51) },
        uMap: { value: puffTex() },
        uOpacity: { value: opacity },
        uDark: { value: new THREE.Color("#1d1a17") },
        uLight: { value: new THREE.Color("#6f6a63") },
        uFogColor: { value: new THREE.Color("#d3cec0") },
        uFogDensity: { value: 0.0046 },
        uGlow: { value: glow },
      },
      transparent: true,
      depthWrite: false,
    })
    return { geometry: g, material }
  }, [height, width, count, opacity, glow])
  useFrame(({ clock, scene }) => {
    material.uniforms.uTime.value = clock.elapsedTime
    if (scene.fog) {
      material.uniforms.uFogColor.value.copy(scene.fog.color)
      material.uniforms.uFogDensity.value = scene.fog.density ?? 0.004
    }
  })
  return <mesh position={position} geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />
}

/** A wrecked handcart on fire: tipped bed, a wheel off, scattered planks, flames and a smoke column. */
export function BurningWreck({ position, rotation = 0 }) {
  const m = getMaterials()
  const char = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1f1712", roughness: 1, emissive: "#ff4a10", emissiveIntensity: 0.35 }), [])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* the bed, tipped onto one side, its boards charred */}
      <group position={[0, 0.55, 0]} rotation={[0, 0, 0.32]}>
        <mesh material={char} castShadow>
          <boxGeometry args={[2.4, 0.12, 1.3]} />
        </mesh>
        {[-0.62, 0.62].map((z) => (
          <mesh key={z} position={[0, 0.25, z]} material={z > 0 ? char : m.woodDark} castShadow>
            <boxGeometry args={[2.4, 0.42, 0.07]} />
          </mesh>
        ))}
        <mesh position={[1.9, -0.05, 0]} rotation={[0, 0, -0.1]} material={m.woodDark} castShadow>
          <boxGeometry args={[1.6, 0.08, 0.08]} />
        </mesh>
      </group>
      {/* one wheel still on, one lying in the grass */}
      <mesh position={[-0.2, 0.55, -0.75]} rotation={[0, 0, 0]} material={m.woodDark} castShadow>
        <torusGeometry args={[0.5, 0.06, 6, 16]} />
      </mesh>
      <mesh position={[1.4, 0.06, 1.5]} rotation={[-Math.PI / 2, 0, 0.4]} material={char} castShadow>
        <torusGeometry args={[0.5, 0.06, 6, 16]} />
      </mesh>
      {[
        [-1.6, 0.9, 0.3],
        [-1.2, -1.1, 1.9],
        [2.3, 0.5, 2.6],
      ].map(([x, z, r], i) => (
        <mesh key={i} position={[x, 0.04, z]} rotation={[0, r, 0]} material={i === 1 ? char : m.woodDark} castShadow>
          <boxGeometry args={[1.1, 0.06, 0.18]} />
        </mesh>
      ))}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.9, 20]} />
        <meshStandardMaterial color="#17110d" emissive="#ff5a18" emissiveIntensity={0.25} roughness={1} />
      </mesh>
      <Flames position={[-0.2, 0.3, 0]} size={1.5} light={false} smoke={false} />
      <Flames position={[0.8, 0.5, 0.2]} size={0.9} light={false} smoke={false} />
      <SmokeColumn position={[0.2, 1.6, 0]} height={30} width={5} count={30} />
      <Collider position={[0, 0.6, 0]} size={[3, 1.2, 1.8]} />
    </group>
  )
}
