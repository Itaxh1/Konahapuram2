"use client"

// The hero as a rigged, motion-captured model. It lives inside the player's body group, so jumps,
// flips and falls still move it, and it hides the simple built-in figure once it has loaded.
// Lights in the built-in figure are left alone (hiding them would recompile every shader).

import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { Animator, HERO_URL, gripKatana, makeKatana, useRig } from "./rig"
import { actor } from "./combat"

// How fast each clip itself moves over the ground (m/s), measured from the planted foot. Playing a
// clip at speed / pace keeps the feet from sliding.
const WALK_PACE = 0.8
const RUN_PACE = 8

/** What the player is doing this frame, written by the player and read here. */
export const heroAnim = {
  ready: false,
  speed: 0, // signed, metres per second
  walk: 2,
  run: 13.5,
  grounded: true,
  air: 0, // 0 to 1 through a jump
  castKind: null,
  castAt: -10,
  hurtAt: -10,
  downed: false,
  night: false,
}

const ARTS = new Set(["sword", "shuriken", "orb", "palm"])
const tmp = new THREE.Vector3()

export function HeroModel() {
  const group = useRef()
  const { model, clips, scale, lift, hand, handUnit } = useRig(HERO_URL, 1.86)
  const animator = useMemo(() => new Animator(model, clips), [model, clips])
  const katana = useMemo(() => makeKatana(), [])
  const spine = useMemo(() => {
    let found = null
    model.traverse((o) => {
      if (!found && o.isBone && /spine/i.test(o.name)) found = o
    })
    return found
  }, [model])
  const last = useRef({ castAt: -10 })
  // at night the hero carries a paper lantern in the left hand
  const leftHand = useMemo(() => {
    let found = null
    model.traverse((o) => {
      if (!found && o.isBone && /left.?hand$|hand.?l$/i.test(o.name)) found = o
    })
    return found
  }, [model])
  const lantern = useRef()
  const lanternLight = useRef(null)

  // swap the built-in figure for this one: hide its meshes (not its lights), and show them again if we go
  useLayoutEffect(() => {
    const parent = group.current?.parent
    if (!parent) return
    const hidden = []
    for (const child of parent.children) {
      if (child === group.current) continue
      child.traverse((o) => {
        if (o.isMesh && o.visible) {
          o.visible = false
          hidden.push(o)
        }
      })
    }
    heroAnim.ready = true
    return () => {
      heroAnim.ready = false
      for (const o of hidden) o.visible = true
    }
  }, [])

  useEffect(() => {
    if (!hand) return
    katana.visible = false
    return gripKatana(katana, hand, handUnit)
  }, [hand, katana, handUnit])

  useEffect(() => () => animator.dispose(), [animator])
  // the arts gather in this hand (the lightning, the shuriken's release)
  useEffect(() => {
    actor.hand = hand
    return () => {
      if (actor.hand === hand) actor.hand = null
    }
  }, [hand])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    const a = heroAnim
    const now = performance.now() / 1000
    const sinceCast = now - a.castAt
    const speedAbs = Math.abs(a.speed)
    const slashClip = animator.actions.slash?.getClip()
    const slashDur = 0.78

    if (ARTS.has(a.castKind) && sinceCast < slashDur && animator.has("slash")) {
      const fresh = a.castAt !== last.current.castAt
      last.current.castAt = a.castAt
      animator.play("slash", { once: true, fade: 0.08, restart: fresh, speed: slashClip.duration / slashDur })
    } else if (!a.grounded && animator.has("run")) {
      // in the air: a stride held mid-leap
      animator.play("run", { fade: 0.12, speed: 0.35 })
    } else if (speedAbs > a.walk * 1.6 && animator.has("run")) {
      animator.play("run", { fade: 0.22, speed: THREE.MathUtils.clamp(speedAbs / RUN_PACE, 0.8, 1.7) })
    } else if (speedAbs > 0.35 && animator.has("walk")) {
      animator.play("walk", { fade: 0.22, speed: THREE.MathUtils.clamp((speedAbs / WALK_PACE) * Math.sign(a.speed || 1), -2.2, 2.2) })
    } else {
      animator.play(animator.has("idle") ? "idle" : "walk", { fade: 0.3, speed: animator.has("idle") ? 1 : 0 })
    }
    animator.update(dt)

    // flinch when hit: the upper body snaps back, layered on whatever clip is playing
    const sinceHurt = now - a.hurtAt
    if (spine && sinceHurt < 0.35) spine.rotation.x -= 0.45 * Math.sin((sinceHurt / 0.35) * Math.PI)
    katana.visible = a.castKind === "sword" && sinceCast < slashDur + 0.05

    // the lantern hangs from the left hand. The built-in figure's lantern light is moved here
    // rather than replaced, so the number of lights (and every shader) stays the same.
    const night = a.night && leftHand && lantern.current
    if (lantern.current) lantern.current.visible = !!night
    if (night) {
      leftHand.updateWorldMatrix(true, false)
      leftHand.getWorldPosition(tmp)
      group.current.worldToLocal(tmp)
      lantern.current.position.copy(tmp)
      lantern.current.updateWorldMatrix(false, false)
      let light = lanternLight.current
      if (!light || !light.parent) {
        light = null
        group.current.parent.traverse((o) => {
          if (!light && o.isPointLight) light = o
        })
        lanternLight.current = light
      }
      if (light) {
        lantern.current.localToWorld(tmp.set(0, -0.26, 0))
        light.parent.updateWorldMatrix(true, false)
        light.position.copy(light.parent.worldToLocal(tmp))
      }
    }
  })

  return (
    <group ref={group}>
      <primitive object={model} scale={scale} position={[0, lift, 0]} />
      <group ref={lantern} visible={false}>
        <mesh position={[0, -0.07, 0]}>
          <cylinderGeometry args={[0.006, 0.006, 0.14, 4]} />
          <meshStandardMaterial color="#1a140e" />
        </mesh>
        <mesh position={[0, -0.15, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 0.03, 10]} />
          <meshStandardMaterial color="#1a140e" roughness={0.8} />
        </mesh>
        <mesh position={[0, -0.26, 0]} scale={[1, 1.3, 1]}>
          <sphereGeometry args={[0.1, 14, 10]} />
          <meshStandardMaterial color="#f4e7c9" emissive="#ffb35c" emissiveIntensity={2.6} />
        </mesh>
        <mesh position={[0, -0.38, 0]}>
          <cylinderGeometry args={[0.06, 0.05, 0.03, 10]} />
          <meshStandardMaterial color="#1a140e" roughness={0.8} />
        </mesh>
      </group>
    </group>
  )
}
