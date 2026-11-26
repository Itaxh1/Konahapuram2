"use client"

import { useMemo, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Environment, Sky, Sparkles, Stars } from "@react-three/drei"
import * as THREE from "three"
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { getMaterials } from "./materials"
import { cloudTexture, rakedGravelTexture, seeded } from "./textures"
import { Collider, Instanced, Rock } from "./props"

// a low, late-afternoon sun from the west: long shadows that model the buildings
export const SUN_DIRECTION = new THREE.Vector3(-0.78, 0.5, -0.32).normalize()
const MOON_DIRECTION = new THREE.Vector3(0.45, 0.7, -0.55).normalize()
const SKY = { turbidity: 6.5, rayleigh: 1.6, mieCoefficient: 0.005, mieDirectionalG: 0.86 }

/**
 * A directional light whose shadow map covers only the area in front of the camera, so the same
 * map size gives much sharper shadows. The covered area moves in whole shadow-map texels,
 * which stops shadow edges from shimmering as the player walks.
 */
function FollowLight({ direction, intensity, color, mapSize, extent = 46, follow = true }) {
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
    if (follow) {
      camera.getWorldDirection(ahead)
      ahead.y = 0
      if (ahead.lengthSq() < 1e-6) ahead.set(0, 0, 1)
      ahead.normalize()
      focus.copy(camera.position).addScaledVector(ahead, extent * 0.5)
      focus.y = 0
    } else {
      focus.set(0, 0, 0)
    }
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
        shadow-bias={-0.00025}
        shadow-normalBias={0.035}
      />
    </>
  )
}

/** Big soft clouds far off around the horizon, drifting slowly. */
function SkyClouds({ count = 16 }) {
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
        (seed) => new THREE.SpriteMaterial({ map: cloudTexture(seed), fog: false, depthWrite: false, transparent: true, opacity: 0.92 }),
      ),
    [],
  )
  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += Math.min(delta, 0.05) * 0.0035
  })
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <sprite key={i} position={c.position} scale={c.scale} material={materials[c.tex]} />
      ))}
    </group>
  )
}

// ---------- sky, fog and light ----------

export function Atmosphere({ isDayMode, shadowSize = 2048, environment = true }) {
  const sunPosition = useMemo(() => SUN_DIRECTION.clone().multiplyScalar(1000).toArray(), [])
  const moonColor = useMemo(() => new THREE.Color(2.4, 2.3, 2.05), [])
  // a small shadow map (the preview) covers the whole village instead of following the camera
  const follow = shadowSize > 1024

  if (isDayMode) {
    return (
      <>
        <color attach="background" args={["#c9d5de"]} />
        {/* exponential haze: crisp nearby, distant hills fade into the sky */}
        <fogExp2 attach="fog" args={["#c9d5de", 0.002]} />
        <Sky sunPosition={sunPosition} {...SKY} />
        {environment && (
          <Environment key="day-env" resolution={64} frames={1} environmentIntensity={0.55}>
            <Sky sunPosition={sunPosition} {...SKY} />
          </Environment>
        )}
        <SkyClouds />
        <hemisphereLight args={["#cfe1ff", "#5e5236", 0.5]} />
        <FollowLight
          direction={SUN_DIRECTION}
          intensity={3.1}
          color="#ffdcae"
          mapSize={shadowSize}
          extent={follow ? 46 : 95}
          follow={follow}
        />
      </>
    )
  }

  return (
    <>
      <color attach="background" args={["#070b18"]} />
      <fogExp2 attach="fog" args={["#0b1226", 0.0052]} />
      <Stars radius={300} depth={60} count={2600} factor={5} saturation={0} fade speed={0.4} />
      {/* brighter than white, so bloom gives it a glow */}
      <mesh position={MOON_DIRECTION.clone().multiplyScalar(420).toArray()}>
        <sphereGeometry args={[9, 24, 16]} />
        <meshBasicMaterial color={moonColor} fog={false} toneMapped={false} />
      </mesh>
      <hemisphereLight args={["#34477e", "#0a0d16", 0.62]} />
      <FollowLight
        direction={MOON_DIRECTION}
        intensity={0.8}
        color="#9db3ff"
        mapSize={shadowSize / 2}
        extent={follow ? 46 : 95}
        follow={follow}
      />
    </>
  )
}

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

