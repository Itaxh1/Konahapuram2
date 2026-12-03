"use client"

import { memo, useEffect, useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Environment, Sparkles, Stars } from "@react-three/drei"
import * as THREE from "three"
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { MOON_DIRECTION, SKY, SUN_DIRECTION, getMaterials, setGroundMask, shared } from "./materials"
import { TEX_TIER, cloudTexture, dirtTexture, glowTexture, noiseTexture, rakedGravelTexture, seeded } from "./textures"
import { Collider, Instanced, Rock } from "./props"
import { layoutMask } from "./grass"
import { rockGeometry } from "./geometry"
import { BRIDGE_URL, StaticModel } from "./assets"
import { ModelBoundary } from "./rig"

export { SUN_DIRECTION }

/** Advances the clock that drives wind, water and cloth in every shader. */
export function WindClock() {
  useFrame((state) => {
    shared.uTime.value = state.clock.elapsedTime
  })
  return null
}

/**
 * A directional light whose shadow map covers only the area in front of the camera, so the same
 * map size gives much sharper shadows. The covered area moves in whole shadow-map texels,
 * which stops shadow edges from shimmering as the player walks.
 */
function FollowLight({ direction, intensity, color, mapSize, extent = 46 }) {
  const light = useRef()
  const target = useMemo(() => new THREE.Object3D(), [])
  const camera = useThree((s) => s.camera)
  const basis = useMemo(() => {
    const forward = direction.clone().negate()
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    const up = new THREE.Vector3().crossVectors(right, forward).normalize()
    return { forward, right, up }
  }, [direction])
  const focus = useMemo(() => new THREE.Vector3(), [])
  const ahead = useMemo(() => new THREE.Vector3(), [])
  const texel = (extent * 2) / mapSize

  useFrame(() => {
    const l = light.current
    if (!l) return
    camera.getWorldDirection(ahead)
    ahead.y = 0
    if (ahead.lengthSq() < 1e-6) ahead.set(0, 0, 1)
    ahead.normalize()
    focus.copy(camera.position).addScaledVector(ahead, extent * 0.5)
    focus.y = 0
    const x = Math.round(focus.dot(basis.right) / texel) * texel
    const y = Math.round(focus.dot(basis.up) / texel) * texel
    const z = focus.dot(basis.forward)
    focus.copy(basis.right).multiplyScalar(x).addScaledVector(basis.up, y).addScaledVector(basis.forward, z)
    target.position.copy(focus)
    target.updateMatrixWorld()
    l.position.copy(focus).addScaledVector(direction, 160)
  })

  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={light}
        target={target}
        intensity={intensity}
        color={color}
        castShadow
        shadow-mapSize={[mapSize, mapSize]}
        shadow-camera-left={-extent}
        shadow-camera-right={extent}
        shadow-camera-top={extent}
        shadow-camera-bottom={-extent}
        shadow-camera-near={1}
        shadow-camera-far={340}
        shadow-bias={-0.0002}
        shadow-normalBias={0.03}
      />
    </>
  )
}

// ---------- sky ----------

const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

// Day: a deep zenith fading to a pale, warm horizon, with a glow and disc for the sun.
const DAY_SKY = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float t = pow(clamp(h, 0.0, 1.0), 0.42);
  vec3 col = mix(uHorizon, uZenith, t);
  col = mix(col, uHorizon * 0.9, smoothstep(0.0, -0.25, h));
  float s = max(dot(d, uSunDir), 0.0);
  // Mie forward scattering (Henyey-Greenstein): a soft, wide glow that tightens near the sun
  float mu = clamp(dot(d, uSunDir), -1.0, 1.0);
  const float g = 0.78;
  float q = (1.0 - g) * (1.0 - g) / (1.0 + g * g - 2.0 * g * mu);
  float mie = q * sqrt(q);
  float wide = mie * (0.55 + 0.3 * (1.0 - t));
  // the disc, with an anti-aliased edge
  float angle = length(d - uSunDir);
  float aa = clamp(fwidth(angle), 0.0002, 0.004);
  float disc = (1.0 - smoothstep(0.011 - aa, 0.011 + aa, angle)) * 14.0;
  col += uSunColor * (wide + disc);
  // the band above the horizon warms toward the sun
  col *= mix(vec3(1.0), vec3(1.07, 1.0, 0.88), (1.0 - smoothstep(0.0, 0.3, h)) * s * s * 0.7);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// Night: near-black zenith, a faint milky way with dust lanes, and a halo around the moon.
