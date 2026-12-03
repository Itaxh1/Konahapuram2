"use client"

import { useEffect, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { getMaterials } from "./materials"
import { input, KEY_ACTIONS, resetInput } from "./input"
import { LOCATIONS } from "./locations"
import { tour, guidePos, playerPos, routeAt, angleDelta, stopTour, arriveTour, DESTINATIONS, LEAD } from "./tour"
import { place, currentRoom, emote, achieve } from "./interior-state"
import { SECRETS } from "./secrets"
import { sfx } from "./sfx"
import { actor, camShake, knows, pose, SCROLLS, vitals } from "./combat"
import { HeroModel, heroAnim } from "./hero-model"
import { ModelBoundary } from "./rig"

// Movement, in world units per second. Walking keeps to a pace the walk clip can match (it's a
// stroll); Shift, or the joystick pushed all the way, runs.
const WALK = 2
const RUN = 13.5
const BACK = 1.6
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
  const sleeveL = useRef()
  const sleeveR = useRef()
  const scarf = useRef()
  const swords = useRef()
  const handBlade = useRef()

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
    freshColliders: 0,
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
      } else if (e.code === "KeyG" && !e.repeat) {
        emote.bowAt = performance.now() / 1000
        // bowing to someone counts: they bow back
        const who = s.current.near
        if (who && who !== "door" && !who.startsWith("secret:") && !currentRoom()) achieve("bow")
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
    if (time - st.collidersAt > 1.5 || st.freshColliders > 0) {
      st.freshColliders = Math.max(0, st.freshColliders - 1)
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

    // --- going into or out of a building: jump there, and snap the camera along
    if (place.teleport) {
      const to = place.teleport
      place.teleport = null
      st.x = to.x
      st.z = to.z
      st.y = 0
      st.vy = 0
      st.grounded = true
      st.speed = 0
      st.heading = st.targetHeading = to.heading ?? st.heading
      st.targetPitch = st.pitch = place.inside ? 0.36 : 0.2
      st.started = false
      st.freshColliders = 12 // the room's walls arrive over the next frames
    }
    const room = currentRoom()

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
    const nowS = performance.now() / 1000
    const downed = nowS < vitals.downUntil
    const fwd = guided || downed ? 0 : (input.forward ? 1 : 0) - (input.back ? 1 : 0)
    if (!guided) {
      const targetSpeed = fwd > 0 ? (input.run ? RUN : WALK) : fwd < 0 ? -BACK : 0
      st.speed = damp(st.speed, targetSpeed, fwd !== 0 ? 5 : 8, dt)
      if (Math.abs(st.speed) < 0.02 && fwd === 0) st.speed = 0
      // the thunder palm's dash
      if (pose.kind === "palm" && nowS > pose.at + 0.22 && nowS < pose.dashUntil) st.speed = RUN * 2.3
    }

    // knocked back by a bandit's blade
    const sinceHurt = nowS - pose.hurtAt
    if (sinceHurt < 0.3 && pose.hurtDir) {
      const push = (0.3 - sinceHurt) * 22 * dt
      const nx = st.x + pose.hurtDir.x * push
      const nz = st.z + pose.hurtDir.z * push
      if (!blocked(nx, nz, t)) {
        st.x = nx
        st.z = nz
      }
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
    // (pressed again high in the air: a second jump, with a front flip)
    if (input.jumpPressed) {
      input.jumpPressed = false
      if (!st.grounded && !st.airJumps && st.y > 0.45 && knows("step")) {
        st.airJumps = 1
        st.vy = JUMP * 0.92
        st.jumpKind = "flip"
        st.airT = 0
        st.airDur = st.vy / GRAVITY + Math.sqrt((2 * (st.y + (st.vy * st.vy) / (2 * GRAVITY))) / GRAVITY)
        sfx.flip()
      } else st.jumpBuffer = 0.15
    } else {
      st.jumpBuffer = Math.max(0, st.jumpBuffer - dt)
    }
    if (st.jumpBuffer > 0 && st.grounded) {
      st.vy = JUMP
      st.grounded = false
      st.jumpBuffer = 0
      st.airJumps = 0
      st.airT = 0
      st.airDur = (2 * JUMP) / GRAVITY
      // a different jump each time: a tuck, a split leap (best at a run) or a spin
      const kinds = Math.abs(st.speed) > WALK * 1.2 ? ["leap", "tuck", "leap", "spin"] : ["tuck", "spin", "leap"]
      st.jumpKind = kinds[(emote.jumps ?? 0) % kinds.length]
      // an achievement for the restless
      emote.jumps = (emote.jumps ?? 0) + 1
      if (emote.jumps === 20) achieve("jumper")
    }
    if (!st.grounded) {
      st.airT = (st.airT ?? 0) + dt
      st.vy -= GRAVITY * dt
      st.y += st.vy * dt
      if (st.y <= 0) {
        st.y = 0
        if (st.vy < -4) sfx.land(!!currentRoom())
        st.vy = 0
        st.grounded = true
        st.land = st.jumpKind === "flip" ? 1.5 : 1
        st.jumpKind = null
      }
    }
    st.land = damp(st.land, 0, 9, dt)

    if (root.current) {
      root.current.position.set(st.x, st.y, st.z)
      root.current.rotation.y = st.heading
    }
    actor.x = st.x
    actor.y = st.y
    actor.z = st.z
    actor.heading = st.heading

    // --- animation
    const speedAbs = Math.abs(st.speed)
    const run = Math.max(0, Math.min(1, (speedAbs - WALK) / (RUN - WALK)))
    const amp = Math.min(1, speedAbs / WALK) * (0.62 + run * 0.4)
    // steps per second matching the clip that's playing (see WALK_PACE in hero-model.jsx): the walk
    // takes short quick steps, the run long ones
    const cadence = speedAbs > WALK * 1.6 ? speedAbs * 0.5 : speedAbs * 1.6
    st.phase += dt * Math.PI * cadence * Math.sign(st.speed || 1)
    const f = Math.sin(st.phase)
    const c = Math.cos(st.phase)
    const rate = 14
    // a footstep each time a foot comes down
    const stepNo = Math.floor(st.phase / Math.PI)
    if (stepNo !== st.stepNo) {
      st.stepNo = stepNo
      if (st.grounded && speedAbs > 0.8) sfx.step(!!room, run)
    }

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
    // how far through the jump, 0 at take-off and 1 on landing
    const airP = st.grounded ? 0 : Math.min(1, (st.airT ?? 0) / (st.airDur || 0.64))
    // the rigged model (when loaded) reads this to pick its clip
    heroAnim.speed = st.speed
    heroAnim.walk = WALK
    heroAnim.run = RUN
    heroAnim.grounded = st.grounded
    heroAnim.air = airP
    heroAnim.castKind = pose.kind
    heroAnim.castAt = pose.at
    heroAnim.hurtAt = pose.hurtAt
    heroAnim.downed = downed
    heroAnim.night = !isDayMode
    if (!st.grounded) {
      const rising = st.vy > 0
      const kind = st.jumpKind ?? "tuck"
      if (kind === "leap") {
        // a split leap: arms up, one leg reaching forward, the other back
        lh = -1.15
        rh = 0.75
        lk = 0.15
        rk = 0.35
        ls = -2.9
        rs = isDayMode ? -2.9 : -0.6
        le = -0.15
        re = isDayMode ? -0.15 : -0.9
      } else if (kind === "spin") {
        // arms out wide while turning
        lh = -0.5
        rh = -0.3
        lk = 0.9
        rk = 0.7
        ls = -1.55
        rs = isDayMode ? -1.55 : -0.6
        le = -0.1
        re = isDayMode ? -0.1 : -0.9
      } else if (kind === "flip") {
        // a tight tuck, hugging the knees
        lh = -1.9
        rh = -1.9
        lk = 2.1
        rk = 2.1
        ls = -1.0
        rs = isDayMode ? -1.0 : -0.6
        le = -1.7
        re = isDayMode ? -1.7 : -0.9
      } else {
        lh = -1.0
        rh = -0.25
        lk = 1.35
        rk = 0.5
        ls = rising ? -2.3 : -1.6
        rs = isDayMode ? (rising ? -2.3 : -1.6) : -0.6
        le = -0.4
        re = isDayMode ? -0.4 : -0.9
      }
    }
    // the arts: throw, gather and push, or thrust a crackling palm
    const sinceCast = performance.now() / 1000 - pose.at
    if (pose.kind === "shuriken" && sinceCast < 0.4) {
      rs = sinceCast < 0.1 ? -2.8 : -1.35
      re = sinceCast < 0.1 ? -1.2 : -0.05
    } else if (pose.kind === "orb" && sinceCast < 0.85) {
      const push = sinceCast > 0.5
      ls = rs = push ? -1.55 : -1.15
      le = re = push ? -0.05 : -1.0
    } else if (pose.kind === "sword" && sinceCast < 0.4) {
      // a two-handed cut: up over the shoulder, then down and across
      rs = sinceCast < 0.1 ? -2.8 : -0.35
      re = sinceCast < 0.1 ? -0.5 : -0.05
      ls = sinceCast < 0.1 ? -2.4 : -0.5
      le = sinceCast < 0.1 ? -0.9 : -0.3
    } else if (pose.kind === "palm" && sinceCast < 0.75) {
      rs = sinceCast < 0.22 ? -0.4 : -1.55
      re = sinceCast < 0.22 ? -1.7 : 0
      ls = sinceCast < 0.22 ? -0.2 : 0.5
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
    // a bow: bend from the hips and come back up
    const sinceBow = performance.now() / 1000 - emote.bowAt
    const bow = sinceBow < 1.4 && speedAbs < 0.6 && st.grounded ? Math.sin((Math.PI * sinceBow) / 1.4) * 0.85 : 0
    if (handBlade.current) handBlade.current.visible = pose.kind === "sword" && sinceCast < 0.45
    // sleeves hang straight down whatever the arm does, lagging a little behind its swing
    const hang = (sleeve, shoulder) => {
      if (!sleeve.current || !shoulder.current) return
      const want = -shoulder.current.rotation.x * 0.8 + Math.min(0.5, speedAbs * 0.06) + (st.grounded ? 0 : -0.5 * Math.sign(st.vy))
      sleeve.current.rotation.x = damp(sleeve.current.rotation.x, want, 7, dt)
    }
    hang(sleeveL, lShoulder)
    hang(sleeveR, rShoulder)
    if (scarf.current) {
      // the scarf streams out behind as you pick up speed, and flutters
      const stream = Math.min(1.25, speedAbs * 0.17) + (st.grounded ? 0 : 0.5)
      scarf.current.rotation.x = damp(scarf.current.rotation.x, -stream - Math.sin(t * 9) * 0.06 * Math.min(1, speedAbs), 6, dt)
      scarf.current.rotation.z = Math.sin(t * 2.3) * 0.08
    }
    if (swords.current) swords.current.rotation.x = Math.sin(st.phase * 2) * 0.05 * amp
    if (torso.current) {
      // the shoulders turn against the hips as you walk
      torso.current.rotation.y = damp(torso.current.rotation.y, -Math.sin(st.phase) * 0.12 * amp, 10, dt)
      const flinch = sinceHurt < 0.35 ? -0.4 * Math.sin((sinceHurt / 0.35) * Math.PI) : 0
      torso.current.rotation.x = damp(torso.current.rotation.x, Math.max(0.06 * amp + run * 0.2, bow) + flinch, 12, dt)
      const breathe = speedAbs < 0.2 && st.grounded ? Math.sin(t * 2.2) * 0.012 : 0
      torso.current.scale.y = 1 + breathe
    }
    if (head.current) {
      head.current.rotation.x = damp(head.current.rotation.x, -run * 0.15, 8, dt)
      head.current.rotation.y = damp(head.current.rotation.y, speedAbs < 0.2 ? Math.sin(t * 0.5) * 0.25 : 0, 3, dt)
    }
    if (body.current) {
      // the rigged model's clips carry their own bob and sway
      const own = heroAnim.ready ? 0 : 1
      const bob = st.grounded ? Math.abs(f) * 0.09 * amp * own : 0
      // spins and flips turn the whole body once through the air (eased in and out)
      const turn = airP < 1 ? (1 - Math.cos(Math.PI * airP)) * Math.PI : 0
      const flip = !st.grounded && st.jumpKind === "flip" ? turn : 0
      const spin = !st.grounded && st.jumpKind === "spin" ? turn : 0
      const pivot = 0.95 // flip about the hips, not the feet
      // down: fall back onto the ground until you're rested
      body.current.rotation.x = downed ? damp(body.current.rotation.x, -1.35, 6, dt) : flip
      // hips swing with the stride; at rest, a slow shift of weight from foot to foot
      body.current.rotation.y = spin || Math.sin(st.phase) * 0.07 * amp * own
      body.current.position.x = speedAbs < 0.2 && st.grounded ? Math.sin(t * 0.7) * 0.025 : damp(body.current.position.x, 0, 6, dt)
      body.current.position.z = -pivot * Math.sin(flip)
      body.current.position.y = flip ? pivot - pivot * Math.cos(flip) : damp(body.current.position.y, bob, 20, dt)
      body.current.rotation.z = damp(body.current.rotation.z, -st.turnVel * 0.07 * Math.min(1, speedAbs / WALK), 6, dt)
      body.current.scale.set(1 + st.land * 0.07, 1 - st.land * 0.13, 1 + st.land * 0.07)
    }

    // --- smooth follow camera
    // outdoors: low and close over the right shoulder, so the world fills the frame
    const dist = room ? 5.4 : 4.7 + run * 1.0
    const height = (room ? 2.4 : 1.75) + Math.sin(st.pitch) * dist
    const flat = Math.cos(st.pitch) * dist
    const shoulder = room ? 0 : 0.55
    const rightX = -Math.cos(st.heading) * shoulder
    const rightZ = Math.sin(st.heading) * shoulder
    const desiredX = st.x - Math.sin(st.heading) * flat + rightX
    const desiredY = st.y * 0.7 + height
    const desiredZ = st.z - Math.cos(st.heading) * flat + rightZ
    const lookX = st.x + Math.sin(st.heading) * 3.5 + rightX * 0.6
    const lookY = st.y * 0.8 + (room ? 1.8 : 1.55)
    const lookZ = st.z + Math.cos(st.heading) * 3.5 + rightZ * 0.6
    if (!st.started) {
      st.camPos.set(desiredX, desiredY, desiredZ)
      st.camLook.set(lookX, lookY, lookZ)
      st.started = true
    } else {
      st.camPos.set(damp(st.camPos.x, desiredX, 7, dt), damp(st.camPos.y, desiredY, 6, dt), damp(st.camPos.z, desiredZ, 7, dt))
      st.camLook.set(damp(st.camLook.x, lookX, 10, dt), damp(st.camLook.y, lookY, 8, dt), damp(st.camLook.z, lookZ, 10, dt))
    }
    if (room) {
      // stay inside the walls and under the ceiling
      const pad = 0.35
      st.camPos.x = Math.max(room.x - room.w / 2 + pad, Math.min(room.x + room.w / 2 - pad, st.camPos.x))
      st.camPos.z = Math.max(room.z - room.d / 2 + pad, Math.min(room.z + room.d / 2 - pad, st.camPos.z))
      st.camPos.y = Math.max(0.6, Math.min(room.h - 0.45, st.camPos.y))
    }
    camera.position.copy(st.camPos)
    camera.lookAt(st.camLook)
    // a jolt from a big hit: the camera shifts (it doesn't turn), fading fast
    if (camShake.v > 0.002) {
      const t = performance.now() / 1000
      camera.position.x += Math.sin(t * 71) * camShake.v
      camera.position.y += Math.sin(t * 89 + 1.3) * camShake.v * 0.7
      camera.position.z += Math.sin(t * 53 + 2.1) * camShake.v
      camShake.v *= Math.exp(-dt * 7)
    }
    const fov = (room ? 58 : 55) + run * 7
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = damp(camera.fov, fov, 4, dt)
      camera.updateProjectionMatrix()
    }

    // inside, the world outside still thinks you're at the door (the guide and villagers look there)
    if (!room) {
      playerPos.x = st.x
      playerPos.z = st.z
    }

    // --- what you're next to: a secret first, then the guide (or the way out), then the building
    let near = null
    let best = Infinity
    for (const sec of SECRETS) {
      if (sec.achievement || (sec.room ?? null) !== (place.inside ?? null)) continue
      const d = Math.hypot(st.x - sec.x, st.z - sec.z)
      if (d < sec.r && d < best) {
        best = d
        near = `secret:${sec.id}`
      }
    }
    if (room && !near) {
      for (const sc of SCROLLS) {
        if (sc.room === place.inside && Math.hypot(st.x - sc.x, st.z - sc.z) < 1.9) near = `scroll:${sc.id}`
      }
    }
    if (room) {
      if (!near && Math.hypot(st.x - room.door.x, st.z - room.door.z) < 2) near = "door"
      else if (!near && Math.hypot(st.x - room.focus.x, st.z - room.focus.z) < 3) near = room.id
    } else if (!near) {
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
    }
    if (near !== st.near) {
      st.near = near
      callbacks.current.onNear && callbacks.current.onNear(near)
    }
  })

  return (
    <group ref={root} position={[START.x, 0, START.z]}>
      <group ref={body}>
        {/* the rigged model (the loading screen waits for it); if it fails to load, the built-in figure below stays */}
        <ModelBoundary>
          <HeroModel />
        </ModelBoundary>
        {/* legs: hip and knee joints, straw sandals */}
        {[
          [-0.15, lHip, lKnee],
          [0.15, rHip, rKnee],
        ].map(([x, hip, knee]) => (
          <group key={x} ref={hip} position={[x, 0.92, 0]}>
            {/* wide hakama trousers, pleated */}
            <mesh position={[0, -0.22, 0]} material={m.indigoDark} castShadow>
              <cylinderGeometry args={[0.15, 0.18, 0.46, 12]} />
            </mesh>
            {[-0.06, 0.06].map((px) => (
              <mesh key={px} position={[px, -0.22, 0.165]} rotation={[0.07, 0, 0]}>
                <boxGeometry args={[0.012, 0.44, 0.01]} />
                <meshStandardMaterial color="#141a2e" roughness={1} />
              </mesh>
            ))}
            <group ref={knee} position={[0, -0.44, 0]}>
              <mesh position={[0, -0.17, 0]} material={m.indigoDark} castShadow>
                <cylinderGeometry args={[0.18, 0.21, 0.34, 12]} />
              </mesh>
              {/* white shin guards showing under the hem */}
              <mesh position={[0, -0.36, 0.01]} castShadow>
                <cylinderGeometry args={[0.075, 0.07, 0.1, 10]} />
                <meshStandardMaterial color="#efe9dc" roughness={0.9} />
              </mesh>
              <mesh position={[0, -0.43, 0.06]} material={m.straw} castShadow>
                <boxGeometry args={[0.15, 0.06, 0.32]} />
              </mesh>
              {/* split-toe tabi sock and the sandal's red thong */}
              <mesh position={[0, -0.375, 0.08]} scale={[1, 0.55, 1.5]}>
                <sphereGeometry args={[0.075, 10, 8]} />
                <meshStandardMaterial color="#f4f0e6" roughness={0.9} />
              </mesh>
              {[-1, 1].map((sd) => (
                <mesh key={sd} position={[sd * 0.045, -0.37, 0.13]} rotation={[0, sd * 0.6, 0]}>
                  <boxGeometry args={[0.018, 0.022, 0.12]} />
                  <meshStandardMaterial color="#b3261e" roughness={0.7} />
                </mesh>
              ))}
            </group>
          </group>
        ))}

        {/* torso pivots at the hips */}
        <group ref={torso} position={[0, 0.92, 0]}>
          <mesh position={[0, -0.12, 0]} material={m.indigo} castShadow>
            <cylinderGeometry args={[0.3, 0.37, 0.36, 16, 1, true]} />
          </mesh>
          <mesh position={[0, 0.32, 0]} material={m.indigo} castShadow>
            <cylinderGeometry args={[0.34, 0.29, 0.64, 18]} />
          </mesh>
          {/* shoulders rounded off */}
          <mesh position={[0, 0.63, 0]} scale={[1, 0.32, 0.82]} material={m.indigo} castShadow>
            <sphereGeometry args={[0.34, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          {/* katana and short sword at the left hip, handles forward */}
          <group ref={swords} position={[-0.33, 0.06, 0.02]}>
            {[
              [0, 1.0, 1.22, 0],
              [0.04, 0.62, 1.32, 0.09],
            ].map(([dx, len, rx, dy], i) => (
              <group key={i} position={[dx, dy, 0]} rotation={[rx, 0, 0.12]}>
                <mesh position={[0, -len * 0.38, 0]} castShadow>
                  <cylinderGeometry args={[0.022, 0.026, len * 0.76, 8]} />
                  <meshStandardMaterial color="#121014" roughness={0.25} metalness={0.2} />
                </mesh>
                <mesh position={[0, 0.005, 0]}>
                  <cylinderGeometry args={[0.055, 0.055, 0.012, 14]} />
                  <meshStandardMaterial color="#8a6a2a" metalness={0.8} roughness={0.35} />
                </mesh>
                <mesh position={[0, len * 0.14, 0]} castShadow>
                  <cylinderGeometry args={[0.02, 0.022, len * 0.26, 8]} />
                  <meshStandardMaterial color="#efe9dc" roughness={0.8} />
                </mesh>
                {/* the diamond wrap on the handle */}
                {[0.05, 0.1, 0.15, 0.2].map((y) => (
                  <mesh key={y} position={[0, y * len * 1.2, 0]}>
                    <torusGeometry args={[0.022, 0.005, 4, 10]} />
                    <meshStandardMaterial color="#1b1b22" />
                  </mesh>
                ))}
              </group>
            ))}
            {/* a red cord tassel */}
            <mesh position={[0.02, -0.08, 0.12]} rotation={[0.3, 0, 0]}>
              <cylinderGeometry args={[0.008, 0.02, 0.16, 6]} />
              <meshStandardMaterial color="#b3261e" roughness={0.8} />
            </mesh>
          </group>
          {/* a red scarf, its tails streaming behind */}
          <mesh position={[0, 0.64, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.16, 0.035, 6, 18]} />
            <meshStandardMaterial color="#9e1f17" roughness={0.85} />
          </mesh>
          <group ref={scarf} position={[0.05, 0.64, -0.17]}>
            {[0, 1].map((k) => (
              <mesh key={k} position={[k * 0.06 - 0.03, -0.22, -0.02 * k]} rotation={[0, 0, (k - 0.5) * 0.12]}>
                <boxGeometry args={[0.07, 0.44, 0.012]} />
                <meshStandardMaterial color={k ? "#8c1a13" : "#a8231a"} roughness={0.85} side={THREE.DoubleSide} />
              </mesh>
            ))}
          </group>
          <mesh position={[0, 0.08, 0]} material={m.obi} castShadow>
            <cylinderGeometry args={[0.32, 0.32, 0.15, 16]} />
          </mesh>
          <mesh position={[0, 0.1, -0.31]} material={m.obi}>
            <boxGeometry args={[0.28, 0.2, 0.1]} />
          </mesh>
          {/* the cord tied round the sash, and a pale band at the hem */}
          <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.325, 0.014, 5, 24]} />
            <meshStandardMaterial color="#d8a640" roughness={0.6} />
          </mesh>
          <mesh position={[0, -0.29, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.37, 0.018, 5, 24]} />
            <meshStandardMaterial color="#26304f" roughness={0.9} />
          </mesh>
          {/* a water gourd hanging from the sash */}
          <group position={[0.31, -0.02, 0.12]} rotation={[0, 0, 0.15]}>
            <mesh position={[0, 0.08, 0]}>
              <cylinderGeometry args={[0.006, 0.006, 0.12, 4]} />
              <meshStandardMaterial color="#b3261e" />
            </mesh>
            <mesh position={[0, -0.02, 0]}>
              <sphereGeometry args={[0.045, 10, 8]} />
              <meshStandardMaterial color="#c4873a" roughness={0.45} />
            </mesh>
            <mesh position={[0, -0.12, 0]}>
              <sphereGeometry args={[0.068, 12, 10]} />
              <meshStandardMaterial color="#c4873a" roughness={0.45} />
            </mesh>
          </group>
          {/* crossed collar */}
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.06, 0.5, 0.25]} rotation={[0.25, 0, side * 0.5]}>
              <boxGeometry args={[0.06, 0.3, 0.04]} />
              <meshStandardMaterial color="#f1ebdd" roughness={0.8} />
            </mesh>
          ))}
          {/* furoshiki bundle on the back */}
          <mesh position={[0, 0.38, -0.36]} rotation={[0.1, 0, 0]} material={m.pack} castShadow>
            <boxGeometry args={[0.42, 0.38, 0.24]} />
          </mesh>
          <mesh position={[0, 0.6, -0.33]} material={m.pack}>
            <sphereGeometry args={[0.07, 8, 6]} />
          </mesh>

          {/* arms: wide sleeves, elbow joints, hands */}
          {[
            [-0.34, lShoulder, lElbow, false],
            [0.34, rShoulder, rElbow, true],
          ].map(([x, shoulder, elbow, right]) => (
            <group key={x} ref={shoulder} position={[x, 0.58, 0]}>
              <mesh position={[0, -0.17, 0]} rotation={[0, 0, x < 0 ? 0.1 : -0.1]} material={m.indigo} castShadow>
                <cylinderGeometry args={[0.13, 0.18, 0.36, 12]} />
              </mesh>
              {/* the kimono's long sleeve, hanging from the arm and swinging behind it */}
              <group ref={right ? sleeveR : sleeveL} position={[x < 0 ? -0.02 : 0.02, -0.2, 0]}>
                <mesh position={[0, -0.2, -0.04]} material={m.indigo} castShadow>
                  <boxGeometry args={[0.07, 0.42, 0.34]} />
                </mesh>
                <mesh position={[0, -0.41, -0.04]}>
                  <boxGeometry args={[0.072, 0.02, 0.342]} />
                  <meshStandardMaterial color="#26304f" roughness={0.9} />
                </mesh>
              </group>
              <group ref={elbow} position={[0, -0.34, 0]}>
                <mesh position={[0, -0.13, 0]} material={m.indigo} castShadow>
                  <cylinderGeometry args={[0.15, 0.13, 0.26, 10]} />
                </mesh>
                <mesh position={[0, -0.3, 0]} material={m.skin}>
                  <sphereGeometry args={[0.065, 10, 8]} />
                </mesh>
                {right && (
                  // the katana, drawn only for the length of a cut
                  <group ref={handBlade} position={[0, -0.3, 0.02]} rotation={[-1.1, 0, 0]} visible={false}>
                    <mesh position={[0, -0.05, 0]}>
                      <cylinderGeometry args={[0.022, 0.022, 0.2, 6]} />
                      <meshStandardMaterial color="#1b1512" roughness={0.8} />
                    </mesh>
                    <mesh position={[0, -0.16, 0]}>
                      <cylinderGeometry args={[0.055, 0.055, 0.015, 10]} />
                      <meshStandardMaterial color="#8a6a2a" metalness={0.8} roughness={0.35} />
                    </mesh>
                    <mesh position={[0, -0.56, 0.008]} rotation={[0.04, 0, 0]}>
                      <boxGeometry args={[0.012, 0.78, 0.045]} />
                      <meshStandardMaterial color="#dfe6ee" metalness={1} roughness={0.18} emissive="#9fb8d8" emissiveIntensity={0.25} />
                    </mesh>
                  </group>
                )}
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
            {/* the face: eyes with a catchlight, brows, nose, mouth, ears */}
            {[-1, 1].map((sd) => (
              <group key={sd}>
                <mesh position={[sd * 0.068, 0.305, 0.183]} scale={[1, 1.25, 0.6]}>
                  <sphereGeometry args={[0.022, 10, 8]} />
                  <meshStandardMaterial color="#1a1210" roughness={0.3} />
                </mesh>
                <mesh position={[sd * 0.068 + 0.007, 0.313, 0.196]}>
                  <sphereGeometry args={[0.006, 6, 4]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh position={[sd * 0.07, 0.36, 0.182]} rotation={[0, 0, sd * -0.18]}>
                  <boxGeometry args={[0.055, 0.012, 0.012]} />
                  <meshStandardMaterial color="#1b1411" />
                </mesh>
                <mesh position={[sd * 0.197, 0.3, 0.0]} scale={[0.5, 1, 0.8]} material={m.skin}>
                  <sphereGeometry args={[0.045, 8, 6]} />
                </mesh>
                <mesh position={[sd * 0.1, 0.255, 0.16]}>
                  <sphereGeometry args={[0.025, 8, 6]} />
                  <meshStandardMaterial color="#e98f7a" transparent opacity={0.45} roughness={1} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 0.27, 0.2]} material={m.skin}>
              <sphereGeometry args={[0.018, 8, 6]} />
            </mesh>
            <mesh position={[0, 0.215, 0.188]} rotation={[0, 0, 0]}>
              <boxGeometry args={[0.05, 0.01, 0.01]} />
              <meshStandardMaterial color="#7a3a30" />
            </mesh>
            {/* the hat's chin cords */}
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 0.15, 0.27, 0.06]} rotation={[0.25, 0, sd * -0.32]}>
                <cylinderGeometry args={[0.006, 0.006, 0.34, 4]} />
                <meshStandardMaterial color="#f0e6d0" />
              </mesh>
            ))}
            <mesh position={[0, 0.58, 0]} material={m.straw} castShadow>
              <coneGeometry args={[0.6, 0.3, 28]} />
            </mesh>
            <mesh position={[0, 0.43, 0]} material={m.straw}>
              <cylinderGeometry args={[0.6, 0.6, 0.015, 28]} />
            </mesh>
            {/* bound rim and woven rings */}
            <mesh position={[0, 0.435, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.6, 0.012, 5, 40]} />
              <meshStandardMaterial color="#6b4a22" roughness={0.9} />
            </mesh>
            {[0.2, 0.4, 0.6].map((k) => (
              <mesh key={k} position={[0, 0.43 + 0.3 * k, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.6 * (1 - k) + 0.006, 0.006, 4, 32]} />
                <meshStandardMaterial color="#8a6a32" roughness={1} />
              </mesh>
            ))}
            <mesh position={[0, 0.74, 0]}>
              <sphereGeometry args={[0.035, 8, 6]} />
              <meshStandardMaterial color="#6b4a22" roughness={0.9} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  )
}
