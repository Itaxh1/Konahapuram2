"use client"

// The small things that make the village feel lived in: birds wheeling overhead, butterflies over
// the shrubs, a cat asleep by the pond, a tanuki, a postbox and a vending machine to find, roadside
// Jizo statues, a golden koi, and fireworks when you find the Konami code or hear every villager.

import { useEffect, useMemo, useReducer, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import * as THREE from "three"
import { getMaterials } from "./materials"
import { seeded } from "./textures"
import { Collider, Instanced } from "./props"
import { Cat, Chochin, Steam } from "./interiors"
import { onSecret } from "./interior-state"
import { sfx } from "./sfx"
import { Brazier } from "./fire"
import { Near } from "./near"
import { CLUTTER_URL, JIZO_URL, RAMEN_URL, StaticModel, useModelMeshes } from "./assets"
import { ModelBoundary } from "./rig"

// ---------- birds ----------

const wingShape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.9, 0.18), new THREE.Vector2(0.35, -0.12)])
const wingGeo = new THREE.ShapeGeometry(wingShape)

function Bird({ i, mat }) {
  const ref = useRef()
  const l = useRef()
  const r = useRef()
  const seed = useMemo(() => ({ phase: i * 0.7, off: [Math.sin(i * 3.1) * 3, Math.cos(i * 1.7) * 1.5, Math.cos(i * 2.3) * 3], flap: 7 + (i % 3) }), [i])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.05 + seed.phase * 0.02
    const R = 48 + Math.sin(t * 3) * 10
    const x = Math.cos(t) * R + seed.off[0]
    const z = Math.sin(t) * R + seed.off[2] - 10
    const y = 34 + Math.sin(t * 5 + i) * 3 + seed.off[1]
    if (ref.current) {
      ref.current.position.set(x, y, z)
      ref.current.rotation.y = -t - Math.PI / 2
    }
    const f = Math.sin(clock.elapsedTime * seed.flap + seed.phase)
    // flap, then glide now and then
    const glide = Math.sin(clock.elapsedTime * 0.5 + i) > 0.6 ? 0.15 : 1
    if (l.current) l.current.rotation.z = 0.15 + f * 0.6 * glide
    if (r.current) r.current.rotation.z = -0.15 - f * 0.6 * glide
  })
  return (
    <group ref={ref}>
      <group ref={l} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh geometry={wingGeo} material={mat} />
      </group>
      <group ref={r} scale={[-1, 1, 1]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh geometry={wingGeo} material={mat} />
      </group>
      <mesh material={mat} rotation={[Math.PI / 2, 0, 0]}>
        <capsuleGeometry args={[0.09, 0.4, 2, 6]} />
      </mesh>
    </group>
  )
}

function Birds({ count = 9 }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2b2622", roughness: 1, side: THREE.DoubleSide }), [])
  return (
    <group>
      {Array.from({ length: count }, (_, i) => (
        <Bird key={i} i={i} mat={mat} />
      ))}
    </group>
  )
}

// ---------- butterflies ----------

const BUTTERFLY_SPOTS = [
  [8, -30],
  [-10, -40],
  [18, 12],
  [-16, 14],
  [30, -8],
  [-30, -12],
  [12, 34],
  [-8, 60],
]