const NIGHT_SKY = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uMoonDir;
uniform sampler2D uNoise;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  vec3 axis = normalize(vec3(0.32, 0.46, 0.83));
  float b = dot(d, axis);
  float band = exp(-b * b * 16.0) * smoothstep(-0.05, 0.3, h);
  float dust = texture2D(uNoise, d.xz * 1.6 + 0.3).r * 0.6 + texture2D(uNoise, d.xy * 3.4 + 0.7).g * 0.4;
  float clouds = smoothstep(0.32, 0.85, dust);
  float lane = exp(-b * b * 160.0) * smoothstep(0.45, 0.75, texture2D(uNoise, d.zy * 2.2).b);
  col += vec3(0.045, 0.05, 0.075) * band * (0.35 + 0.9 * clouds) * (1.0 - lane * 0.85);
  float m = max(dot(d, uMoonDir), 0.0);
  col += vec3(0.2, 0.25, 0.4) * (pow(m, 60.0) * 0.6 + pow(m, 8.0) * 0.07);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** A sky dome drawn behind everything, following the camera so it never gets closer. */
function SkyDome({ night = false, follow = true }) {
  const ref = useRef()
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERTEX,
        fragmentShader: night ? NIGHT_SKY : DAY_SKY,
        uniforms: night
          ? {
              uZenith: { value: new THREE.Color(SKY.night.zenith) },
              uHorizon: { value: new THREE.Color(SKY.night.horizon) },
              uMoonDir: { value: MOON_DIRECTION },
              uNoise: { value: noiseTexture() },
            }
          : {
              uZenith: { value: new THREE.Color(SKY.day.zenith) },
              uHorizon: { value: new THREE.Color(SKY.day.horizon) },
              uSunDir: { value: SUN_DIRECTION },
              uSunColor: { value: new THREE.Color(SKY.day.sun) },
            },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [night],
  )
  useEffect(() => () => material.dispose(), [material])
  useFrame(({ camera }) => {
    if (follow && ref.current) ref.current.position.copy(camera.position)
  })
  return (
    <mesh ref={ref} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[900, 48, 24]} />
    </mesh>
  )
}

/** Big soft clouds far off around the horizon, drifting slowly. Dim and moonlit at night. */
function SkyClouds({ count = 16, night = false }) {
  const group = useRef()
  const clouds = useMemo(() => {
    const r = seeded(61)
    return Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2 + r() * 0.35
      const d = 420 + r() * 260
      const w = 170 + r() * 190
      return { position: [Math.cos(a) * d, 85 + r() * 110, Math.sin(a) * d], scale: [w, w * (0.34 + r() * 0.12), 1], tex: i % 4 }
    })
  }, [count])
  const materials = useMemo(
    () =>
      [1, 2, 3, 4].map(
        (seed) =>
          new THREE.SpriteMaterial({
            map: cloudTexture(seed),
            fog: false,
            depthWrite: false,
            transparent: true,
            opacity: night ? 0.5 : 0.95,
            color: night ? "#1c2744" : "#e8e5de",
          }),
      ),
    [night],
  )
  useEffect(() => () => materials.forEach((mat) => mat.dispose()), [materials])
  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += Math.min(delta, 0.05) * 0.0035
  })
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <sprite key={i} position={c.position} scale={c.scale} material={materials[c.tex]} renderOrder={-5} />
      ))}
    </group>
  )
}

// ---------- sky, fog and light ----------

// memo: a re-render hands the Environment new children, which makes it capture the sky again
export const Atmosphere = memo(function Atmosphere({ isDayMode, shadowSize = 2048 }) {
  const moonColor = useMemo(() => new THREE.Color(2.6, 2.5, 2.25), [])

  if (isDayMode) {
    return (
      <>
        <color attach="background" args={[SKY.day.horizon]} />
        {/* exponential haze, matched to the horizon so far trees melt into the sky */}
        <fogExp2 attach="fog" args={[SKY.day.horizon, 0.0046]} />
        <SkyDome />
        <Environment key="day-env" resolution={64} frames={1} environmentIntensity={0.6}>
          <SkyDome follow={false} />
        </Environment>
        <SkyClouds count={26} />
        <hemisphereLight args={["#c4ccd2", "#4d4432", 0.72]} />
        <FollowLight
          direction={SUN_DIRECTION}
          intensity={2.5}
          color="#ffcf9a"
          mapSize={shadowSize}
        />
      </>
    )
  }

  return (
    <>
      <color attach="background" args={[SKY.night.horizon]} />
      <fogExp2 attach="fog" args={[SKY.night.horizon, 0.0048]} />
      <SkyDome night />
      <SkyClouds night />
      <Stars radius={300} depth={60} count={3200} factor={5} saturation={0.15} fade speed={0.4} />
      {/* brighter than white, so bloom gives it a glow */}
      <mesh position={MOON_DIRECTION.clone().multiplyScalar(420).toArray()}>
        <sphereGeometry args={[9, 32, 16]} />
        <meshBasicMaterial color={moonColor} fog={false} toneMapped={false} />
      </mesh>
      <hemisphereLight args={["#3d5394", "#0b0e18", 0.78]} />
      <FollowLight
        direction={MOON_DIRECTION}
        intensity={1.05}
        color="#a9bcff"
        mapSize={shadowSize / 2}
      />
    </>
  )
})

