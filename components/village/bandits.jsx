"use client"

// The bandit camp at the north-west edge of the village: tents round a fire, and four bandits who
// draw on you when you come close. Each one closes in, raises its blade (your cue to dodge or hit
// first), and strikes. Shuriken, the orb, the thunder palm and your katana all hurt them; beaten,
// they fall, and come back to the camp a while later.

import { useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { Billboard } from "@react-three/drei"
import * as THREE from "three"
import { getMaterials, whenPhoto } from "./materials"
import { Collider } from "./props"
import { Bonfire, BurningWreck, SmokeColumn } from "./fire"
import { Banners, Clutter } from "./life"
import { Near } from "./near"
import { CAMP, actor, hurtPlayer, inCombat, targets, tickVitals, vitals } from "./combat"
import { achieve, getRoomSnapshot } from "./interior-state"
import { sfx } from "./sfx"
import { BanditModel } from "./bandit-model"
import { ModelBoundary } from "./rig"

const DAMAGE = { sword: 1, shuriken: 1, palm: 2, orb: 3 }
const MAX_HP = 4
const SPEED = 3.3
const SIGHT = 13
const LEASH = 22
const REACH = 1.75
const RESPAWN = 25
const WINDUP = 0.75
// only this many swing at you at once; the rest circle, waiting their turn
const MAX_ATTACKERS = 2
const swinging = (o) => o && (o.mode === "windup" || o.mode === "strike" || o.mode === "recover")

const HOMES = [
  [-3.5, 2.5],
  [3.2, 2.2],
  [-2.2, -3.4],
  [3.4, -2.6],
]

// where every bandit is, so they spread out around you instead of stacking
const positions = []
let downCount = 0
let cleared = false

const angleTo = (from, to) => {
  let d = to - from
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

function Bandit({ index, home }) {
  const m = getMaterials()
  const root = useRef()
  const body = useRef()
  const arm = useRef()
  const blade = useRef()
  const bar = useRef()
  const barFill = useRef()
  const st = useRef({
    x: home[0],
    z: home[1],
    heading: Math.random() * 6,
    hp: MAX_HP,
    mode: "idle",
    t: 0,
    vx: 0,
    vz: 0,
    flash: 0,
    downAt: 0,
  })
  const mats = useMemo(
    () => ({
      robe: new THREE.MeshStandardMaterial({
        color: ["#3b332c", "#2e2f35", "#40362a", "#2a2b2f"][index % 4],
        roughness: 0.95,
      }),
      sash: new THREE.MeshStandardMaterial({
        color: "#8f1d16",
        roughness: 0.7,
      }),
      mask: new THREE.MeshStandardMaterial({
        color: "#1a1a1d",
        roughness: 0.8,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: "#cfd5dc",
        metalness: 0.95,
        roughness: 0.18,
        emissive: "#000000",
      }),
    }),
    [index],
  )
  // patched sashiko robes once the cloth photo has loaded (desktop)
  useEffect(
    () =>
      whenPhoto("sashiko", (tex) => {
        tex.repeat.set(2, 3)
        mats.robe.map = tex
        mats.robe.color.set(["#e8dccf", "#cdd0da", "#eadbc6", "#c9cbd1"][index % 4])
        mats.robe.needsUpdate = true
      }),
    [mats, index],
  )
  const id = `bandit:${index}`

  useEffect(() => {
    const s = st.current
    positions[index] = s
    const target = {
      get x() {
        return CAMP.x + s.x
      },
      get z() {
        return CAMP.z + s.z
      },
      y: 1.1,
      r: 0.55,
      hit: (kind, dir) => {
        if (s.mode === "down") return
        s.hp -= DAMAGE[kind] ?? 1
        s.flash = 0.18
        const len = dir ? Math.hypot(dir.x, dir.z) || 1 : 1
        const push = kind === "orb" ? 9 : kind === "palm" ? 7 : 4
        if (dir) {
          s.vx = (dir.x / len) * push
          s.vz = (dir.z / len) * push
        }
        inCombat()
        sfx.hit()
        if (s.hp <= 0) {
          s.mode = "down"
          s.t = 0
          downCount += 1
          if (downCount >= HOMES.length && !cleared) {
            cleared = true
            achieve("bandits")
          }
        } else {
          s.mode = "hurt"
          s.t = 0
        }
      },
    }
    targets.set(id, target)
    return () => {
      targets.delete(id)
      positions[index] = null
    }
  }, [id, index])

  useFrame((state, delta) => {
    const s = st.current
    const dt = Math.min(delta, 0.05)
    s.t += dt
    const time = state.clock.elapsedTime + index
    const wx = CAMP.x + s.x
    const wz = CAMP.z + s.z
    const dx = actor.x - wx
    const dz = actor.z - wz
    const d = Math.hypot(dx, dz)
    const outside = !getRoomSnapshot().inside
    const playerDown = performance.now() / 1000 < vitals.downUntil
    const toPlayer = Math.atan2(dx, dz)
    const fromHome = Math.hypot(s.x - home[0], s.z - home[1])

    // knockback slides out
    s.x += s.vx * dt
    s.z += s.vz * dt
    s.vx *= Math.exp(-6 * dt)
    s.vz *= Math.exp(-6 * dt)
    s.flash = Math.max(0, s.flash - dt)

    let speed = 0
    let strafe = 0
    let face = s.heading
    switch (s.mode) {
      case "idle": {
        // warming hands by the fire, looking around now and then
        face = Math.atan2(-s.x, -s.z) + Math.sin(time * 0.3) * 0.4
        if (fromHome > 0.4) {
          face = Math.atan2(home[0] - s.x, home[1] - s.z)
          speed = 1.6
        }
        if (outside && !playerDown && d < SIGHT) {
          s.mode = "chase"
          s.t = 0
          sfx.hit()
        }
        break
      }
      case "chase": {
        face = toPlayer
        inCombat()
        if (!outside || playerDown || d > SIGHT + 6 || fromHome > LEASH) {
          s.mode = "idle"
          break
        }
        const myTurn = positions.filter((o) => o !== s && swinging(o)).length < MAX_ATTACKERS
        if (myTurn) {
          if (d > REACH) speed = SPEED
          else if (s.t > 0.25) {
            s.mode = "windup"
            s.t = 0
          }
        } else {
          // wait your turn: hold a ring around the player, side-stepping
          if (d > 3.7) speed = SPEED
          else if (d < 2.7) speed = -1.4
          strafe = (index % 2 ? 1 : -1) * 1.1
        }
        break
      }
      case "windup": {
        face = s.heading + angleTo(s.heading, toPlayer) * Math.min(1, dt * 4)
        if (s.t > WINDUP) {
          s.mode = "strike"
          s.t = 0
          sfx.throwStar()
          // the blade lands if you're still in front of it
          if (d < REACH + 0.5 && Math.abs(angleTo(s.heading, toPlayer)) < 1.0) hurtPlayer(1, { x: dx / (d || 1), z: dz / (d || 1) })
        }
        break
      }
      case "strike":
        if (s.t > 0.18) {
          s.mode = "recover"
          s.t = 0
        }
        break
      case "recover":
        if (s.t > 0.75) {
          s.mode = "chase"
          s.t = 0
        }
        break
      case "hurt":
        if (s.t > 0.4) {
          s.mode = "chase"
          s.t = 0.2
        }
        break
      case "down":
        if (s.t > RESPAWN && d > 16) {
          // back on their feet at the fire
          s.mode = "idle"
          s.hp = MAX_HP
          s.x = home[0]
          s.z = home[1]
          downCount = Math.max(0, downCount - 1)
        }
        break
    }

    // for the rigged model's clips
    s.anim ??= { speed: 0, strafe: 0 }
    s.anim.speed = speed
    s.anim.strafe = strafe

    if (s.mode !== "down") {
      // keep apart from the others
      positions.forEach((o, j) => {
        if (!o || j === index || o.mode === "down") return
        const ox = s.x - o.x
        const oz = s.z - o.z
        const od = Math.hypot(ox, oz)
        if (od < 1.3 && od > 0.001) {
          s.x += (ox / od) * (1.3 - od) * 0.5
          s.z += (oz / od) * (1.3 - od) * 0.5
        }
      })
      s.heading += angleTo(s.heading, face) * Math.min(1, dt * 8)
      s.x += (Math.sin(s.heading) * speed + Math.cos(s.heading) * strafe) * dt
      s.z += (Math.cos(s.heading) * speed - Math.sin(s.heading) * strafe) * dt
    }

    if (root.current) {
      root.current.position.set(s.x, 0, s.z)
      root.current.rotation.y = s.heading
    }
    if (body.current) {
      const fall = s.mode === "down" ? Math.min(1, s.t / 0.5) : 0
      body.current.rotation.x = s.mode === "hurt" ? -0.35 * Math.sin(Math.min(1, s.t / 0.4) * Math.PI) : -fall * 1.45
      // the rigged model bobs in its own stride
      body.current.position.y = !s.rigged && (speed !== 0 || strafe !== 0) ? Math.abs(Math.sin(time * 9)) * 0.06 : 0
      body.current.position.z = -fall * 0.3
    }
    if (arm.current) {
      // sword arm: down at rest, up over the head in the wind-up, cutting down in the strike
      const target =
        s.mode === "windup"
          ? -2.9
          : s.mode === "strike"
            ? -0.6
            : s.mode === "recover"
              ? -0.5
              : s.mode === "chase" || s.mode === "hurt"
                ? -1.0
                : -0.15
      arm.current.rotation.x += (target - arm.current.rotation.x) * Math.min(1, dt * (s.mode === "strike" ? 30 : 10))
    }
    if (blade.current) {
      // the raised blade glints red: the cue to get out of the way
      blade.current.visible = s.mode !== "idle" && s.mode !== "down"
      mats.steel.emissive.setRGB(s.mode === "windup" ? 1.6 + Math.sin(time * 30) * 0.4 : 0, 0, 0)
    }
    mats.robe.emissive.setRGB(s.flash * 3, s.flash * 2.4, s.flash * 2)
    if (bar.current) {
      bar.current.visible = s.mode !== "down" && s.mode !== "idle"
      if (barFill.current) {
        const k = Math.max(0, s.hp / MAX_HP)
        barFill.current.scale.x = Math.max(0.001, k)
        barFill.current.position.x = -0.4 * (1 - k)
      }
    }
  })

  return (
    <group ref={root} position={[home[0], 0, home[1]]}>
      <group ref={body}>
        <ModelBoundary>
          <BanditModel state={st} windup={WINDUP} />
        </ModelBoundary>
        {[-0.12, 0.12].map((fx) => (
          <mesh key={fx} position={[fx, 0.04, 0.06]} castShadow>
            <boxGeometry args={[0.14, 0.06, 0.28]} />
            <meshStandardMaterial color="#2a2018" roughness={1} />
          </mesh>
        ))}
        <mesh position={[0, 0.62, 0]} material={mats.robe} castShadow>
          <cylinderGeometry args={[0.27, 0.36, 1.24, 14]} />
        </mesh>
        <mesh position={[0, 1.32, 0]} material={mats.robe} castShadow>
          <cylinderGeometry args={[0.33, 0.28, 0.5, 14]} />
        </mesh>
        <mesh position={[0, 1.02, 0]} material={mats.sash}>
          <cylinderGeometry args={[0.3, 0.3, 0.12, 14]} />
        </mesh>
        {/* head: a dark cloth mask over the face, a ragged straw hat */}
        <mesh position={[0, 1.78, 0]} material={m.skin} castShadow>
          <sphereGeometry args={[0.19, 14, 12]} />
        </mesh>
        <mesh position={[0, 1.72, 0.02]} scale={[1.04, 0.62, 1.04]} material={mats.mask}>
          <sphereGeometry args={[0.19, 14, 10]} />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[sd * 0.065, 1.82, 0.175]}>
            <sphereGeometry args={[0.02, 6, 4]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        ))}
        <mesh position={[0, 2.02, 0]} rotation={[0.08, 0, 0.05]} material={m.straw} castShadow>
          <coneGeometry args={[0.5, 0.26, 10]} />
        </mesh>
        {/* left arm, and the sword arm */}
        <mesh position={[-0.36, 1.25, 0]} rotation={[0.1, 0, 0.12]} material={mats.robe} castShadow>
          <cylinderGeometry args={[0.09, 0.12, 0.6, 8]} />
        </mesh>
        <group ref={arm} position={[0.36, 1.5, 0]}>
          <mesh position={[0, -0.28, 0]} material={mats.robe} castShadow>
            <cylinderGeometry args={[0.09, 0.12, 0.6, 8]} />
          </mesh>
          <mesh position={[0, -0.6, 0]} material={m.skin}>
            <sphereGeometry args={[0.06, 8, 6]} />
          </mesh>
          <group ref={blade} position={[0, -0.62, 0.05]} rotation={[Math.PI / 2, 0, 0]}>
            <mesh position={[0, 0.12, 0]}>
              <cylinderGeometry args={[0.02, 0.02, 0.24, 6]} />
              <meshStandardMaterial color="#1b1b22" />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.012, 10]} />
              <meshStandardMaterial color="#6b5420" metalness={0.8} roughness={0.4} />
            </mesh>
            <mesh position={[0, 0.72, 0]} material={mats.steel} castShadow>
              <boxGeometry args={[0.035, 0.9, 0.008]} />
            </mesh>
          </group>
        </group>
      </group>
      {/* health bar */}
      <Billboard ref={bar} position={[0, 2.25, 0]} visible={false}>
        <mesh>
          <planeGeometry args={[0.84, 0.1]} />
          <meshBasicMaterial color="#1a0d0b" transparent opacity={0.75} depthWrite={false} />
        </mesh>
        <mesh ref={barFill} position={[0, 0, 0.001]}>
          <planeGeometry args={[0.8, 0.06]} />
          <meshBasicMaterial color="#d8382a" toneMapped={false} />
        </mesh>
      </Billboard>
    </group>
  )
}

