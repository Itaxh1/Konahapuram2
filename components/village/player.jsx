"use client"

import { useEffect, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { getMaterials } from "./materials"
import { input, KEY_ACTIONS, resetInput } from "./input"
import { LOCATIONS } from "./locations"
import { tour, guidePos, playerPos, routeAt, angleDelta, stopTour, arriveTour, DESTINATIONS, LEAD } from "./tour"

// Movement, in world units per second
const WALK = 7
const RUN = 13.5
const BACK = 4.5
const TURN = 2.4
const JUMP = 8
const GRAVITY = 25
const RADIUS = 0.6
const GUIDE_RADIUS = 4.2 // how close you need to be to talk to the guide
const START = { x: 0, z: -88, heading: 0 }

// Frame-rate independent easing: move `current` toward `target` at `rate` per second.
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt))

const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const a = (i / 8) * Math.PI * 2
  return new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
})

/**
 * The traveller: a third-person character with walk, run and jump animation,
 * a smoothly following camera, collisions and location zones.
 * While the guide leads a tour, the traveller follows her along the route by itself;
 * any movement key takes back control.
 */
export default function Player({ isDayMode, active = true, controls = true, onNear, onInteract, onArrive }) {
  const { camera, scene, gl } = useThree()
  const m = getMaterials()

  const root = useRef()
  const body = useRef()
  const torso = useRef()
  const head = useRef()
  const lHip = useRef()
  const rHip = useRef()
  const lKnee = useRef()
  const rKnee = useRef()
  const lShoulder = useRef()
  const rShoulder = useRef()
  const lElbow = useRef()
  const rElbow = useRef()

  const s = useRef({
    x: START.x,
    z: START.z,
    y: 0,
    vy: 0,
    heading: START.heading,
    targetHeading: START.heading,
    speed: 0,
    turnVel: 0,
    phase: 0,
    grounded: true,
    jumpBuffer: 0,
    land: 0,
    pitch: 0.2,
    targetPitch: 0.2,
    near: null,
    tourId: 0,
    colliders: [],
    collidersAt: -10,
    camPos: new THREE.Vector3(),
    camLook: new THREE.Vector3(),
    started: false,
    dragging: false,
    lastX: 0,
    lastY: 0,
  })
  const raycaster = useRef(new THREE.Raycaster())
  const origin = useRef(new THREE.Vector3())
  const callbacks = useRef({ onNear, onInteract, onArrive })
  callbacks.current = { onNear, onInteract, onArrive }
  const along = useRef({ x: 0, z: 0, dx: 0, dz: 1 })

  // keyboard: only while the game is active (and the guide's phone is closed), so the rest of the page keeps its keys
  useEffect(() => {
    if (!active || !controls) {
      resetInput()
      return
    }
    const typing = (e) => {
      const el = e.target
      return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
    }
    const down = (e) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return
      const action = KEY_ACTIONS[e.code]
      if (action) {
        // walking or turning yourself ends a guided tour
        if (tour.status === "leading" && action !== "run" && action !== "jump") stopTour()
        input[action] = true
        // latch the press, so a quick tap between two frames still jumps
        if (action === "jump" && !e.repeat) input.jumpPressed = true
        if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault()
      } else if ((e.code === "KeyE" || e.code === "Enter") && !e.repeat && tour.status !== "leading") {
        callbacks.current.onInteract && callbacks.current.onInteract(s.current.near)
      }
    }
    const up = (e) => {
      const action = KEY_ACTIONS[e.code]
      if (action) input[action] = false
    }
    const blur = () => resetInput()
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
      resetInput()
    }
  }, [active, controls])

  // drag on the canvas to turn and tilt the view
  useEffect(() => {
    const el = gl.domElement
    const state = s.current
    const onDown = (e) => {
      if (e.pointerType === "touch") return
      state.dragging = true
      state.lastX = e.clientX
      state.lastY = e.clientY
    }
    const onMove = (e) => {
      if (!state.dragging) return
      const dx = e.clientX - state.lastX
      const dy = e.clientY - state.lastY
      state.lastX = e.clientX
      state.lastY = e.clientY
      state.targetHeading -= dx * 0.005
      state.targetPitch = Math.max(-0.05, Math.min(0.75, state.targetPitch + dy * 0.003))
    }
    const onUp = () => {
      state.dragging = false
    }
    el.addEventListener("pointerdown", onDown)
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    return () => {
      el.removeEventListener("pointerdown", onDown)
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
  }, [gl])

  const colliders = (time) => {
    const st = s.current
    if (time - st.collidersAt > 1.5) {
      const list = []
      scene.traverse((o) => {
        if (o.isMesh && o.userData.isCollider) list.push(o)
      })
      st.colliders = list
      st.collidersAt = time
    }
    return st.colliders
  }

  const blocked = (x, z, time) => {
    const list = colliders(time)
    const ray = raycaster.current
    ray.far = RADIUS
    for (const height of [0.6, 1.4]) {
      origin.current.set(x, height, z)
      for (const dir of DIRECTIONS) {
        ray.set(origin.current, dir)
        if (ray.intersectObjects(list, false).length) return true
      }
    }
    return false
  }

  useFrame((state, delta) => {
    const st = s.current
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime

    // --- turning: keys and mouse both steer the heading, eased
    const turnInput = (input.left ? 1 : 0) - (input.right ? 1 : 0)
    st.turnVel = damp(st.turnVel, turnInput * TURN, 9, dt)
    st.targetHeading += st.turnVel * dt
    st.heading = damp(st.heading, st.targetHeading, 14, dt)
    st.pitch = damp(st.pitch, st.targetPitch, 8, dt)

    // --- guided: follow the guide along the route, a few steps behind her
    const guided = tour.status === "leading"
    if (guided) {
      if (st.tourId !== tour.id) {
        st.tourId = tour.id
        tour.playerS = 0
      }
      if (tour.skip) {
        tour.playerS = tour.total
        st.started = false // snap the camera along
      } else {
        const goal = tour.guideDone ? tour.total : Math.max(0, tour.guideS - LEAD)
        const want = Math.max(0, Math.min(RUN, (goal - tour.playerS) * 2.4))
        st.speed = damp(st.speed, want, 5, dt)
        tour.playerS = Math.min(Math.max(goal, tour.playerS), tour.playerS + st.speed * dt)
      }
      const p = routeAt(tour.playerS, along.current)
      st.x = p.x
      st.z = p.z
      if (st.speed > 0.4 || tour.skip) st.targetHeading = st.heading + angleDelta(st.heading, Math.atan2(p.dx, p.dz))
      if (tour.guideDone && tour.playerS >= tour.total - 0.02) {
        const dest = DESTINATIONS[tour.target]
        if (dest) st.targetHeading = st.heading + angleDelta(st.heading, Math.atan2(dest.face[0] - st.x, dest.face[1] - st.z))
        st.speed = 0
        const target = tour.target
        arriveTour()
        callbacks.current.onArrive && callbacks.current.onArrive(target)
      }
    }

    // --- walking and running, with acceleration
    const fwd = guided ? 0 : (input.forward ? 1 : 0) - (input.back ? 1 : 0)
    if (!guided) {
      const targetSpeed = fwd > 0 ? (input.run ? RUN : WALK) : fwd < 0 ? -BACK : 0
      st.speed = damp(st.speed, targetSpeed, fwd !== 0 ? 5 : 8, dt)
      if (Math.abs(st.speed) < 0.02 && fwd === 0) st.speed = 0
    }

    if (!guided && st.speed !== 0) {
      const dx = Math.sin(st.heading) * st.speed * dt
      const dz = Math.cos(st.heading) * st.speed * dt
      if (!blocked(st.x + dx, st.z + dz, t)) {
        st.x += dx
        st.z += dz
      } else if (!blocked(st.x + dx, st.z, t)) {
        st.x += dx
      } else if (!blocked(st.x, st.z + dz, t)) {
        st.z += dz
      } else {
        st.speed *= 0.4
      }
    }

    // --- jumping: a press is remembered briefly, so pressing just before landing still jumps
    if (input.jumpPressed) {
      st.jumpBuffer = 0.15
      input.jumpPressed = false
    } else {
      st.jumpBuffer = Math.max(0, st.jumpBuffer - dt)
    }
    if (st.jumpBuffer > 0 && st.grounded) {
      st.vy = JUMP
      st.grounded = false
      st.jumpBuffer = 0
    }
    if (!st.grounded) {
      st.vy -= GRAVITY * dt
      st.y += st.vy * dt
      if (st.y <= 0) {
        st.y = 0
        st.vy = 0
        st.grounded = true
        st.land = 1
      }
    }
    st.land = damp(st.land, 0, 9, dt)

    if (root.current) {
      root.current.position.set(st.x, st.y, st.z)
      root.current.rotation.y = st.heading
    }

    // --- animation
    const speedAbs = Math.abs(st.speed)
    const run = Math.max(0, Math.min(1, (speedAbs - WALK) / (RUN - WALK)))
    const amp = Math.min(1, speedAbs / WALK) * (0.62 + run * 0.4)
    st.phase += dt * (speedAbs * 1.15 + (speedAbs > 0.3 ? 1.5 : 0)) * Math.sign(st.speed || 1)
    const f = Math.sin(st.phase)
    const c = Math.cos(st.phase)
    const rate = 14

    let lh = -f * amp * 0.85
    let rh = f * amp * 0.85
    let lk = amp * 1.15 * Math.max(0, c)
    let rk = amp * 1.15 * Math.max(0, -c)
    let ls = f * amp * 0.8
    let rs = -f * amp * 0.8
    let le = -(0.2 + run * 0.9)
    let re = -(0.2 + run * 0.9)
    if (!isDayMode) {
      // carry the lantern a little forward, still swaying
      rs = -0.35 - f * amp * 0.2
      re = -0.9
    }
    if (!st.grounded) {
      const rising = st.vy > 0
      lh = -1.0
      rh = -0.25
      lk = 1.35
      rk = 0.5
      ls = rising ? -2.3 : -1.6
      rs = isDayMode ? (rising ? -2.3 : -1.6) : -0.6
      le = -0.4
      re = isDayMode ? -0.4 : -0.9
    }
    const ease = (ref, target, r = rate) => {
      if (ref.current) ref.current.rotation.x = damp(ref.current.rotation.x, target, r, dt)
    }
    ease(lHip, lh)
    ease(rHip, rh)
    ease(lKnee, lk)
    ease(rKnee, rk)
    ease(lShoulder, ls)
    ease(rShoulder, rs)
    ease(lElbow, le)
    ease(rElbow, re)
    if (torso.current) {
      torso.current.rotation.x = damp(torso.current.rotation.x, 0.06 * amp + run * 0.2, 8, dt)
      const breathe = speedAbs < 0.2 && st.grounded ? Math.sin(t * 2.2) * 0.012 : 0
      torso.current.scale.y = 1 + breathe
    }
    if (head.current) {
      head.current.rotation.x = damp(head.current.rotation.x, -run * 0.15, 8, dt)
      head.current.rotation.y = damp(head.current.rotation.y, speedAbs < 0.2 ? Math.sin(t * 0.5) * 0.25 : 0, 3, dt)
    }
    if (body.current) {
      const bob = st.grounded ? Math.abs(f) * 0.09 * amp : 0
      body.current.position.y = damp(body.current.position.y, bob, 20, dt)
      body.current.rotation.z = damp(body.current.rotation.z, -st.turnVel * 0.07 * Math.min(1, speedAbs / WALK), 6, dt)
      body.current.scale.set(1 + st.land * 0.07, 1 - st.land * 0.13, 1 + st.land * 0.07)
    }

    // --- smooth follow camera
    const dist = 7.4 + run * 1.2
    const height = 2.4 + Math.sin(st.pitch) * dist
    const flat = Math.cos(st.pitch) * dist
    const desiredX = st.x - Math.sin(st.heading) * flat
    const desiredY = st.y * 0.7 + height
    const desiredZ = st.z - Math.cos(st.heading) * flat
    const lookX = st.x + Math.sin(st.heading) * 3.5
    const lookY = st.y * 0.8 + 1.8
    const lookZ = st.z + Math.cos(st.heading) * 3.5
    if (!st.started) {
      st.camPos.set(desiredX, desiredY, desiredZ)
      st.camLook.set(lookX, lookY, lookZ)
      st.started = true
    } else {
      st.camPos.set(damp(st.camPos.x, desiredX, 7, dt), damp(st.camPos.y, desiredY, 6, dt), damp(st.camPos.z, desiredZ, 7, dt))
      st.camLook.set(damp(st.camLook.x, lookX, 10, dt), damp(st.camLook.y, lookY, 8, dt), damp(st.camLook.z, lookZ, 10, dt))
    }
    camera.position.copy(st.camPos)
    camera.lookAt(st.camLook)
    const fov = 58 + run * 7
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = damp(camera.fov, fov, 4, dt)
      camera.updateProjectionMatrix()
    }

    playerPos.x = st.x
    playerPos.z = st.z

    // --- location zones; the guide comes first when she's right next to you
    let near = null
    let best = Infinity
    if (!guided && Math.hypot(st.x - guidePos.x, st.z - guidePos.z) < GUIDE_RADIUS) {
      near = "guide"
      best = -1
    }
    for (const loc of LOCATIONS) {
      if (near === "guide") break
      const d = Math.hypot(st.x - loc.x, st.z - loc.z)
      if (d < loc.radius && d < best) {
        best = d
        near = loc.id
      }
    }
    if (near !== st.near) {
      st.near = near
      callbacks.current.onNear && callbacks.current.onNear(near)
    }
  })

  return (
    <group ref={root} position={[START.x, 0, START.z]}>
      <group ref={body}>
        {/* legs: hip and knee joints, straw sandals */}
        {[
          [-0.15, lHip, lKnee],
          [0.15, rHip, rKnee],
        ].map(([x, hip, knee]) => (
          <group key={x} ref={hip} position={[x, 0.92, 0]}>
            <mesh position={[0, -0.22, 0]} material={m.indigoDark} castShadow>
              <cylinderGeometry args={[0.115, 0.1, 0.44, 10]} />
            </mesh>
            <group ref={knee} position={[0, -0.44, 0]}>
              <mesh position={[0, -0.2, 0]} castShadow>
                <cylinderGeometry args={[0.095, 0.08, 0.4, 10]} />
                <meshStandardMaterial color="#efe9dc" roughness={0.9} />
              </mesh>
              <mesh position={[0, -0.43, 0.06]} material={m.straw} castShadow>
                <boxGeometry args={[0.15, 0.06, 0.32]} />
              </mesh>
            </group>
          </group>
        ))}

        {/* torso pivots at the hips */}
        <group ref={torso} position={[0, 0.92, 0]}>
          <mesh position={[0, -0.12, 0]} material={m.indigo} castShadow>
            <cylinderGeometry args={[0.3, 0.37, 0.36, 16, 1, true]} />
          </mesh>
          <mesh position={[0, 0.32, 0]} material={m.indigo} castShadow>
            <cylinderGeometry args={[0.26, 0.31, 0.64, 16]} />
          </mesh>
          <mesh position={[0, 0.08, 0]} material={m.obi} castShadow>
            <cylinderGeometry args={[0.32, 0.32, 0.15, 16]} />
          </mesh>
          <mesh position={[0, 0.1, -0.31]} material={m.obi}>
            <boxGeometry args={[0.28, 0.2, 0.1]} />
          </mesh>
          {/* crossed collar */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.06, 0.5, 0.25]} rotation={[0.25, 0, side * 0.5]}>
              <boxGeometry args={[0.06, 0.3, 0.04]} />
              <meshStandardMaterial color="#f1ebdd" roughness={0.8} />
            </mesh>
          ))}
          {/* furoshiki bundle on the back */}
          <mesh position={[0, 0.38, -0.36]} rotation={[0.1, 0, 0]} castShadow>
            <boxGeometry args={[0.42, 0.38, 0.24]} />
            <meshStandardMaterial color="#7a3b2e" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.6, -0.33]}>
            <sphereGeometry args={[0.07, 8, 6]} />
            <meshStandardMaterial color="#7a3b2e" roughness={0.9} />
          </mesh>

          {/* arms: wide sleeves, elbow joints, hands */}
          {[
            [-0.34, lShoulder, lElbow, false],
            [0.34, rShoulder, rElbow, true],
          ].map(([x, shoulder, elbow, right]) => (
            <group key={x} ref={shoulder} position={[x, 0.58, 0]}>
              <mesh position={[0, -0.17, 0]} rotation={[0, 0, x < 0 ? 0.1 : -0.1]} material={m.indigo} castShadow>
                <cylinderGeometry args={[0.11, 0.16, 0.36, 10]} />
              </mesh>
              <group ref={elbow} position={[0, -0.34, 0]}>
                <mesh position={[0, -0.13, 0]} material={m.indigo} castShadow>
                  <cylinderGeometry args={[0.15, 0.13, 0.26, 10]} />
                </mesh>
                <mesh position={[0, -0.3, 0]} material={m.skin}>
                  <sphereGeometry args={[0.065, 10, 8]} />
                </mesh>
                {right && !isDayMode && (
                  <group position={[0, -0.52, 0.02]}>
                    <mesh position={[0, 0.14, 0]}>
                      <cylinderGeometry args={[0.008, 0.008, 0.16, 4]} />
                      <meshStandardMaterial color="#111" />
                    </mesh>
                    <mesh scale={[1, 1.3, 1]}>
                      <sphereGeometry args={[0.12, 12, 10]} />
                      <meshStandardMaterial color="#f4e7c9" emissive="#ffb35c" emissiveIntensity={2.6} />
                    </mesh>
                    <pointLight intensity={10} distance={15} decay={2} color="#ffbe6b" />
                  </group>
                )}
              </group>
            </group>
          ))}

          {/* head, hair and straw kasa hat */}
          <group ref={head} position={[0, 0.66, 0]}>
            <mesh position={[0, 0.08, 0]} material={m.skin}>
              <cylinderGeometry args={[0.07, 0.08, 0.12, 8]} />
            </mesh>
            <mesh position={[0, 0.3, 0.01]} material={m.skin} castShadow>
              <sphereGeometry args={[0.2, 18, 14]} />
            </mesh>
            <mesh position={[0, 0.35, -0.02]} scale={[1.04, 0.92, 1.04]} material={m.hair}>
              <sphereGeometry args={[0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            </mesh>
            <mesh position={[0, 0.39, -0.17]} material={m.hair}>
              <sphereGeometry args={[0.07, 8, 6]} />
            </mesh>
            <mesh position={[0, 0.58, 0]} material={m.straw} castShadow>
              <coneGeometry args={[0.6, 0.3, 28]} />
            </mesh>
            <mesh position={[0, 0.43, 0]} material={m.straw}>
              <cylinderGeometry args={[0.6, 0.6, 0.015, 28]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}