// ---------- ground and paths ----------

export function Ground() {
  const m = getMaterials()
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.1, 0]} material={m.grass} receiveShadow>
      <planeGeometry args={[900, 900]} />
    </mesh>
  )
}

// A strip of path between two points, with UVs scaled to its length so the texture doesn't stretch.
function pathGeometry(a, b, width) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const g = new THREE.PlaneGeometry(width, len, 1, 1)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (width / 4.5), uv.getY(i) * (len / 6))
  return { g, len }
}

export function Paths({ segments, plazaRadius = 16 }) {
  const m = getMaterials()
  const strips = useMemo(
    () =>
      segments.map(([a, b, w = 4.5]) => {
        const { g } = pathGeometry(a, b, w)
        const angle = Math.atan2(b[0] - a[0], b[1] - a[1])
        return { g, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], angle }
      }),
    [segments],
  )
  const ring = useMemo(() => {
    const g = new THREE.RingGeometry(plazaRadius, plazaRadius + 4, 72, 1)
    const uv = g.attributes.uv
    const pos = g.attributes.position
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getY(i) / 6)
    return g
  }, [plazaRadius])
  return (
    <group>
      {strips.map(({ g, mid, angle }, i) => (
        <mesh key={i} geometry={g} material={m.dirt} position={[mid[0], -0.06 + i * 0.0005, mid[1]]} rotation={[-Math.PI / 2, 0, angle]} receiveShadow />
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} material={m.plaza} receiveShadow>
        <circleGeometry args={[plazaRadius, 64]} />
      </mesh>
      <mesh geometry={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} material={m.dirt} receiveShadow />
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
  const geo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 9), [])
  return <Instanced geometry={geo} material={m.stone} items={items} castShadow={false} receiveShadow />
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

function ArchedBridge({ length = 17, width = 2.4, rise = 1.8 }) {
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
  const postGeo = useMemo(() => new THREE.BoxGeometry(0.14, 1.1, 0.14), [])
  return (
    <group>
      <mesh geometry={deck} material={m.vermilion} castShadow receiveShadow />
      {[-width / 2 + 0.1, width / 2 - 0.1].map((z) => (
        <mesh key={z} geometry={rail} position={[0, 0, z]} material={m.vermilion} castShadow />
      ))}
      <Instanced geometry={postGeo} material={m.vermilion} items={posts} />
      {[-length / 2 + 0.3, length / 2 - 0.3].map((x) =>
        [-width / 2 + 0.1, width / 2 - 0.1].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 1.25, z]} material={m.gold}>
            <sphereGeometry args={[0.14, 10, 8]} />
          </mesh>
        )),
      )}
    </group>
  )
}