// one tent side: canvas that sags between the ridge and the ground, and between the poles
let tentSide
function tentGeometry() {
  if (tentSide) return tentSide
  // length along the ridge (2.8), slant height from ridge to ground (2.6)
  const g = new THREE.PlaneGeometry(2.8, 2.6, 10, 8)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 2.8 + 0.5
    const v = p.getY(i) / 2.6 + 0.5
    p.setZ(i, -0.12 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) - 0.018 * Math.sin(v * 17 + u * 4))
  }
  g.rotateY(Math.PI / 2)
  g.computeVertexNormals()
  tentSide = g
  return g
}

function Tent({ position, rotation = 0, color = "#6b5a44" }) {
  const m = getMaterials()
  const cloth = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 1,
        side: THREE.DoubleSide,
      }),
    [color],
  )
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-1, 1].map((sd) => (
        <mesh
          key={sd}
          position={[sd * 0.95, 1.0, 0]}
          rotation={[0, 0, sd * 0.86]}
          scale={[sd, 1, 1]}
          geometry={tentGeometry()}
          material={cloth}
          castShadow
          receiveShadow
        />
      ))}
      {/* guy ropes from the ridge ends to pegs, and pegs holding the canvas hems */}
      {[-1, 1].map((sz) => (
        <group key={sz}>
          <mesh position={[0, 0.94, sz * 2.0]} rotation={[-sz * 0.568, 0, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 2.23, 3]} />
            <meshStandardMaterial color="#b9a888" roughness={1} />
          </mesh>
          {[0, -1.93, 1.93].map((px) => (
            <mesh key={px} position={[px, 0.07, px === 0 ? sz * 2.6 : sz * 1.4]} material={m.woodDark}>
              <cylinderGeometry args={[0.025, 0.015, 0.2, 4]} />
            </mesh>
          ))}
        </group>
      ))}
      {[-1.4, 1.4].map((z) => (
        <mesh key={z} position={[0, 0.95, z]} material={m.woodDark}>
          <cylinderGeometry args={[0.04, 0.04, 1.9, 5]} />
        </mesh>
      ))}
      <mesh position={[0, 1.88, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.woodDark}>
        <cylinderGeometry args={[0.035, 0.035, 3.0, 5]} />
      </mesh>
      <Collider position={[0, 0.8, 0]} size={[3.8, 1.6, 2.9]} />
    </group>
  )
}