function Butterfly({ center, i }) {
  const ref = useRef()
  const l = useRef()
  const r = useRef()
  const color = ["#f2c14e", "#f7f3e8", "#e86a3a", "#7fb5e6"][i % 4]
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide }), [color])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.6 + i * 10
    if (ref.current) {
      ref.current.position.set(center[0] + Math.sin(t * 0.9) * 2.4 + Math.sin(t * 2.3) * 0.5, 1.0 + Math.sin(t * 1.7) * 0.5 + Math.sin(t * 5) * 0.08, center[1] + Math.cos(t * 0.7) * 2.2)
      ref.current.rotation.y = Math.atan2(Math.cos(t * 0.9), -Math.sin(t * 0.7)) + Math.PI / 2
    }
    const f = Math.sin(clock.elapsedTime * 18 + i) * 0.9
    if (l.current) l.current.rotation.z = 0.2 + f
    if (r.current) r.current.rotation.z = -0.2 - f
  })
  return (
    <group ref={ref} scale={0.22}>
      <group ref={l}>
        <mesh position={[0.5, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
          <circleGeometry args={[0.55, 8]} />
        </mesh>
      </group>
      <group ref={r}>
        <mesh position={[-0.5, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
          <circleGeometry args={[0.55, 8]} />
        </mesh>
      </group>
    </group>
  )
}

// ---------- the things to find ----------

function Postbox({ position, rotation = 0 }) {
  const m = getMaterials()
  const flap = useRef()
  const open = useRef(0)
  useEffect(() => onSecret((s) => s.id === "postbox" && (open.current = 3)), [])
  useFrame((_, dt) => {
    open.current = Math.max(0, open.current - dt)
    if (flap.current) flap.current.rotation.x += ((open.current > 0 ? -1.1 : 0) - flap.current.rotation.x) * Math.min(1, dt * 6)
  })
  const red = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c8261c", roughness: 0.45, metalness: 0.1 }), [])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.25, 0]} material={m.stoneDark}>
        <cylinderGeometry args={[0.3, 0.34, 0.5, 14]} />
      </mesh>
      <mesh position={[0, 1.05, 0]} material={red} castShadow>
        <cylinderGeometry args={[0.34, 0.34, 1.1, 20]} />
      </mesh>
      <mesh position={[0, 1.66, 0]} material={red} castShadow>
        <sphereGeometry args={[0.36, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh position={[0, 1.32, 0.33]}>
        <boxGeometry args={[0.36, 0.05, 0.04]} />
        <meshStandardMaterial color="#1a1a1a" />
      </mesh>
      <group ref={flap} position={[0, 1.36, 0.345]}>
        <mesh position={[0, -0.06, 0]}>
          <boxGeometry args={[0.4, 0.12, 0.02]} />
          <meshStandardMaterial color="#a81e16" roughness={0.5} />
        </mesh>
      </group>
      <Text position={[0, 0.95, 0.35]} fontSize={0.16} color="#ffffff" anchorX="center">
        〒
      </Text>
      <Collider position={[0, 1, 0]} size={[0.8, 2, 0.8]} />
    </group>
  )
}

function VendingMachine({ position, rotation = 0, isDayMode }) {
  const panel = useRef()
  const can = useRef()
  const drop = useRef(0)
  useEffect(() => onSecret((s) => s.id === "vending" && (drop.current = 1.2)), [])
  const body = useMemo(() => new THREE.MeshStandardMaterial({ color: "#e9edf0", roughness: 0.35, metalness: 0.2 }), [])
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff" }), [])
  glow.color.setRGB(...(isDayMode ? [1.15, 1.2, 1.25] : [2.2, 2.4, 2.6]))
  const drinks = ["#2f7a3a", "#c23a2a", "#2a4fa8", "#d8a02a", "#7a2a8a", "#1f8a8a"]
  useFrame((_, dt) => {
    drop.current = Math.max(0, drop.current - dt)
    if (can.current) {
      can.current.visible = drop.current > 0
      can.current.position.y = 0.95 - (1.2 - drop.current) * 0.6
    }
  })
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.95, 0]} material={body} castShadow receiveShadow>
        <boxGeometry args={[1.1, 1.9, 0.8]} />
      </mesh>
      <mesh ref={panel} position={[0, 1.3, 0.405]} material={glow}>
        <planeGeometry args={[0.95, 0.85]} />
      </mesh>
      {drinks.map((c, i) => (
        <mesh key={i} position={[-0.35 + (i % 3) * 0.35, 1.5 - Math.floor(i / 3) * 0.38, 0.43]}>
          <cylinderGeometry args={[0.06, 0.06, 0.2, 10]} />
          <meshStandardMaterial color={c} roughness={0.4} metalness={0.4} emissive={c} emissiveIntensity={isDayMode ? 0.1 : 0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.45, 0.405]}>
        <planeGeometry args={[0.7, 0.22]} />
        <meshStandardMaterial color="#202326" roughness={0.6} />
      </mesh>
      <mesh ref={can} position={[0, 0.95, 0.43]} visible={false}>
        <cylinderGeometry args={[0.06, 0.06, 0.2, 10]} />
        <meshStandardMaterial color="#2f7a3a" metalness={0.5} roughness={0.3} />
      </mesh>
      {!isDayMode && <pointLight position={[0, 1.3, 1]} intensity={6} distance={7} decay={2} color="#dfefff" />}
      <Collider position={[0, 1, 0]} size={[1.2, 2, 0.9]} />
    </group>
  )
}

function Tanuki({ position, rotation = 0 }) {
  const ref = useRef()
  const rub = useRef(0)
  useEffect(() => onSecret((s) => s.id === "tanuki" && (rub.current = 2)), [])
  useFrame(({ clock }, dt) => {
    rub.current = Math.max(0, rub.current - dt)
    if (ref.current) ref.current.rotation.z = Math.sin(clock.elapsedTime * 14) * 0.06 * rub.current
  })
  const clay = useMemo(() => new THREE.MeshStandardMaterial({ color: "#7a5a3c", roughness: 0.7 }), [])
  const light = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9c3a0", roughness: 0.7 }), [])
  const hat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b89a5a", roughness: 0.9 }), [])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <group ref={ref}>
        <mesh position={[0, 0.55, 0]} scale={[0.55, 0.6, 0.5]} material={clay} castShadow>
          <sphereGeometry args={[1, 18, 14]} />
        </mesh>
        <mesh position={[0, 0.5, 0.32]} scale={[0.36, 0.38, 0.24]} material={light}>
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
        <mesh position={[0, 1.3, 0.02]} scale={[0.36, 0.33, 0.33]} material={clay} castShadow>
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
        <mesh position={[0, 1.24, 0.28]} scale={[0.15, 0.12, 0.12]} material={light}>
          <sphereGeometry args={[1, 12, 8]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.13, 1.36, 0.27]} scale={[0.07, 0.05, 0.04]}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color="#1a1410" />
          </mesh>
        ))}
        <mesh position={[0, 1.66, 0]} material={hat} castShadow>
          <coneGeometry args={[0.5, 0.2, 18]} />
        </mesh>
        {/* the sake bottle he always carries */}
        <mesh position={[0.48, 0.55, 0.1]} material={light} castShadow>
          <capsuleGeometry args={[0.1, 0.18, 4, 10]} />
        </mesh>
      </group>
      <Collider position={[0, 0.8, 0]} size={[1.1, 1.6, 1]} />
    </group>
  )
}