/** Warm light pools for the night: one point light per lantern cluster, not per lantern. */
export function LanternLights({ points }) {
  return (
    <>
      {points.map(([x, y, z, intensity = 22], i) => (
        <pointLight key={i} position={[x, y, z]} intensity={intensity * 1.15} distance={26} decay={2} color="#ffa64d" />
      ))}
    </>
  )
}

/**
 * Soft halos around lantern flames at night, all in one draw call. They give the glow even when
 * bloom is off (low quality and phones). points: [x, y, z]
 */
export function LanternGlows({ points, size = 2.4, color = "#ffb565" }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(points.flat(), 3))
    return g
  }, [points])
  const material = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: glowTexture(),
        color,
        size,
        sizeAttenuation: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.85,
      }),
    [size, color],
  )
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  return <points geometry={geometry} material={material} frustumCulled={false} />
}

// ---------- ground and paths ----------

/** The ground: grass, worn verges and earth paths, all painted from the path layout in one shader. */
export function Ground({ paths }) {
  const m = getMaterials()
  useMemo(() => setGroundMask(layoutMask(paths)), [paths])
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.1, 0]} material={m.grass} receiveShadow>
      <planeGeometry args={[900, 900]} />
    </mesh>
  )
}

// distance from point p to the segment a-b, all [x, z]
function segmentDistance(p, a, b) {
  const abx = b[0] - a[0]
  const abz = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * abz) / (abx * abx + abz * abz)))
  return Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - abz * t)
}

/**
 * Low stones edging the paths, with gaps, and gravel scattered on the walkway. Edging stops at
 * junctions and around the plaza so the way stays open.
 */
function PathStones({ segments, plazaRadius }) {
  const m = getMaterials()
  const { edge, pebbles } = useMemo(() => {
    const r = seeded(808)
    const edge = []
    const pebbles = []
    const lite = TEX_TIER === 0
    const blocked = (p, self, margin) =>
      Math.hypot(p[0], p[1]) < plazaRadius + 4.6 ||
      segments.some(([a, b, w = 4.5], j) => j !== self && segmentDistance(p, a, b) < w / 2 + margin)
    segments.forEach(([a, b, w = 4.5], i) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      const dx = (b[0] - a[0]) / len
      const dz = (b[1] - a[1]) / len
      for (let s = 0.4; s < len - 0.4; s += 0.55 + r() * 0.45) {
        for (const side of [-1, 1]) {
          if (r() < (lite ? 0.6 : 0.3)) continue
          const off = side * (w / 2 + 0.12 + r() * 0.28)
          const p = [a[0] + dx * s - dz * off, a[1] + dz * s + dx * off]
          if (blocked(p, i, 0.5)) continue
          const size = 0.11 + r() * 0.15
          edge.push({
            position: [p[0], -0.06, p[1]],
            scale: [size * (1 + r() * 0.5), size * (0.55 + r() * 0.35), size * (0.8 + r() * 0.4)],
            rotation: [(r() - 0.5) * 0.4, r() * Math.PI, (r() - 0.5) * 0.4],
          })
        }
      }
      const count = Math.round(len * (lite ? 0.6 : 1.6))
      for (let k = 0; k < count; k++) {
        const s = r() * len
        const off = (r() - 0.5) * w * 0.9
        const p = [a[0] + dx * s - dz * off, a[1] + dz * s + dx * off]
        if (Math.hypot(p[0], p[1]) < plazaRadius) continue
        const size = 0.035 + r() * 0.07
        pebbles.push({ position: [p[0], -0.095, p[1]], scale: [size, size * 0.6, size * 0.8], rotation: [0, r() * Math.PI, 0] })
      }
    })
    return { edge, pebbles }
  }, [segments, plazaRadius])
  const stoneGeo = useMemo(() => rockGeometry(71, 0), [])
  const pebbleGeo = useMemo(() => rockGeometry(72, 0), [])
  return (
    <>
      <Instanced geometry={stoneGeo} material={m.pebble} items={edge} castShadow={TEX_TIER > 1} receiveShadow />
      <Instanced geometry={pebbleGeo} material={m.pebble} items={pebbles} castShadow={false} />
    </>
  )
}