/** The camp: tents, a fire, crates, red banners, and the bandits. */
export function BanditCamp() {
  const tick = useRef(0)
  useFrame((_, dt) => {
    tick.current -= dt
    if (tick.current <= 0) {
      tick.current = 0.5
      tickVitals()
    }
  })
  return (
    <Near at={[CAMP.x, CAMP.z]} within={80}>
      <group position={[CAMP.x, 0, CAMP.z]}>
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[10, 40]} />
          <meshStandardMaterial color="#6e5d45" roughness={1} />
        </mesh>
        <Bonfire position={[0, 0, 0]} size={1.1} light={false} />
        <SmokeColumn position={[0, 1.8, 0]} height={14} width={2.6} count={16} opacity={0.4} />
        <Tent position={[-6.5, 0, 3.5]} rotation={0.9} />
        <Tent position={[6.2, 0, 4.2]} rotation={-0.8} color="#5a4c3c" />
        <Tent position={[0.5, 0, 7.2]} rotation={0.05} color="#4f4334" />
        {HOMES.map((h, i) => (
          <Bandit key={i} index={i} home={h} />
        ))}
      </group>
      <Clutter position={[CAMP.x - 7.5, 0, CAMP.z - 3.5]} rotation={1.2} seed={31} />
      <BurningWreck position={[CAMP.x + 13, 0, CAMP.z - 4]} rotation={0.6} />
      <Banners
        spots={[
          [CAMP.x - 9.5, CAMP.z - 6, -1],
          [CAMP.x + 9.5, CAMP.z - 6, 1],
          [CAMP.x - 4, CAMP.z - 9.5, -1],
          [CAMP.x + 4, CAMP.z - 9.5, 1],
        ]}
        colors={["#1b1b1f", "#8f1d16"]}
      />
    </Near>
  )
}