// A Jizo built in code: shown if the Blender model can't load.
function JizoShell() {
  const m = getMaterials()
  const bib = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c8261c", roughness: 0.9, side: THREE.DoubleSide }), [])
  return (
    <group>
      <mesh position={[0, 0.08, 0]} material={m.stoneDark}>
        <boxGeometry args={[0.5, 0.16, 0.5]} />
      </mesh>
      <mesh position={[0, 0.45, 0]} material={m.stone} castShadow>
        <capsuleGeometry args={[0.17, 0.36, 4, 10]} />
      </mesh>
      <mesh position={[0, 0.86, 0]} material={m.stone} castShadow>
        <sphereGeometry args={[0.15, 12, 10]} />
      </mesh>
      <mesh position={[0, 0.58, 0.12]} rotation={[0.35, 0, 0]} material={bib}>
        <circleGeometry args={[0.16, 3, Math.PI / 6, (Math.PI * 4) / 6]} />
      </mesh>
      <mesh position={[0, 0.98, 0]} material={bib}>
        <cylinderGeometry args={[0.13, 0.16, 0.08, 12]} />
      </mesh>
    </group>
  )
}

/** A roadside Jizo statue in a red cap and bib. */
function Jizo({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <ModelBoundary fallback={<JizoShell />}>
        {/* the model faces -z; the row's statues face their local +z */}
        <StaticModel url={JIZO_URL} rotation={[0, Math.PI, 0]} />
      </ModelBoundary>
    </group>
  )
}

/** Three Jizo by the road. Leave a flower (E) and flowers appear at their feet, and stay. */
function JizoRow() {
  const [given, give] = useReducer(() => true, false)
  useEffect(() => onSecret((s) => s.id === "jizo" && give()), [])
  const flowers = useMemo(
    () =>
      [-60, -57.8, -55.6].flatMap((z, i) =>
        Array.from({ length: 5 }, (_, k) => ({
          p: [-4.05 + Math.sin(k * 2.4 + i) * 0.1, 0.17 + (k % 2) * 0.02, z + (k - 2) * 0.08],
          c: ["#f2f2ee", "#e8546a", "#f6c945", "#e8546a", "#f2f2ee"][k],
        })),
      ),
    [],
  )
  return (
    <group>
      {[-60, -57.8, -55.6].map((z, i) => (
        <Jizo key={z} position={[-4.4, 0, z]} rotation={Math.PI / 2 + (i - 1) * 0.08} />
      ))}
      {given &&
        flowers.map((f, i) => (
          <group key={i} position={f.p}>
            <mesh position={[0, -0.04, 0]}>
              <cylinderGeometry args={[0.006, 0.006, 0.1, 4]} />
              <meshStandardMaterial color="#3f6b2a" />
            </mesh>
            <mesh>
              <sphereGeometry args={[0.035, 8, 6]} />
              <meshStandardMaterial color={f.c} roughness={0.8} />
            </mesh>
          </group>
        ))}
    </group>
  )
}

/**
 * One golden koi among the ordinary ones, swimming deep. Look for it from the pond's edge (E) and
 * it leaps out of the water in a gold arc, once, then goes back to swimming.
 */