/** The paved temple plaza, plus stones along the paths. The earth paths themselves are painted by the ground. */
export function Paths({ segments, plazaRadius = 16 }) {
  const m = getMaterials()
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} material={m.plaza} receiveShadow>
        <circleGeometry args={[plazaRadius, 96]} />
      </mesh>
      {/* a kerb of dressed stone around the paving */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} material={m.stoneDark} receiveShadow>
        <ringGeometry args={[plazaRadius, plazaRadius + 0.45, 96, 1]} />
      </mesh>
      <PathStones segments={segments} plazaRadius={plazaRadius} />
    </group>
  )
}

/** Flat stepping stones along a line, for the garden walks. */
export function SteppingStones({ from, to, count = 6, seed = 1 }) {
  const m = getMaterials()
  const items = useMemo(() => {
    const r = seeded(seed)
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 0.5) / count
      const x = from[0] + (to[0] - from[0]) * t + (r() - 0.5) * 0.6
      const z = from[1] + (to[1] - from[1]) * t + (r() - 0.5) * 0.6
      return { position: [x, -0.02, z], scale: [0.75 + r() * 0.3, 0.12, 0.6 + r() * 0.3], rotation: [0, r() * 3, 0] }
    })
  }, [from, to, count, seed])
  const geo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 12), [])
  return <Instanced geometry={geo} material={m.stone} items={items} castShadow={false} receiveShadow />
}

/** Petals that have already fallen, scattered on the ground under each cherry tree. trees: [x, z, scale] */
export function FallenPetals({ trees, plazaRadius = 16 }) {
  const m = getMaterials()
  const items = useMemo(() => {
    const r = seeded(515)
    const colors = ["#fbd3dd", "#f6b9c9", "#fde6ec", "#f3a9bd", "#ffffff"]
    const per = TEX_TIER === 0 ? 40 : 110
    const list = []
    for (const [x, z, s = 1] of trees) {
      for (let i = 0; i < per; i++) {
        const a = r() * Math.PI * 2
        const d = Math.sqrt(r()) * 3.8 * s + (r() > 0.85 ? r() * 3 : 0)
        const px = x + Math.cos(a) * d + 0.6
        const pz = z + Math.sin(a) * d + 0.35
        const onPlaza = Math.hypot(px, pz) < plazaRadius
        list.push({
          position: [px, onPlaza ? -0.034 : -0.086, pz],
          rotation: [-Math.PI / 2 + (r() - 0.5) * 0.5, (r() - 0.5) * 0.5, r() * Math.PI * 2],
          scale: 0.8 + r() * 0.6,
          color: colors[Math.floor(r() * colors.length)],
        })
      }
    }
    return list
  }, [trees, plazaRadius])
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(0.075, 6)
    g.scale(1, 0.65, 1)
    return g
  }, [])
  return <Instanced geometry={geo} material={m.petal} items={items} castShadow={false} receiveShadow />
}

// ---------- koi pond with an arched bridge ----------

function Koi({ radius, speed, phase, y, material, size = 1 }) {
  const ref = useRef()
  useFrame((state) => {
    const t = state.clock.elapsedTime * speed + phase
    const r = radius + Math.sin(t * 1.7) * 0.6
    if (ref.current) {
      ref.current.position.set(Math.cos(t) * r, y, Math.sin(t) * r)
      ref.current.rotation.y = -t + (speed > 0 ? 0 : Math.PI)
      ref.current.children[1].rotation.y = Math.sin(state.clock.elapsedTime * 8 + phase) * 0.5
    }
  })
  return (
    <group ref={ref} scale={size}>
      <mesh material={material} scale={[0.17, 0.1, 0.5]}>
        <sphereGeometry args={[1, 12, 8]} />
      </mesh>
      <group position={[0, 0, -0.45]}>
        <mesh material={material} position={[0, 0, -0.14]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1, 0.25]}>
          <coneGeometry args={[0.16, 0.3, 6]} />
        </mesh>
      </group>
    </group>
  )
}