// Drift the shared water normal map, so every pond and basin ripples.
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
    const n = 18
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + r() * 0.2
      const rr = radius + 0.2 + r() * 0.5
      return { pos: [Math.cos(a) * rr, 0.05, Math.sin(a) * rr], scale: [0.6 + r() * 0.8, 0.4 + r() * 0.5, 0.6 + r() * 0.7], seed: i + 3, rot: r() * 6, mossy: r() > 0.6 }
    })
  }, [radius])
  const lilies = useMemo(() => {
    const r = seeded(31)
    return Array.from({ length: 14 }, () => {
      const a = r() * Math.PI * 2
      const rr = 2 + r() * (radius - 3)
      return { position: [Math.cos(a) * rr, 0.04, Math.sin(a) * rr], scale: [0.35 + r() * 0.3, 1, 0.35 + r() * 0.3], rotation: [0, r() * 6, 0] }
    })
  }, [radius])
  const lilyGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 0.02, 14, 1, false, 0.3, Math.PI * 2 - 0.3), [])
  return (
    <group position={position}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.09, 0]}>
        <circleGeometry args={[radius + 0.3, 48]} />
        <meshStandardMaterial color="#1a2a22" roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={m.water} receiveShadow>
        <circleGeometry args={[radius, 64]} />
      </mesh>
      <Ripples />
      <Koi radius={3.2} speed={0.35} phase={0} y={-0.04} material={m.koi} />
      <Koi radius={4.5} speed={-0.28} phase={2} y={-0.05} material={m.koiWhite} size={0.9} />
      <Koi radius={5.4} speed={0.22} phase={4} y={-0.04} material={m.koi} size={1.1} />
      <Koi radius={2.4} speed={-0.4} phase={1} y={-0.05} material={m.koi} size={0.8} />
      <Koi radius={6.0} speed={0.3} phase={5.2} y={-0.05} material={m.koiWhite} />
      <Instanced geometry={lilyGeo} material={m.lily} items={lilies} castShadow={false} />
      {lilies.slice(0, 5).map((l, i) => (
        <mesh key={i} position={[l.position[0] + 0.1, 0.12, l.position[2]]}>
          <sphereGeometry args={[0.1, 8, 6]} />
          <meshStandardMaterial color="#f6c3d4" roughness={0.6} />
        </mesh>
      ))}
      {rocks.map((rk, i) => (
        <Rock key={i} position={rk.pos} scale={rk.scale} seed={rk.seed} rotation={rk.rot} mossy={rk.mossy} />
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
            <circleGeometry args={[s * 1.5, 18]} />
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

// A ridged peak: smooth shading, gullies, forest low down, bare rock higher, snow on the tallest.
const FOREST = new THREE.Color("#344437")
const ROCK = new THREE.Color("#5f6970")
const SNOW = new THREE.Color("#eef2f5")
function mountainGeometry(seed, w, h) {
  const cone = new THREE.ConeGeometry(w / 2, h, 32, 12, true)
  cone.deleteAttribute("uv")
  cone.deleteAttribute("normal")
  const g = mergeVertices(cone)
  cone.dispose()
  const pos = g.attributes.position
  const r = seeded(seed + 5)
  const o1 = r() * 10
  const o2 = r() * 10
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let y = pos.getY(i)
    let z = pos.getZ(i)
    const t = (y + h / 2) / h
    const ang = Math.atan2(z, x)
    const ridge = Math.abs(Math.sin(ang * 3 + o1 + t * 2)) * 0.6 + Math.abs(Math.sin(ang * 7 + o2 - t * 3)) * 0.4
    if (t < 0.999) {
      const s = 1 + (ridge - 0.5) * 0.26 * (0.35 + t)
      x *= s
      z *= s
      y += (ridge - 0.5) * h * 0.05 * (1 - t)
    }
    pos.setXYZ(i, x, y, z)
    c.copy(FOREST).lerp(ROCK, THREE.MathUtils.smoothstep(t + (ridge - 0.5) * 0.18, 0.28, 0.62))
    if (h > 118) c.lerp(SNOW, THREE.MathUtils.smoothstep(t + (ridge - 0.5) * 0.1, 0.78, 0.86))
    c.multiplyScalar(0.78 + 0.22 * ridge)
    colors.set([c.r, c.g, c.b], i * 3)
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3))
  g.translate(0, h / 2, 0)
  g.computeVertexNormals()
  return g
}

export function Mountains() {
  const m = getMaterials()
  const peaks = useMemo(() => {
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
  }, [])
  const geos = useMemo(() => peaks.map((p) => mountainGeometry(p.seed, p.w, p.h)), [peaks])
  const fuji = useMemo(() => {
    const body = new THREE.ConeGeometry(130, 170, 48, 8, true)
    body.translate(0, 85, 0)
    const low = new THREE.Color("#4f6072")
    const high = new THREE.Color("#8c9cad")
    const c = new THREE.Color()
    const pos = body.attributes.position
    const colors = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      c.copy(low).lerp(high, pos.getY(i) / 170)
      colors.set([c.r, c.g, c.b], i * 3)
    }
    body.setAttribute("color", new THREE.BufferAttribute(colors, 3))
    const cap = new THREE.ConeGeometry(36, 47, 40, 1, true)
    cap.translate(0, 170 - 23.5 + 0.5, 0)
    return { body, cap }
  }, [])
  return (
    <group>
      {peaks.map((p, i) => (
        <mesh key={i} geometry={geos[i]} position={p.position} material={p.far ? m.mountainFar : m.mountain} />
      ))}
      <group position={[-150, -2, 430]}>
        <mesh geometry={fuji.body} material={m.mountainFar} />
        <mesh geometry={fuji.cap} material={m.snow} />
      </group>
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
