"use client"

import { memo, useEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { Billboard } from "@react-three/drei"
import * as THREE from "three"
import { Collider, NameLabel } from "./props"
import { NPCS, talking } from "./npcs"
import { DESTINATIONS, angleDelta, playerPos } from "./tour"
import { emote } from "./interior-state"
import { targets } from "./combat"

const TURN_TO_YOU = 8 // villagers turn to face you inside this distance
const BUBBLE_AT = 14 // and show a speech bubble inside this one

// shared across all villagers
const shared = {
  skin: new THREE.MeshStandardMaterial({ color: "#c68e6a", roughness: 0.7 }),
  hair: new THREE.MeshStandardMaterial({ color: "#17130f", roughness: 0.6 }),
  white: new THREE.MeshStandardMaterial({ color: "#ece8df", roughness: 0.75 }),
  straw: new THREE.MeshStandardMaterial({ color: "#c9a96a", roughness: 0.9 }),
  black: new THREE.MeshStandardMaterial({ color: "#1b1b1d", roughness: 0.55 }),
  sandal: new THREE.MeshStandardMaterial({ color: "#8a6a48", roughness: 0.85 }),
  leather: new THREE.MeshStandardMaterial({ color: "#4a3324", roughness: 0.8 }),
  bubble: new THREE.MeshBasicMaterial({ color: "#fffdf7", transparent: true, depthWrite: false }),
  dot: new THREE.MeshBasicMaterial({ color: "#2b2622", transparent: true, depthWrite: false }),
}

function Hat({ kind, sash }) {
  if (kind === "kasa") {
    // conical straw hat
    return (
      <mesh position={[0, 0.17, 0]} material={shared.straw} castShadow>
        <coneGeometry args={[0.42, 0.24, 18]} />
      </mesh>
    )
  }
  if (kind === "band") {
    // hachimaki headband over short hair
    return (
      <mesh position={[0, 0.06, 0]} material={shared.white}>
        <cylinderGeometry args={[0.2, 0.2, 0.05, 16]} />
      </mesh>
    )
  }
  if (kind === "bun") {
    return (
      <>
        <mesh position={[0, 0.17, -0.11]} material={shared.hair}>
          <sphereGeometry args={[0.09, 10, 8]} />
        </mesh>
        <mesh position={[0.07, 0.24, -0.1]} rotation={[0, 0, -0.9]} material={new THREE.MeshStandardMaterial({ color: sash, roughness: 0.5 })}>
          <cylinderGeometry args={[0.008, 0.008, 0.22, 4]} />
        </mesh>
      </>
    )
  }
  if (kind === "eboshi") {
    // the tall black hat of a shrine keeper
    return (
      <mesh position={[0, 0.27, -0.03]} rotation={[-0.15, 0, 0]} scale={[1, 1, 0.8]} material={shared.black} castShadow>
        <cylinderGeometry args={[0.1, 0.16, 0.34, 12]} />
      </mesh>
    )
  }
  if (kind === "cap") {
    return (
      <>
        <mesh position={[0, 0.08, 0]} material={new THREE.MeshStandardMaterial({ color: sash, roughness: 0.7 })}>
          <sphereGeometry args={[0.205, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        </mesh>
        <mesh position={[0, 0.08, 0.17]} rotation={[0.15, 0, 0]} material={new THREE.MeshStandardMaterial({ color: sash, roughness: 0.7 })}>
          <boxGeometry args={[0.26, 0.02, 0.16]} />
        </mesh>
      </>
    )
  }
  if (kind === "elder") {
    // white hair and a long beard
    return (
      <>
        <mesh position={[0, -0.15, 0.13]} scale={[1, 1.5, 0.7]} material={shared.white}>
          <coneGeometry args={[0.09, 0.22, 10]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.16, 0.02, -0.03]} material={shared.white}>
            <sphereGeometry args={[0.07, 8, 6]} />
          </mesh>
        ))}
      </>
    )
  }
  return null
}

/** A three-dot speech bubble that floats over a villager when you're close enough to talk. */
function Bubble({ bubble }) {
  return (
    <Billboard ref={bubble} position={[0, 2.35, 0]}>
      <mesh scale={[0.36, 0.24, 1]} material={shared.bubble} renderOrder={10}>
        <circleGeometry args={[1, 24]} />
      </mesh>
      <mesh position={[-0.1, -0.22, 0]} rotation={[0, 0, 0.5]} material={shared.bubble} renderOrder={10}>
        <circleGeometry args={[0.07, 3]} />
      </mesh>
      {[-0.12, 0, 0.12].map((x) => (
        <mesh key={x} position={[x, 0, 0.01]} material={shared.dot} renderOrder={11}>
          <circleGeometry args={[0.035, 10]} />
        </mesh>
      ))}
    </Billboard>
  )
}