// The bridge built in code: shown if the Blender model can't load.
function ArchedBridgeShell({ length = 17, width = 2.4, rise = 1.8 }) {
  const m = getMaterials()
  const deck = useMemo(() => {
    const g = new THREE.BoxGeometry(length, 0.25, width, 32, 1, 1)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const t = (2 * pos.getX(i)) / length
      pos.setY(i, pos.getY(i) + rise * (1 - t * t))
    }
    g.computeVertexNormals()
    return g
  }, [length, width, rise])
  const rail = useMemo(() => {
    const pts = []
    for (let i = 0; i <= 24; i++) {
      const x = -length / 2 + (length * i) / 24
      const t = (2 * x) / length
      pts.push(new THREE.Vector3(x, rise * (1 - t * t) + 1.05, 0))
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.07, 6, false)
  }, [length, rise])
  const posts = useMemo(() => {
    const items = []
    for (let i = 0; i <= 8; i++) {
      const x = -length / 2 + 0.3 + ((length - 0.6) * i) / 8
      const t = (2 * x) / length
      const y = rise * (1 - t * t)
      for (const z of [-width / 2 + 0.1, width / 2 - 0.1]) items.push({ position: [x, y + 0.55, z] })
    }
    return items
  }, [length, width, rise])
  // deck planks across the arch, so the walking surface has joints
  const planks = useMemo(() => {
    const items = []
    const n = 34
    for (let i = 0; i < n; i++) {
      const x = -length / 2 + ((i + 0.5) * length) / n
      const t = (2 * x) / length
      const y = rise * (1 - t * t) + 0.135
      const slope = Math.atan(-(8 * rise * x) / (length * length))
      items.push({ position: [x, y, 0], rotation: [0, 0, slope] })
    }
    return items
  }, [length, rise])
  const postGeo = useMemo(() => new THREE.BoxGeometry(0.14, 1.1, 0.14), [])
  const plankGeo = useMemo(() => new THREE.BoxGeometry(length / 34 - 0.04, 0.04, width - 0.3), [length, width])
  return (
    <group>
      <mesh geometry={deck} material={m.vermilion} castShadow receiveShadow />
      <Instanced geometry={plankGeo} material={m.woodMid} items={planks} castShadow={false} receiveShadow />
      {[-width / 2 + 0.1, width / 2 - 0.1].map((z) => (
        <mesh key={z} geometry={rail} position={[0, 0, z]} material={m.vermilion} castShadow />
      ))}
      <Instanced geometry={postGeo} material={m.vermilion} items={posts} />
      {[-length / 2 + 0.3, length / 2 - 0.3].map((x) =>
        [-width / 2 + 0.1, width / 2 - 0.1].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 1.25, z]} material={m.gold}>
            <sphereGeometry args={[0.14, 12, 8]} />
          </mesh>
        )),
      )}
    </group>
  )
}

/** The koi pond's arched bridge; the model spans 17.5 m and is stretched to `length`. */
function ArchedBridge({ length = 17.5 }) {
  return (
    <ModelBoundary fallback={<ArchedBridgeShell length={length} />}>
      <StaticModel url={BRIDGE_URL} scale={[length / 17.5, 1, 1]} />
    </ModelBoundary>
  )
}

// Drift the shared water normal map, so basins like the forge trough ripple too.
function Ripples() {
  const m = getMaterials()
  useFrame((state) => {
    const t = state.clock.elapsedTime
    const map = m.water.normalMap
    if (map) map.offset.set(t * 0.011, Math.sin(t * 0.13) * 0.06 + t * 0.006)
  })
  return null
}