function GoldenKoi({ center }) {
  const ref = useRef()
  const leap = useRef(-1)
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#f2b630", metalness: 0.7, roughness: 0.28, emissive: "#7a4d00", emissiveIntensity: 0.6 }),
    [],
  )
  useEffect(() => onSecret((s) => s.id === "koi" && (leap.current = 0)), [])
  useFrame(({ clock }, dt) => {
    const g = ref.current
    if (!g) return
    const t = clock.elapsedTime * 0.31 + 1.3
    const r = 3.8 + Math.sin(t * 1.3) * 0.7
    let y = -0.1
    let pitch = 0
    if (leap.current >= 0) {
      leap.current += dt
      const k = leap.current / 1.1
      if (k < 1) {
        y = -0.1 + Math.sin(k * Math.PI) * 1.6
        pitch = (0.5 - k) * 2.2
      } else leap.current = -1
    }
    g.position.set(center[0] + Math.cos(t) * r, y, center[2] + Math.sin(t) * r)
    g.rotation.set(pitch, -t, 0, "YXZ")
    g.children[1].rotation.y = Math.sin(clock.elapsedTime * 9) * 0.5
  })
  return (
    <group ref={ref} scale={1.15}>
      <mesh material={mat} scale={[0.17, 0.1, 0.5]}>
        <sphereGeometry args={[1, 14, 10]} />
      </mesh>
      <group position={[0, 0, -0.45]}>
        <mesh material={mat} position={[0, 0, -0.14]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1, 0.25]}>
          <coneGeometry args={[0.16, 0.3, 6]} />
        </mesh>
      </group>
    </group>
  )
}

// ---------- the ramen stall ----------

/** A yatai by the main road: a cook stirring a pot of broth, noren, stools, and bowls steaming. */
// The cart built in code (body, roof, wheels, noren, pot and stools): shown if the Blender model can't load.
function RamenCartShell({ cloth, red }) {
  const m = getMaterials()
  return (
    <group>
      {/* the cart: a counter facing the road (+z here), a roof on four posts */}
      <mesh position={[0, 0.5, 0]} material={m.woodMid} castShadow receiveShadow>
        <boxGeometry args={[2.8, 1.0, 1.1]} />
      </mesh>
      <mesh position={[0, 1.04, 0.2]} material={m.woodDark} castShadow receiveShadow>
        <boxGeometry args={[3.0, 0.08, 0.8]} />
      </mesh>
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * 1.4, 1.35, sz * 0.5 - 0.1]} material={m.woodDark} castShadow>
            <boxGeometry args={[0.09, 2.7, 0.09]} />
          </mesh>
        )),
      )}
      <mesh position={[0, 2.78, 0.05]} rotation={[0.18, 0, 0]} material={m.roofTile ?? m.woodDark} castShadow>
        <boxGeometry args={[3.4, 0.08, 1.9]} />
      </mesh>
      {/* wheels */}
      {[-1, 1].map((sx) => (
        <mesh key={sx} position={[sx * 1.45, 0.42, -0.25]} rotation={[0, Math.PI / 2, 0]} material={m.woodDark} castShadow>
          <torusGeometry args={[0.38, 0.05, 6, 16]} />
        </mesh>
      ))}
      {/* noren: split cloth panels hanging under the roof */}
      {[-1.05, -0.35, 0.35, 1.05].map((x) => (
        <mesh key={x} position={[x, 2.35, 0.62]} material={cloth}>
          <planeGeometry args={[0.62, 0.62]} />
        </mesh>
      ))}
      <mesh position={[-0.7, 1.22, -0.25]} material={m.bronze} castShadow>
        <cylinderGeometry args={[0.3, 0.26, 0.36, 18]} />
      </mesh>
      {/* stools for customers */}
      {[-0.8, 0, 0.8].map((x) => (
        <group key={x} position={[x, 0, 1.15]}>
          <mesh position={[0, 0.55, 0]} material={red} castShadow>
            <cylinderGeometry args={[0.2, 0.2, 0.08, 14]} />
          </mesh>
          <mesh position={[0, 0.27, 0]} material={m.woodDark}>
            <cylinderGeometry args={[0.05, 0.08, 0.54, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function RamenStall({ position, rotation = 0, isDayMode }) {
  const m = getMaterials()
  const arm = useRef()
  const cook = useRef()
  const served = useRef(-1)
  const bowl = useRef()
  useEffect(() => onSecret((s) => s.id === "ramen" && (served.current = 0)), [])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    if (arm.current) arm.current.rotation.z = Math.sin(t * 2.4) * 0.35
    if (served.current >= 0) served.current += dt
    // when you order, the cook bows and a bowl slides over to you
    const k = served.current
    if (cook.current) cook.current.rotation.x = k >= 0 && k < 1.4 ? Math.sin((k / 1.4) * Math.PI) * 0.4 : 0
    if (bowl.current) {
      bowl.current.visible = k > 0.6
      bowl.current.position.x = 0.15 + Math.min(1, Math.max(0, (k - 0.6) / 0.5)) * 0.45
    }
  })
  const red = useMemo(() => new THREE.MeshStandardMaterial({ color: "#a8231a", roughness: 0.7 }), [])
  const cloth = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2a2d4a", roughness: 0.95, side: THREE.DoubleSide }), [])
  const bowlMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b8261c", roughness: 0.35 }), [])
  const broth = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d79a4e", roughness: 0.25 }), [])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* the cart from Blender (it faces -z, the road is +z here); the code-built cart if it can't load */}
      <ModelBoundary fallback={<RamenCartShell cloth={cloth} red={red} />}>
        <StaticModel url={RAMEN_URL} rotation={[0, Math.PI, 0]} />
      </ModelBoundary>
      {/* the noren lettering (the model's panels are blank) */}
      {[-1.05, -0.35, 0.35, 1.05].map((x, i) => (
        <Text key={x} position={[x, 2.33, 0.63]} fontSize={0.3} color="#f3ead6" anchorX="center" anchorY="middle">
          {"ラーメン"[i]}
        </Text>
      ))}
      <Chochin position={[1.75, 2.75, 0.55]} drop={0.25} mark="麺" day={isDayMode} />
      {/* the broth steaming in the pot, and the cook stirring it */}
      <Steam position={[-0.7, 1.45, -0.25]} count={7} height={1.2} size={0.3} />
      <group ref={cook} position={[0.1, 0, -0.95]}>
        <mesh position={[0, 0.85, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.32, 1.7, 12]} />
          <meshStandardMaterial color="#f1ece2" roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.95, 0]} material={m.skin} castShadow>
          <sphereGeometry args={[0.2, 14, 12]} />
        </mesh>
        <mesh position={[0, 2.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.19, 0.035, 6, 18]} />
          <meshStandardMaterial color="#f6f2ea" />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 0.07, 1.97, 0.18]}>
            <sphereGeometry args={[0.018, 6, 4]} />
            <meshStandardMaterial color="#1a1210" />
          </mesh>
        ))}
        <group ref={arm} position={[-0.25, 1.5, 0.1]}>
          <mesh position={[-0.15, -0.1, 0.25]} rotation={[0.9, 0, 0.4]}>
            <cylinderGeometry args={[0.06, 0.07, 0.6, 8]} />
            <meshStandardMaterial color="#f1ece2" roughness={0.9} />
          </mesh>
          <mesh position={[-0.35, -0.2, 0.55]} rotation={[0.3, 0, 0]} material={m.woodLight}>
            <cylinderGeometry args={[0.012, 0.012, 0.6, 4]} />
          </mesh>
        </group>
      </group>
      {/* bowls on the counter, one with its own steam */}
      {[0.5, 1.05].map((x) => (
        <group key={x} position={[x, 1.08, 0.3]}>
          <mesh material={bowlMat} castShadow>
            <sphereGeometry args={[0.13, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} material={broth}>
            <circleGeometry args={[0.12, 16]} />
          </mesh>
          <mesh position={[0.03, 0.0, 0.02]}>
            <sphereGeometry args={[0.035, 8, 6]} />
            <meshStandardMaterial color="#f7e7b0" roughness={0.6} />
          </mesh>
        </group>
      ))}
      <Steam position={[1.05, 1.15, 0.3]} count={4} height={0.5} size={0.12} />
      {/* the bowl you ordered */}
      <group ref={bowl} position={[0.15, 1.08, 0.3]} visible={false}>
        <mesh material={bowlMat} castShadow>
          <sphereGeometry args={[0.15, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        </mesh>
        <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} material={broth}>
          <circleGeometry args={[0.14, 16]} />
        </mesh>
        <mesh position={[-0.05, 0.08, 0]} rotation={[0, 0, 0.5]} material={m.woodLight}>
          <cylinderGeometry args={[0.006, 0.006, 0.3, 4]} />
        </mesh>
      </group>
      <Collider position={[0, 0.8, -0.3]} size={[3.0, 1.6, 1.9]} />
    </group>
  )
}

