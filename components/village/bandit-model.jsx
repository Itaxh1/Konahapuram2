"use client"

// A bandit as a rigged, animated model, driven by the bandit's own fight logic (its mode and
// speed). It sits inside the bandit's body group, so the fall when beaten still moves it, and it
// hides the simple built-in figure once loaded.

import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { Animator, BANDIT_URL, gripKatana, makeKatana, useRig } from "./rig"

export function BanditModel({ state, windup = 0.75 }) {
  const group = useRef()
  const { model, clips, scale, lift, hand, handUnit } = useRig(BANDIT_URL, 1.74)
  const animator = useMemo(() => new Animator(model, clips), [model, clips])
  // each bandit gets its own copies of the materials, so a hit flashes only the one struck
  const skins = useMemo(() => {
    const list = []
    model.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material = o.material.clone()
        list.push(o.material)
      }
    })
    return list
  }, [model])
  const katana = useMemo(() => makeKatana(), [])
  const steel = katana.children[2].material
  const last = useRef({ mode: null })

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
    state.current.rigged = true
    return () => {
      state.current.rigged = false
      for (const o of hidden) o.visible = true
    }
  }, [state])

  useEffect(() => {
    if (!hand) return
    return gripKatana(katana, hand, handUnit)
  }, [hand, katana, handUnit])

  useEffect(
    () => () => {
      animator.dispose()
      skins.forEach((m) => m.dispose())
    },
    [animator, skins],
  )

  useFrame((clock, delta) => {
    const dt = Math.min(delta, 0.05)
    const s = state.current
    const speed = s.anim?.speed ?? 0
    const strafe = s.anim?.strafe ?? 0
    const moving = Math.abs(speed) > 0.3 || Math.abs(strafe) > 0.3
    const entered = s.mode !== last.current.mode
    last.current.mode = s.mode
    const attack = animator.has("attack") ? "attack" : "slash"
    const attackDur = animator.actions[attack]?.getClip().duration ?? 1

    switch (s.mode) {
      case "windup":
        // time the clip so its cut lands as the wind-up ends
        animator.play(attack, { once: true, fade: 0.1, restart: entered, speed: (attackDur * 0.45) / windup })
        break
      case "strike":
      case "recover":
        if (animator.name !== attack) animator.play(attack, { once: true, fade: 0.05 })
        else animator.current.timeScale = 1.1
        break
      case "down":
        animator.play("idle", { fade: 0.2, speed: 0 })
        break
      case "chase":
        if (speed > 2) animator.play("run", { fade: 0.2, speed: THREE.MathUtils.clamp(speed / 4.5, 0.7, 1.3) })
        else if (moving) animator.play("walk", { fade: 0.2, speed: speed < -0.3 ? -1 : 1 })
        else animator.play("idle", { fade: 0.25 })
        break
      default:
        if (moving) animator.play("walk", { fade: 0.25, speed: 0.8 })
        else animator.play("idle", { fade: 0.3 })
    }
    animator.update(dt)

    const f = s.flash * 3
    for (const m of skins) m.emissive?.setRGB(f, f * 0.8, f * 0.66)
    katana.visible = s.mode !== "idle" && s.mode !== "down"
    // the raised blade glints red: the cue to get out of the way
    steel.emissive.setRGB(s.mode === "windup" ? 1.6 + Math.sin(clock.clock.elapsedTime * 30) * 0.4 : 0, 0, 0)
  })

  return (
    <group ref={group}>
      <primitive object={model} scale={scale} position={[0, lift, 0]} />
    </group>
  )
}