export function KoiPond({ position, radius = 8, isDayMode }) {
  const m = getMaterials()
  const rocks = useMemo(() => {
    const r = seeded(77)
    const n = 26
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + r() * 0.2
      const rr = radius + 0.15 + r() * 0.5
      return { pos: [Math.cos(a) * rr, 0.05, Math.sin(a) * rr], scale: [0.5 + r() * 0.8, 0.35 + r() * 0.5, 0.5 + r() * 0.7], rot: r() * 6, mossy: r() > 0.55 }
    })
  }, [radius])
  const lilies = useMemo(() => {
    const r = seeded(31)
    return Array.from({ length: 18 }, () => {
      const a = r() * Math.PI * 2
      const rr = 2 + r() * (radius - 3)
      return { position: [Math.cos(a) * rr, 0.04, Math.sin(a) * rr], scale: [0.35 + r() * 0.3, 1, 0.35 + r() * 0.3], rotation: [0, r() * 6, 0] }
    })
  }, [radius])
  const lilyGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 0.02, 16, 1, false, 0.3, Math.PI * 2 - 0.3), [])
  const bed = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3b4a3a", map: dirtTexture(), roughness: 1 }), [])
  // lotus flowers: a few open cups of petals on the pads
  const lotus = useMemo(() => {
    const items = []
    lilies.slice(0, 7).forEach((l, i) => {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + i
        items.push({
          position: [l.position[0] + 0.1 + Math.cos(a) * 0.06, 0.12, l.position[2] + Math.sin(a) * 0.06],
          rotation: [0.6, -a + Math.PI / 2, 0],
          scale: [0.05, 0.11, 0.03],
          color: k % 2 ? "#f9d6e1" : "#f2aac0",
        })
      }
    })
    return items
  }, [lilies])
  const petalGeo = useMemo(() => new THREE.SphereGeometry(1, 8, 6), [])
  // the ring of rocks as instances of four rock shapes, each with its moss caps
  const rockSets = useMemo(
    () =>
      [0, 1, 2, 3].map((k) => {
        const mine = rocks.filter((_, i) => i % 4 === k)
        return {
          geometry: rockGeometry(3 + k),
          rock: mine.map((rk) => ({ position: rk.pos, rotation: [0, rk.rot, 0], scale: rk.scale })),
          moss: mine
            .filter((rk) => rk.mossy)
            .map((rk) => ({
              position: [rk.pos[0], rk.pos[1] + rk.scale[1] * 0.42, rk.pos[2]],
              rotation: [0, rk.rot, 0],
              scale: [rk.scale[0] * 0.92, rk.scale[1] * 0.5, rk.scale[2] * 0.92],
            })),
        }
      }),
    [rocks],
  )
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.09, 0]} material={bed}>
        <circleGeometry args={[radius + 0.3, 48]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={m.pond} receiveShadow>
        <circleGeometry args={[radius, 96]} />
      </mesh>
      <Ripples />
      <Koi radius={3.2} speed={0.35} phase={0} y={-0.04} material={m.koi} />
      <Koi radius={4.5} speed={-0.28} phase={2} y={-0.05} material={m.koiWhite} size={0.9} />
      <Koi radius={5.4} speed={0.22} phase={4} y={-0.04} material={m.koi} size={1.1} />
      <Koi radius={2.4} speed={-0.4} phase={1} y={-0.05} material={m.koi} size={0.8} />
      <Koi radius={6.0} speed={0.3} phase={5.2} y={-0.05} material={m.koiWhite} />
      <Instanced geometry={lilyGeo} material={m.lily} items={lilies} castShadow={false} />
      <Instanced geometry={petalGeo} material={m.petal} items={lotus} castShadow={false} />
      {rockSets.map((set, k) => (
        <group key={k}>
          <Instanced geometry={set.geometry} material={m.rock} items={set.rock} receiveShadow />
          <Instanced geometry={set.geometry} material={m.moss} items={set.moss} castShadow={false} />
        </group>
      ))}
      <group rotation={[0, Math.PI / 4, 0]}>
        <ArchedBridge length={radius * 2 + 1.5} />
      </group>
      {!isDayMode && <Sparkles count={40} scale={[radius * 2.4, 3, radius * 2.4]} position={[0, 1.4, 0]} size={4} speed={0.3} color="#f5e27a" opacity={0.9} />}
      <mesh position={[0, 1, 0]} visible={false} userData={{ isCollider: true }}>
        <cylinderGeometry args={[radius + 0.7, radius + 0.7, 2, 24]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  )
}

// ---------- karesansui: the raked rock garden ----------

export function RockGarden({ position, rotation = 0 }) {
  const m = getMaterials()
  const size = [16, 11]
  const stones = useMemo(
    () => [
      [-4, -1.5, 1.2],
      [3.2, 1.6, 0.9],
      [5.4, -2.6, 0.6],
    ],
    [],
  )
  const tex = useMemo(() => rakedGravelTexture(stones, size), [stones]) // eslint-disable-line react-hooks/exhaustive-deps
  const gravel = useMemo(() => new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }), [tex])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} material={gravel} receiveShadow>
        <planeGeometry args={size} />
      </mesh>
      {[
        [0, -size[1] / 2, size[0] + 0.3, 0.3],
        [0, size[1] / 2, size[0] + 0.3, 0.3],
        [-size[0] / 2, 0, 0.3, size[1]],
        [size[0] / 2, 0, 0.3, size[1]],
      ].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.08, z]} material={m.woodDark} castShadow receiveShadow>
          <boxGeometry args={[w, 0.25, d]} />
        </mesh>
      ))}
      {stones.map(([x, z, s], i) => (
        <group key={i}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.05, z]} material={m.moss}>
            <circleGeometry args={[s * 1.5, 24]} />
          </mesh>
          <Rock position={[x, s * 0.45, z]} scale={[s, s * 1.15, s * 0.9]} seed={40 + i} rotation={i * 1.3} />
        </group>
      ))}
      {stones.map(([x, z, s], i) => (
        <Collider key={i} position={[x, 1, z]} size={[s * 1.6, 2, s * 1.6]} />
      ))}
    </group>
  )
}