const Villager = memo(function Villager({ id, npc }) {
  const root = useRef()
  const body = useRef()
  const head = useRef()
  const lArm = useRef()
  const rArm = useRef()
  const bubble = useRef()
  const [x, z] = npc.at
  const rest = useMemo(() => {
    const stop = DESTINATIONS[id]?.stop ?? [0, 0]
    return Math.atan2(stop[0] - x, stop[1] - z)
  }, [id, x, z])
  const st = useRef({ heading: rest, seed: (x * 13.7 + z * 7.3) % 6.28, show: 0, wave: 0, wasNear: false, hit: -1, hitKind: null })
  // sparring: a shuriken makes them flinch, an orb spins them round, lightning makes them shake
  useEffect(() => {
    targets.set(`v:${id}`, {
      x,
      z,
      y: 1.1,
      r: 0.6,
      hit: (kind) => {
        st.current.hit = 0
        st.current.hitKind = kind
      },
    })
    return () => targets.delete(`v:${id}`)
  }, [id, x, z])

  const mats = useMemo(
    () => ({
      robe: new THREE.MeshStandardMaterial({ color: npc.robe, roughness: 0.85 }),
      sash: new THREE.MeshStandardMaterial({ color: npc.sash, roughness: 0.6 }),
    }),
    [npc.robe, npc.sash],
  )

  useFrame((state, delta) => {
    const s = st.current
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime + s.seed
    const dx = playerPos.x - x
    const dz = playerPos.z - z
    const d = Math.hypot(dx, dz)
    const isTalking = talking.id === id

    // turn to face you when you come close, then back to the road
    const want = d < TURN_TO_YOU || isTalking ? Math.atan2(dx, dz) : rest
    s.heading += angleDelta(s.heading, want) * (1 - Math.exp(-5 * dt))
    if (root.current) root.current.rotation.y = s.heading

    // a wave when you first walk up
    const close = d < TURN_TO_YOU
    if (close && !s.wasNear && !isTalking) s.wave = 1.8
    s.wasNear = close
    s.wave = Math.max(0, s.wave - dt)
    const waving = s.wave > 0 && !isTalking

    // breathing, and a little sway; more animated while talking; a bow back when you bow
    const sinceBow = performance.now() / 1000 - emote.bowAt - 0.3
    const bowing = sinceBow > 0 && sinceBow < 1.3 && d < 14 ? Math.sin((Math.PI * sinceBow) / 1.3) * 0.42 : 0
    if (s.hit >= 0) s.hit += dt
    const hitK = s.hit >= 0 && s.hit < 1.2 ? s.hit : -1
    if (hitK < 0) s.hit = -1
    if (body.current) {
      const hop = hitK >= 0 ? Math.max(0, Math.sin(hitK * 5)) * (s.hitKind === "orb" ? 0.45 : 0.18) * Math.exp(-hitK * 2) : 0
      body.current.position.y = Math.sin(t * 1.7) * 0.012 + hop
      body.current.position.x = hitK >= 0 && s.hitKind === "palm" ? (Math.random() - 0.5) * 0.06 * (1.2 - hitK) : 0
      const flinch = hitK >= 0 ? -Math.sin(Math.min(1, hitK * 3) * Math.PI) * 0.35 : 0
      body.current.rotation.x += (bowing + flinch - body.current.rotation.x) * (1 - Math.exp(-14 * dt))
      body.current.rotation.y = hitK >= 0 && s.hitKind === "orb" ? Math.min(1, hitK / 0.9) * Math.PI * 2 : 0
    }
    if (head.current) {
      head.current.rotation.x = isTalking ? Math.sin(t * 5.2) * 0.07 : Math.sin(t * 0.6) * 0.03
      // now and then, a longer look around
      const glance = Math.sin(t * 0.13) > 0.85 ? Math.sin(t * 0.9) * 0.6 : 0
      head.current.rotation.y = isTalking ? Math.sin(t * 1.3) * 0.12 : Math.sin(t * 0.4) * 0.15 + glance
    }
    if (rArm.current) {
      const target = isTalking ? -1.15 + Math.sin(t * 4.1) * 0.25 : waving ? -2.75 : -0.05 + Math.sin(t * 1.1) * 0.03
      rArm.current.rotation.x += (target - rArm.current.rotation.x) * (1 - Math.exp(-8 * dt))
      rArm.current.rotation.z = isTalking ? -0.25 : waving ? -0.25 + Math.sin(t * 10) * 0.35 : 0
    }
    if (lArm.current) lArm.current.rotation.x = isTalking ? Math.sin(t * 2.3) * 0.12 : Math.sin(t * 1.1 + 1) * 0.03

    // speech bubble pops in when you're near, and hides while the villager is talking
    const showing = d < BUBBLE_AT && !isTalking ? 1 : 0
    s.show += (showing - s.show) * (1 - Math.exp(-10 * dt))
    if (bubble.current) {
      bubble.current.visible = s.show > 0.02
      bubble.current.scale.setScalar(Math.max(0.001, s.show))
      bubble.current.position.y = 2.35 + Math.sin(t * 2.4) * 0.05
    }
  })

  return (
    <group position={[x, 0, z]}>
      <group ref={root} rotation={[0, rest, 0]}>
        <group ref={body}>
          {/* feet */}
          {[-0.12, 0.12].map((fx) => (
            <mesh key={fx} position={[fx, 0.03, 0.06]} material={shared.sandal} castShadow>
              <boxGeometry args={[0.14, 0.05, 0.28]} />
            </mesh>
          ))}
          {/* robe, flaring to the ground */}
          <mesh position={[0, 0.62, 0]} material={mats.robe} castShadow>
            <cylinderGeometry args={[0.24, 0.36, 1.2, 14]} />
          </mesh>
          <mesh position={[0, 1.36, 0]} material={mats.robe} castShadow>
            <cylinderGeometry args={[0.23, 0.25, 0.42, 14]} />
          </mesh>
          {/* collar */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.07, 1.42, 0.2]} rotation={[0.25, 0, side * 0.45]} material={shared.white}>
              <boxGeometry args={[0.06, 0.32, 0.03]} />
            </mesh>
          ))}
          {/* sash */}
          <mesh position={[0, 1.14, 0]} material={mats.sash}>
            <cylinderGeometry args={[0.265, 0.265, 0.13, 14]} />
          </mesh>
          {npc.apron && (
            <mesh position={[0, 0.78, 0.26]} rotation={[-0.08, 0, 0]} material={shared.leather} castShadow>
              <boxGeometry args={[0.42, 0.78, 0.03]} />
            </mesh>
          )}
          {/* arms: the right one gestures while talking */}
          <group ref={lArm} position={[-0.3, 1.52, 0]}>
            <mesh position={[0, -0.25, 0]} material={mats.robe} castShadow>
              <boxGeometry args={[0.18, 0.52, 0.22]} />
            </mesh>
            <mesh position={[0, -0.54, 0.02]} material={shared.skin}>
              <sphereGeometry args={[0.058, 10, 8]} />
            </mesh>
          </group>
          <group ref={rArm} position={[0.3, 1.52, 0]}>
            <mesh position={[0, -0.25, 0]} material={mats.robe} castShadow>
              <boxGeometry args={[0.18, 0.52, 0.22]} />
            </mesh>
            <mesh position={[0, -0.54, 0.02]} material={shared.skin}>
              <sphereGeometry args={[0.058, 10, 8]} />
            </mesh>
          </group>
          {/* head */}
          <group ref={head} position={[0, 1.8, 0]}>
            <mesh material={shared.skin} castShadow>
              <sphereGeometry args={[0.18, 16, 14]} />
            </mesh>
            {npc.hat !== "elder" && (
              <mesh position={[0, 0.035, -0.025]} scale={[1.06, 1, 1.06]} material={shared.hair}>
                <sphereGeometry args={[0.185, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
              </mesh>
            )}
            {npc.hat === "elder" && (
              <mesh position={[0, 0.03, -0.04]} scale={[1.05, 0.9, 1.05]} material={shared.white}>
                <sphereGeometry args={[0.18, 14, 10, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.3]} />
              </mesh>
            )}
            {/* eyes */}
            {[-1, 1].map((side) => (
              <mesh key={side} position={[side * 0.06, 0.02, 0.165]} material={shared.black}>
                <sphereGeometry args={[0.018, 8, 6]} />
              </mesh>
            ))}
            <Hat kind={npc.hat} sash={npc.sash} />
          </group>
        </group>
      </group>
      <Bubble bubble={bubble} />
      <NameLabel position={[0, 2.85, 0]} name={npc.name} size={0.3} near={9} far={20} />
      <Collider position={[0, 1, 0]} size={[0.8, 2, 0.8]} />
    </group>
  )
})

/** One villager outside each building, who tells you what Ashwin did there. */
export function Villagers() {
  return (
    <>
      {Object.entries(NPCS).map(([id, npc]) => (
        <Villager key={id} id={id} npc={npc} />
      ))}
    </>
  )
}
