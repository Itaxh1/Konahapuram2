"use client"

import { useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { NameLabel } from "./props"
import { tour, guidePos, playerPos, routeAt, angleDelta, LEAD, GUIDE_NAME } from "./tour"

const damp = (c, t, rate, dt) => c + (t - c) * (1 - Math.exp(-rate * dt))
const smooth = (t) => t * t * (3 - 2 * t)
const CRUISE = 9.5 // brisk walk, so long trips don't drag
const BRAKE = 14

/**
 * Hana, the village guide: a traveller in a white kitsune mask with a lantern on a pole.
 * Idle, she waits and turns to face you. On a tour she walks the route ahead of you,
 * waits if you fall behind, and steps aside when you arrive.
 */
export function Guide({ isDayMode = true }) {
  const root = useRef()
  const body = useRef()
  const lLeg = useRef()
  const rLeg = useRef()
  const lArm = useRef()
  const rArm = useRef()
  const pole = useRef()
  const lantern = useRef()
  const head = useRef()
  const st = useRef({
    x: guidePos.x,
    z: guidePos.z,
    heading: Math.atan2(playerPos.x - guidePos.x, playerPos.z - guidePos.z),
    speed: 0,
    vel: 0,
    phase: 0,
    tourId: 0,
    blend: 1,
    from: { x: 0, z: 0 },
    appear: 1,
    aside: null,
  })
  const at = useRef({ x: 0, z: 0, dx: 0, dz: 1 })

  const mats = useMemo(
    () => ({
      haori: new THREE.MeshStandardMaterial({ color: "#2f5e63", roughness: 0.85 }),
      haoriDark: new THREE.MeshStandardMaterial({ color: "#244a4e", roughness: 0.9 }),
      kimono: new THREE.MeshStandardMaterial({ color: "#f1ece2", roughness: 0.85 }),
      hakama: new THREE.MeshStandardMaterial({ color: "#3a3f4b", roughness: 0.9 }),
      obi: new THREE.MeshStandardMaterial({ color: "#c9a24a", roughness: 0.6, metalness: 0.2 }),
      skin: new THREE.MeshStandardMaterial({ color: "#c98f6b", roughness: 0.7 }),
      hair: new THREE.MeshStandardMaterial({ color: "#15130f", roughness: 0.6 }),
      mask: new THREE.MeshStandardMaterial({ color: "#fbf8f1", roughness: 0.35 }),
      ink: new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.5 }),
      vermilion: new THREE.MeshStandardMaterial({ color: "#d4482b", roughness: 0.5 }),
      wood: new THREE.MeshStandardMaterial({ color: "#5a3d26", roughness: 0.8 }),
      geta: new THREE.MeshStandardMaterial({ color: "#8a6a48", roughness: 0.8 }),
      paper: new THREE.MeshStandardMaterial({ color: "#f6ead0", roughness: 0.6, emissive: "#ffb35c", emissiveIntensity: 0 }),
    }),
    [],
  )
  mats.paper.emissiveIntensity = isDayMode ? 0.15 : 2.4

  useFrame((state, delta) => {
    const s = st.current
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const prevX = s.x
    const prevZ = s.z

    // a new tour: join the route a few steps ahead of the player
    if (tour.status === "leading" && s.tourId !== tour.id) {
      s.tourId = tour.id
      tour.guideS = Math.min(LEAD, tour.total)
      const start = routeAt(tour.guideS, at.current)
      if (Math.hypot(start.x - s.x, start.z - s.z) > 14) {
        // too far to walk over: appear beside the player instead
        s.x = start.x
        s.z = start.z
        s.appear = 0
        s.blend = 1
      } else {
        s.from = { x: s.x, z: s.z }
        s.blend = 0
      }
      s.aside = null
      s.speed = 0
    }

    let faceTarget = null
    if (tour.status === "leading") {
      if (tour.skip && !tour.guideDone) {
        tour.guideS = tour.total
        tour.guideDone = true
        s.blend = 1
      }
      if (!tour.guideDone) {
        const remaining = tour.total - tour.guideS
        let want = Math.min(CRUISE, Math.sqrt(2 * BRAKE * Math.max(0, remaining)) + 0.6)
        if (tour.guideS - tour.playerS > LEAD + 1.6) want = 0 // wait for the player
        s.speed = damp(s.speed, want, 4, dt)
        tour.guideS = Math.min(tour.total, tour.guideS + s.speed * dt)
        if (tour.guideS >= tour.total - 0.01) tour.guideDone = true
      }
      const p = routeAt(tour.guideS, at.current)
      let tx = p.x
      let tz = p.z
      if (tour.guideDone) {
        // step to the side of the path, so the player can walk up to the door
        if (!s.aside) s.aside = { x: p.x - p.dz * 2.3 - p.dx * 0.8, z: p.z + p.dx * 2.3 - p.dz * 0.8 }
        if (tour.skip) {
          s.x = s.aside.x
          s.z = s.aside.z
        }
        s.x = damp(s.x, s.aside.x, 5, dt)
        s.z = damp(s.z, s.aside.z, 5, dt)
      } else if (s.blend < 1) {
        s.blend = Math.min(1, s.blend + dt / 0.8)
        const k = smooth(s.blend)
        s.x = s.from.x + (tx - s.from.x) * k
        s.z = s.from.z + (tz - s.from.z) * k
      } else {
        s.x = tx
        s.z = tz
      }
    } else {
      s.speed = damp(s.speed, 0, 6, dt)
    }

    // speed from actual movement, for the walk cycle
    const moved = Math.hypot(s.x - prevX, s.z - prevZ)
    s.vel = damp(s.vel, dt > 0 ? moved / dt : 0, 10, dt)
    const toPlayer = Math.hypot(playerPos.x - s.x, playerPos.z - s.z)
    if (s.vel > 0.6 && moved > 1e-4) {
      faceTarget = Math.atan2(s.x - prevX, s.z - prevZ)
    } else if (toPlayer < 9) {
      faceTarget = Math.atan2(playerPos.x - s.x, playerPos.z - s.z)
    }
    if (faceTarget !== null) s.heading += angleDelta(s.heading, faceTarget) * (1 - Math.exp(-7 * dt))

    guidePos.x = s.x
    guidePos.z = s.z

    // pop-in when she appears beside you
    if (s.appear < 1) s.appear = Math.min(1, s.appear + dt / 0.45)
    const a = s.appear
    const pop = a < 1 ? 1 + 2.2 * Math.pow(a - 1, 3) + 1.2 * Math.pow(a - 1, 2) : 1

    if (root.current) {
      root.current.position.set(s.x, 0, s.z)
      root.current.rotation.y = s.heading
      root.current.scale.setScalar(Math.max(0.001, pop))
    }

    // walk cycle
    const amp = Math.min(1, s.vel / 6) * 0.7
    s.phase += dt * (s.vel * 1.25 + (s.vel > 0.3 ? 1.2 : 0))
    const f = Math.sin(s.phase)
    if (lLeg.current) lLeg.current.rotation.x = -f * amp
    if (rLeg.current) rLeg.current.rotation.x = f * amp
    if (lArm.current) lArm.current.rotation.x = f * amp * 0.8
    if (rArm.current) rArm.current.rotation.x = -0.55 - f * amp * 0.15
    if (body.current) {
      body.current.position.y = Math.abs(Math.cos(s.phase)) * amp * 0.07 + Math.sin(t * 1.6) * 0.008
      body.current.rotation.x = amp * 0.08
    }
    if (head.current) head.current.rotation.y = Math.sin(t * 0.5) * 0.12 * (1 - amp)
    if (lantern.current) {
      lantern.current.rotation.x = Math.sin(t * 2.1 + s.phase) * 0.12 - amp * 0.3
      lantern.current.rotation.z = Math.sin(t * 1.7) * 0.06
    }
  })

  return (
    <group ref={root} position={[guidePos.x, 0, guidePos.z]}>
      <group ref={body}>
        {/* hakama: wide pleated trousers, with geta sandals */}
        {[
          [-0.15, lLeg],
          [0.15, rLeg],
        ].map(([x, ref]) => (
          <group key={x} ref={ref} position={[x, 0.95, 0]}>
            <mesh position={[0, -0.42, 0]} material={mats.hakama} castShadow>
              <cylinderGeometry args={[0.15, 0.21, 0.86, 10]} />
            </mesh>
            <mesh position={[0, -0.9, 0.05]} material={mats.kimono}>
              <boxGeometry args={[0.13, 0.08, 0.24]} />
            </mesh>
            <mesh position={[0, -0.95, 0.05]} material={mats.geta} castShadow>
              <boxGeometry args={[0.16, 0.05, 0.3]} />
            </mesh>
          </group>
        ))}

        {/* torso: kimono under an open haori */}
        <group position={[0, 0.95, 0]}>
          <mesh position={[0, 0.34, 0]} material={mats.kimono} castShadow>
            <cylinderGeometry args={[0.25, 0.3, 0.68, 14]} />
          </mesh>
          <mesh position={[0, 0.3, -0.02]} material={mats.haori} castShadow>
            <cylinderGeometry args={[0.285, 0.36, 0.78, 14, 1, true, 0.55, Math.PI * 2 - 1.1]} />
          </mesh>
          <mesh position={[0, 0.06, 0]} material={mats.obi}>
            <cylinderGeometry args={[0.31, 0.31, 0.12, 14]} />
          </mesh>
          {/* collar lapels */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.08, 0.46, 0.24]} rotation={[0.2, 0, side * 0.42]} material={mats.haoriDark}>
              <boxGeometry args={[0.07, 0.42, 0.04]} />
            </mesh>
          ))}
          {/* left arm swings; right arm holds the lantern pole */}
          <group ref={lArm} position={[-0.36, 0.6, 0]}>
            <mesh position={[0, -0.24, 0]} material={mats.haori} castShadow>
              <boxGeometry args={[0.22, 0.5, 0.26]} />
            </mesh>
            <mesh position={[0, -0.52, 0.02]} material={mats.skin}>
              <sphereGeometry args={[0.065, 10, 8]} />
            </mesh>
          </group>
          <group ref={rArm} position={[0.36, 0.6, 0]}>
            <mesh position={[0, -0.24, 0]} material={mats.haori} castShadow>
              <boxGeometry args={[0.22, 0.5, 0.26]} />
            </mesh>
            <group position={[0, -0.52, 0.02]}>
              <mesh material={mats.skin}>
                <sphereGeometry args={[0.065, 10, 8]} />
              </mesh>
              {/* pole, held forward and up */}
              <group ref={pole} rotation={[1.25, 0, 0]}>
                <mesh position={[0, 0.55, 0]} material={mats.wood} castShadow>
                  <cylinderGeometry args={[0.018, 0.022, 1.3, 6]} />
                </mesh>
                <group ref={lantern} position={[0, 1.18, 0]}>
                  <group rotation={[-1.25 + 0.55, 0, 0]}>
                    <mesh position={[0, -0.12, 0]} material={mats.ink}>
                      <cylinderGeometry args={[0.004, 0.004, 0.22, 4]} />
                    </mesh>
                    <mesh position={[0, -0.34, 0]} scale={[1, 1.35, 1]} material={mats.paper}>
                      <sphereGeometry args={[0.13, 14, 10]} />
                    </mesh>
                    <mesh position={[0, -0.18, 0]} material={mats.ink}>
                      <cylinderGeometry args={[0.07, 0.07, 0.03, 10]} />
                    </mesh>
                    <mesh position={[0, -0.5, 0]} material={mats.ink}>
                      <cylinderGeometry args={[0.07, 0.07, 0.03, 10]} />
                    </mesh>
                  </group>
                </group>
              </group>
            </group>
          </group>

          {/* head: hair in a bun, and a white kitsune mask */}
          <group ref={head} position={[0, 0.86, 0]}>
            <mesh material={mats.skin} castShadow>
              <sphereGeometry args={[0.19, 16, 14]} />
            </mesh>
            <mesh position={[0, 0.04, -0.03]} scale={[1.05, 1, 1.05]} material={mats.hair}>
              <sphereGeometry args={[0.2, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            </mesh>
            <mesh position={[0, 0.2, -0.1]} material={mats.hair}>
              <sphereGeometry args={[0.085, 10, 8]} />
            </mesh>
            {/* mask */}
            <group position={[0, -0.01, 0.11]}>
              <mesh scale={[0.95, 1.08, 0.62]} material={mats.mask} castShadow>
                <sphereGeometry args={[0.17, 16, 12]} />
              </mesh>
              <mesh position={[0, -0.05, 0.12]} rotation={[Math.PI / 2, 0, 0]} material={mats.mask}>
                <coneGeometry args={[0.065, 0.16, 10]} />
              </mesh>
              <mesh position={[0, -0.05, 0.2]} material={mats.ink}>
                <sphereGeometry args={[0.018, 8, 6]} />
              </mesh>
              {[-1, 1].map((side) => (
                <group key={side}>
                  {/* ears */}
                  <mesh position={[side * 0.1, 0.17, -0.02]} rotation={[0, 0, side * -0.25]} material={mats.mask}>
                    <coneGeometry args={[0.05, 0.13, 4]} />
                  </mesh>
                  <mesh position={[side * 0.1, 0.165, 0.008]} rotation={[0, 0, side * -0.25]} material={mats.vermilion}>
                    <coneGeometry args={[0.028, 0.08, 4]} />
                  </mesh>
                  {/* eyes and cheek marks */}
                  <mesh position={[side * 0.065, 0.03, 0.095]} rotation={[0, 0, side * 0.35]} material={mats.ink}>
                    <boxGeometry args={[0.06, 0.012, 0.01]} />
                  </mesh>
                  <mesh position={[side * 0.09, -0.04, 0.08]} rotation={[0, side * 0.5, side * -0.2]} material={mats.vermilion}>
                    <boxGeometry args={[0.05, 0.01, 0.01]} />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
        </group>
      </group>
      <NameLabel position={[0, 2.6, 0]} name={`${GUIDE_NAME} · Guide`} size={0.32} near={10} far={24} />
    </group>
  )
}