// ---------- distant mountains ----------

// Ridged peaks: gullies and spurs at several scales, forest low down with darker stands, bare
// rock higher, and snow on the tallest that reaches further down the gullies.
const FOREST = new THREE.Color("#2f4232")
const FOREST_DARK = new THREE.Color("#22332a")
const ROCK = new THREE.Color("#66706f")
const ROCK_WARM = new THREE.Color("#7a7468")
const SNOW = new THREE.Color("#f2f5f7")
function mountainGeometry(seed, w, h, { snow = true, radial = 72, rows = 26 } = {}) {
  const cone = new THREE.ConeGeometry(w / 2, h, radial, rows, true)
  cone.deleteAttribute("uv")
  cone.deleteAttribute("normal")
  const g = mergeVertices(cone)
  cone.dispose()
  const pos = g.attributes.position
  const r = seeded(seed + 5)
  const o = [r() * 10, r() * 10, r() * 10, r() * 10]
  // no two peaks alike: an oval footprint and a summit pushed off centre
  const squash = 0.8 + r() * 0.4
  const lean = [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3]
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    const t = (y + h / 2) / h
    const ang = Math.atan2(z, x)
    const ridge =
      Math.abs(Math.sin(ang * 3 + o[0] + t * 2)) * 0.45 +
      Math.abs(Math.sin(ang * 7 + o[1] - t * 3)) * 0.3 +
      Math.abs(Math.sin(ang * 15 + o[2] + t * 6)) * 0.17 +
      Math.abs(Math.sin(ang * 31 + o[3] - t * 9)) * 0.08
    const patch = Math.sin(ang * 11 + o[3] + t * 13) * Math.sin(ang * 5 - t * 7 + o[0])
    if (t < 0.999) {
      // concave slopes: steeper near the summit, spreading at the foot
      const s = (1 + (ridge - 0.5) * 0.3 * (0.35 + t)) * (0.85 + 0.15 * Math.pow(1 - t, 0.5))
      x *= s
      z *= s
      y += (ridge - 0.5) * h * 0.06 * (1 - t)
      // a broken crown: shoulders and crags below the summit rather than one clean point
      y += (ridge - 0.6) * h * 0.12 * THREE.MathUtils.smoothstep(t, 0.55, 0.95)
    } else y -= h * 0.03
    x = x * squash + lean[0] * w * t * t
    z = z / squash + lean[1] * w * t * t
    pos.setXYZ(i, x, y, z)
    c.copy(FOREST).lerp(FOREST_DARK, THREE.MathUtils.clamp(patch * 0.8 + 0.3, 0, 1))
    const rockAt = 0.3 + (ridge - 0.5) * 0.25 + patch * 0.05
    c.lerp(ridge > 0.5 ? ROCK : ROCK_WARM, THREE.MathUtils.smoothstep(t, rockAt, rockAt + 0.3))
    if (snow && h > 104) c.lerp(SNOW, THREE.MathUtils.smoothstep(t + (0.5 - ridge) * 0.26, 0.7, 0.76))
    c.multiplyScalar(0.74 + 0.3 * ridge)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  g.translate(0, h / 2, 0)
  g.computeVertexNormals()
  return g
}

// Fuji: a broad cone with concave flanks, a flattened crater top and ragged snow streaks.
function fujiGeometry() {
  const H = 170
  const R = 130
  const cone = new THREE.ConeGeometry(R, H, 120, 30, true)
  cone.deleteAttribute("uv")
  cone.deleteAttribute("normal")
  const g = mergeVertices(cone)
  cone.dispose()
  const pos = g.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const low = new THREE.Color("#3e5161")
  const high = new THREE.Color("#6d7a88")
  const snow = new THREE.Color("#f4f7fa")
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const t = (pos.getY(i) + H / 2) / H
    const ang = Math.atan2(z, x)
    const gully = Math.abs(Math.sin(ang * 23)) * 0.6 + Math.abs(Math.sin(ang * 51 + 1.3)) * 0.4
    const rad = R * Math.pow(Math.max(0, 1 - t), 1.45) * (1 + (gully - 0.5) * 0.025 * t) + (t > 0.94 ? 9 : 0)
    const len = Math.hypot(x, z) || 1
    const y = Math.min(t, 0.95) * H - H / 2
    pos.setXYZ(i, (x / len) * rad, y, (z / len) * rad)
    c.copy(low).lerp(high, t)
    c.lerp(snow, THREE.MathUtils.smoothstep(t + (gully - 0.5) * 0.28 + Math.sin(ang * 7) * 0.03, 0.6, 0.66))
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  g.translate(0, H / 2, 0)
  g.computeVertexNormals()
  return g
}