// ---------- set dressing: banners, barrels, crates, sacks, woodpiles, floating lanterns ----------

const BANNER_COLORS = ["#2b3a67", "#f1ebdd", "#9e1f17", "#2b3a67", "#f1ebdd", "#1f4a3a"]

/** Nobori: tall cloth banners on poles, rippling in the wind (a vertex wave in the material). */
export function Banners({ spots, colors = BANNER_COLORS }) {
  const m = getMaterials()
  const wind = useRef({ value: 0 })
  // one instanced draw per part for all the banners, coloured per banner
  const { mats, geos, parts } = useMemo(() => {
    const cloth = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide })
    cloth.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = wind.current
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uWind;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
float k = (position.x + 0.3) / 0.6;
transformed.z += sin(position.y * 2.2 - uWind * 3.4 + position.x * 3.0) * 0.07 * k + sin(uWind * 1.3) * 0.04 * k;`,
        )
    }
    cloth.customProgramCacheKey = () => "nobori"
    const parts = { pole: [], bar: [], cloth: [], band: [], emblem: [] }
    spots.forEach(([x, z, side], i) => {
      // each banner faces +z, or -z when side > 0
      const ry = side > 0 ? Math.PI : 0
      const at = (ox, oy, oz) => [x + ox * Math.cos(ry) + oz * Math.sin(ry), oy, z - ox * Math.sin(ry) + oz * Math.cos(ry)]
      parts.pole.push({ position: at(0, 2.2, 0), rotation: [0, ry, 0] })
      parts.bar.push({ position: at(0.3, 4.32, 0), rotation: [0, ry, Math.PI / 2] })
      parts.cloth.push({ position: at(0.33, 2.85, 0), rotation: [0, ry, 0], color: colors[i % colors.length] })
      // a pale band and an emblem
      parts.band.push({ position: at(0.33, 3.9, 0.012), rotation: [0, ry, 0], color: i % 2 ? "#9e1f17" : "#f1ebdd" })
      parts.emblem.push({ position: at(0.33, 3.15, 0.012), rotation: [0, ry, 0], color: i % 3 === 1 ? "#2b3a67" : "#e6c26a" })
    })
    return {
      mats: {
        cloth,
        band: new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }),
        emblem: new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }),
      },
      geos: {
        pole: new THREE.CylinderGeometry(0.04, 0.05, 4.4, 6),
        bar: new THREE.CylinderGeometry(0.02, 0.02, 0.66, 5),
        cloth: new THREE.PlaneGeometry(0.6, 2.9, 6, 16),
        band: new THREE.PlaneGeometry(0.6, 0.22),
        emblem: new THREE.CircleGeometry(0.16, 20),
      },
      parts,
    }
  }, [spots, colors])
  useFrame((_, dt) => (wind.current.value += dt))
  return (
    <group>
      <Instanced geometry={geos.pole} material={m.woodDark} items={parts.pole} />
      <Instanced geometry={geos.bar} material={m.woodDark} items={parts.bar} castShadow={false} />
      <Instanced geometry={geos.cloth} material={mats.cloth} items={parts.cloth} />
      <Instanced geometry={geos.band} material={mats.band} items={parts.band} castShadow={false} />
      <Instanced geometry={geos.emblem} material={mats.emblem} items={parts.emblem} castShadow={false} />
    </group>
  )
}

// A barrel built in code: shown if the Blender props can't load.
function BarrelShell() {
  const m = getMaterials()
  return (
    <group>
      <mesh position={[0, 0.42, 0]} material={m.woodLight} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.33, 0.84, 16]} />
      </mesh>
      {[0.12, 0.42, 0.72].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.355, 0.022, 5, 20]} />
          <meshStandardMaterial color="#5b3a22" roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 0.86, 0]} material={m.woodDark}>
        <cylinderGeometry args={[0.34, 0.34, 0.03, 16]} />
      </mesh>
      {/* the brewer's label wrapped round it */}
      <mesh position={[0, 0.48, 0]}>
        <cylinderGeometry args={[0.352, 0.345, 0.3, 16, 1, true, -0.7, 1.4]} />
        <meshStandardMaterial color="#e9dfc5" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </group>
  )
}

// A crate built in code: shown if the Blender props can't load.
function CrateShell({ size }) {
  const m = getMaterials()
  return (
    <group>
      <mesh position={[0, size / 2, 0]} material={m.woodMid} castShadow receiveShadow>
        <boxGeometry args={[size, size, size]} />
      </mesh>
      {/* dark slats across the faces */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[0, size / 2, (sd * size) / 2 + sd * 0.005]}>
          <boxGeometry args={[size * 0.98, size * 0.14, 0.01]} />
          <meshStandardMaterial color="#4a3020" roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

// A woodpile built in code: shown if the Blender props can't load.
function WoodpileShell() {
  const m = getMaterials()
  const logs = []
  for (let row = 0; row < 3; row++) for (let k = 0; k < 4 - row; k++) logs.push([(k - (3 - row) / 2) * 0.24, 0.12 + row * 0.21])
  return (
    <group>
      {logs.map(([x, y], i) => (
        <mesh key={i} position={[x, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.bark}>
          <cylinderGeometry args={[0.11, 0.11, 1.1, 8]} />
        </mesh>
      ))}
      {logs.map(([x, y], i) => (
        <mesh key={`e${i}`} position={[x, y, 0.552]}>
          <circleGeometry args={[0.1, 10]} />
          <meshStandardMaterial color="#c9a46e" roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

/** A small stack of firewood, the logs running front to back. */
// The things in a heap, by part of the clutter model: position, turn, size.
function heapItems(seed) {
  const r = seeded(seed)
  return [
    ["barrel", [0, 0, 0], r() * 6, 1],
    ["barrel", [0.8, 0, 0.15], r() * 6, 0.9],
    ["barrel", [0.4, 0.84, 0.05], r() * 6, 0.85],
    ["crate", [-0.95, 0, 0.1], r() * 0.6, 1],
    ["crate", [-0.9, 0.7, 0.05], r() * 0.8, 0.55 / 0.7],
    ["sack", [0.3, 0, 0.75], r() * 3, 1],
    ["sack", [-0.35, 0, 0.8], r() * 3, 1],
    ["woodpile", [1.9, 0, -0.1], Math.PI / 2 + r() * 0.3, 1],
  ].map(([part, position, turn, scale]) => ({ part, position, rotation: [0, turn, 0], scale }))
}

// One instanced draw per material of each part, for the whole heap.
function HeapPart({ part, items }) {
  const meshes = useModelMeshes(CLUTTER_URL, part)
  const mine = items.filter((it) => it.part === part)
  return meshes.map((mesh, i) => <Instanced key={i} geometry={mesh.geometry} material={mesh.material} items={mine} receiveShadow />)
}

// The heap built in code: shown if the Blender props can't load.
function HeapShell({ items }) {
  return items.map(({ part, position, rotation, scale }, i) => (
    <group key={i} position={position} rotation={rotation} scale={part === "crate" ? 1 : scale}>
      {part === "barrel" && <BarrelShell />}
      {part === "crate" && <CrateShell size={0.7 * scale} />}
      {part === "sack" && (
        <mesh position={[0, 0.26, 0]} rotation={[0.1, 0, 0.08]} scale={[0.32, 0.27, 0.26]}>
          <sphereGeometry args={[1, 12, 10]} />
          <meshStandardMaterial color="#c7b088" roughness={1} />
        </mesh>
      )}
      {part === "woodpile" && <WoodpileShell />}
    </group>
  ))
}

/** A heap of everyday things by a doorway: barrels, crates, sacks, a woodpile. */
export function Clutter({ position, rotation = 0, seed = 1 }) {
  const items = useMemo(() => heapItems(seed), [seed])
  return (
    <Near at={[position[0], position[2]]} within={55}>
      <group position={position} rotation={[0, rotation, 0]}>
        <ModelBoundary fallback={<HeapShell items={items} />}>
          {["barrel", "crate", "sack", "woodpile"].map((part) => (
            <HeapPart key={part} part={part} items={items} />
          ))}
        </ModelBoundary>
        <Collider position={[0.3, 0.6, 0.2]} size={[3.6, 1.2, 1.4]} />
      </group>
    </Near>
  )
}

/** Paper lanterns floating on the koi pond at night, bobbing and drifting a little. */
function PondLanterns({ center, radius = 6.6 }) {
  const ref = useRef()
  const items = useMemo(() => {
    const r = seeded(808)
    return Array.from({ length: 28 }, () => {
      const a = r() * Math.PI * 2
      const d = 1.2 + Math.sqrt(r()) * (radius - 1.4)
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, p: r() * 6, s: 0.8 + r() * 0.4 }
    })
  }, [radius])
  const glow = useMemo(() => new THREE.MeshStandardMaterial({ color: "#fff1d0", emissive: "#ffb24a", emissiveIntensity: 2.4, roughness: 0.8 }), [])
  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    ref.current.children.forEach((c, i) => {
      const it = items[i]
      c.position.set(it.x + Math.sin(t * 0.1 + it.p) * 0.3, 0.1 + Math.sin(t * 1.3 + it.p) * 0.02, it.z + Math.cos(t * 0.08 + it.p) * 0.3)
      c.rotation.set(Math.sin(t * 1.1 + it.p) * 0.06, it.p, Math.cos(t * 0.9 + it.p) * 0.06)
    })
  })
  return (
    <group position={center}>
      <group ref={ref}>
        {items.map((it, i) => (
          <mesh key={i} material={glow} scale={it.s}>
            <boxGeometry args={[0.16, 0.2, 0.16]} />
          </mesh>
        ))}
      </group>
      <pointLight position={[0, 0.8, 0]} intensity={6} distance={14} color="#ffb24a" />
    </group>
  )
}

// ---------- fireworks ----------

const FW_VERTEX = /* glsl */ `
attribute vec3 aVel;
attribute vec3 aColor;
uniform float uAge;
varying vec3 vColor;
varying float vFade;
void main() {
  vec3 p = position + aVel * uAge * (1.0 - uAge * 0.12) + vec3(0.0, -2.6 * uAge * uAge, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = 380.0 / -mv.z;
  gl_Position = projectionMatrix * mv;
  vColor = aColor;
  vFade = clamp(1.0 - uAge / 2.6, 0.0, 1.0);
}`
const FW_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vFade;
  gl_FragColor = vec4(vColor * a * 3.0, 1.0);
}`

function Burst({ origin, palette, delay }) {
  const ref = useRef()
  const age = useRef(-delay)
  const { geometry, material } = useMemo(() => {
    const n = 160
    const pos = new Float32Array(n * 3)
    const vel = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1
      const th = Math.random() * Math.PI * 2
      const s = Math.sqrt(1 - u * u)
      const speed = 9 + Math.random() * 2
      vel.set([Math.cos(th) * s * speed, u * speed, Math.sin(th) * s * speed], i * 3)
      c.set(palette[i % palette.length])
      col.set([c.r, c.g, c.b], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    g.setAttribute("aVel", new THREE.BufferAttribute(vel, 3))
    g.setAttribute("aColor", new THREE.BufferAttribute(col, 3))
    const mat = new THREE.ShaderMaterial({
      vertexShader: FW_VERTEX,
      fragmentShader: FW_FRAGMENT,
      uniforms: { uAge: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    return { geometry: g, material: mat }
  }, [palette])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  useFrame((_, dt) => {
    age.current += dt
    material.uniforms.uAge.value = Math.max(0, age.current)
    if (ref.current) ref.current.visible = age.current > 0 && age.current < 2.8
  })
  return <points ref={ref} position={origin} geometry={geometry} material={material} frustumCulled={false} visible={false} />
}


const PALETTES = [
  ["#ffcf6b", "#ff8a3d"],
  ["#ff5a7a", "#ffd1dc"],
  ["#7fd3ff", "#ffffff"],
  ["#b28cff", "#ffd27a"],
  ["#8cff9e", "#fff6a8"],
]

function Fireworks() {
  const shows = useRef([])
  const [, force] = useReducer((x) => x + 1, 0)
  const camRef = useRef(null)
  useFrame(({ camera }) => (camRef.current = camera))
  useEffect(
    () =>
      onSecret((s) => {
        if (s.id !== "konami" && s.id !== "complete") return
        const cam = camRef.current
        if (!cam) return
        const ahead = new THREE.Vector3()
        cam.getWorldDirection(ahead)
        ahead.y = 0
        ahead.normalize()
        const key = Date.now()
        const bursts = Array.from({ length: 11 }, (_, i) => {
          const side = new THREE.Vector3(-ahead.z, 0, ahead.x).multiplyScalar((Math.random() - 0.5) * 36)
          const o = cam.position.clone().addScaledVector(ahead, 48 + Math.random() * 16).add(side)
          o.y = 10 + Math.random() * 9
          return { origin: o.toArray(), palette: PALETTES[i % PALETTES.length], delay: i * 0.6 + (i % 3) * 0.12 }
        })
        bursts.forEach((b) => sfx.firework(b.delay))
        shows.current = [...shows.current.filter((sh) => key - sh.key < 12000), { key, bursts }]
        force()
      }),
    [force],
  )
  return (
    <group>
      {shows.current.map((sh) => sh.bursts.map((b, i) => <Burst key={`${sh.key}-${i}`} {...b} />))}
    </group>
  )
}

// ---------- all of it ----------

export function VillageLife({ isDayMode }) {
  return (
    <group>
      {isDayMode && <Birds />}
      {isDayMode && BUTTERFLY_SPOTS.map((c, i) => <Butterfly key={i} center={c} i={i} />)}
      <Postbox position={[10.8, 0, -76.5]} rotation={-0.4} />
      <VendingMachine position={[5.6, 0, 33]} rotation={-Math.PI / 2} isDayMode={isDayMode} />
      <Tanuki position={[-19.5, 0, -21.5]} rotation={0.8} />
      <Cat position={[33.5, 0, 31.5]} rotation={-2.3} color="#3a3330" patch="#e8e2d6" secret="pondcat" />
      <Near at={[-9.6, -36]} within={60}>
        <RamenStall position={[-9.6, 0, -36]} rotation={Math.PI / 2} isDayMode={isDayMode} />
      </Near>
      {/* braziers burning either side of the way in */}
      <Brazier position={[-3.8, 0, -66.2]} />
      <Brazier position={[3.8, 0, -66.2]} />
      <Banners
        spots={[-58, -50, -42, -34, -26, -18].flatMap((z, i) => [
          [-3.4, z, -1],
          [3.4, z + 4, 1],
        ])}
      />
      {[
        [[-12.4, 0, -32.6], 0.4, 3],
        [[16.8, 0, -52.5], -0.6, 5],
        [[9.4, 0, 40.5], 0.2, 7],
        [[-9.6, 0, 40.5], -0.3, 11],
        [[45.6, 0, 11.6], 1.5, 13],
        [[45.6, 0, -38.6], 1.4, 17],
        [[-45.6, 0, 38.6], -1.5, 19],
        [[-45.6, 0, -61.4], -1.6, 23],
      ].map(([p, rot, seed]) => (
        <Clutter key={seed} position={p} rotation={rot} seed={seed} />
      ))}
      {!isDayMode && <PondLanterns center={[26, 0, 26]} />}
      <JizoRow />
      <GoldenKoi center={[26, 0, 26]} />
      <Fireworks />
    </group>
  )
}