// Built once per page (see cachedBlades in grass.jsx); the detail tier never changes after load.
let ranges
function mountainRanges() {
  if (ranges) return ranges
  const detail = TEX_TIER > 0
  const peaks = (() => {
    const r = seeded(19)
    const list = []
    const n = 16
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.25
      const dist = 300 + r() * 120
      const h = 70 + r() * 80
      const w = 110 + r() * 90
      list.push({ position: [Math.cos(a) * dist, -2, Math.sin(a) * dist], h, w, seed: i, far: dist > 360 })
    }
    return list
  })()
  // low forested foothills between the cedar ring and the ranges, for a layer of depth
  const hills = (() => {
    const r = seeded(29)
    return Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + r() * 0.3
      const dist = 215 + r() * 45
      return { position: [Math.cos(a) * dist, -3, Math.sin(a) * dist], h: 24 + r() * 22, w: 95 + r() * 60, seed: 100 + i }
    })
  })()
  const geos = peaks.map((p) => mountainGeometry(p.seed, p.w, p.h, detail ? {} : { radial: 40, rows: 12 }))
  const hillGeos = hills.map((p) => mountainGeometry(p.seed, p.w, p.h, { snow: false, radial: detail ? 48 : 24, rows: detail ? 10 : 6 }))
  ranges = { peaks, hills, geos, hillGeos, fuji: fujiGeometry() }
  return ranges
}

export function Mountains() {
  const m = getMaterials()
  const { peaks, hills, geos, hillGeos, fuji } = mountainRanges()
  return (
    <group>
      {peaks.map((p, i) => (
        <mesh key={i} geometry={geos[i]} position={p.position} material={p.far ? m.mountainFar : m.mountain} />
      ))}
      {hills.map((p, i) => (
        <mesh key={`h${i}`} geometry={hillGeos[i]} position={p.position} material={m.mountain} />
      ))}
      <mesh geometry={fuji} position={[-150, -2, 430]} material={m.mountainFar} />
    </group>
  )
}

// ---------- falling sakura petals around the camera ----------

export function FallingPetals({ count = 260, area = 46 }) {
  const m = getMaterials()
  const ref = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const petals = useMemo(() => {
    const r = seeded(123)
    return Array.from({ length: count }, () => ({
      x: (r() - 0.5) * area,
      y: r() * 14,
      z: (r() - 0.5) * area,
      fall: 0.5 + r() * 0.7,
      sway: 0.4 + r() * 0.8,
      phase: r() * Math.PI * 2,
      spin: 0.8 + r() * 2,
    }))
  }, [count, area])
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(0.09, 6)
    g.scale(1, 0.7, 1)
    return g
  }, [])
  useFrame((state, delta) => {
    const mesh = ref.current
    if (!mesh) return
    // hidden with the rest of the village while you're indoors
    let o = mesh
    while (o && o.visible) o = o.parent
    if (o) return
    const cam = state.camera.position
    const t = state.clock.elapsedTime
    const dt = Math.min(delta, 0.05)
    petals.forEach((p, i) => {
      p.y -= p.fall * dt
      p.x += Math.sin(t * p.sway + p.phase) * 0.6 * dt + 0.25 * dt
      if (p.y < 0) {
        p.y = 12 + Math.random() * 4
        p.x = cam.x + (Math.random() - 0.5) * area
        p.z = cam.z + (Math.random() - 0.5) * area
      }
      // keep petals around the viewer as they walk
      if (p.x - cam.x > area / 2) p.x -= area
      if (p.x - cam.x < -area / 2) p.x += area
      if (p.z - cam.z > area / 2) p.z -= area
      if (p.z - cam.z < -area / 2) p.z += area
      dummy.position.set(p.x, p.y, p.z)
      dummy.rotation.set(t * p.spin + p.phase, t * p.spin * 0.7, p.phase)
      // a petal right at the lens would fill the screen, so hide those
      const close = (p.x - cam.x) ** 2 + (p.y - cam.y) ** 2 + (p.z - cam.z) ** 2 < 9
      dummy.scale.setScalar(close ? 0 : 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  })
  return <instancedMesh ref={ref} args={[geo, m.petal, count]} frustumCulled={false} />
}

/** Fireflies drifting over the grass at night. */
export function Fireflies({ areas }) {
  return (
    <>
      {areas.map(([x, z, s], i) => (
        <Sparkles key={i} count={30} scale={[s, 4, s]} position={[x, 1.6, z]} size={3.5} speed={0.25} color="#f2df7a" opacity={0.85} />
      ))}
    </>
  )
}
