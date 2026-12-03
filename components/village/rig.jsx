"use client"

// Rigged, animated characters loaded from glTF: the hero and the bandits. Each file holds one
// skinned model and all its clips (idle, walk, run, jump, slash, hit, down), sharing a skeleton.

import { Component, Suspense, useEffect, useMemo } from "react"
import { useGLTF } from "@react-three/drei"
import * as THREE from "three"
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js"

export const HERO_URL = "/village/models/hero.glb"
export const BANDIT_URL = "/village/models/bandit.glb"

// Models not yet in the scene, so the loading screen can wait until the last one is: React shows
// a model a little after its file arrives.
let loading = 0
export const modelsLoading = () => loading
function Loading() {
  useEffect(() => {
    loading++
    return () => void loading--
  }, [])
  return null
}

/**
 * If a model fails to load, shows `fallback` (or nothing) instead of crashing the scene. While it
 * loads, only the model waits: the rest of the village builds once instead of again per model.
 */
export class ModelBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error) {
    console.warn("model failed to load", error)
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : <Suspense fallback={<Loading />}>{this.props.children}</Suspense>
  }
}

// The game moves characters itself, so clips lose any steady travel across the ground (the
// drift from first frame to last) but keep their sway and bob.
function inPlace(clip) {
  for (const track of clip.tracks) {
    if (!track.name.endsWith(".position")) continue
    const v = track.values
    const t = track.times
    const n = t.length
    if (n < 2) continue
    const span = t[n - 1] - t[0] || 1
    const dx = v[(n - 1) * 3] - v[0]
    const dz = v[(n - 1) * 3 + 2] - v[2]
    for (let i = 0; i < n; i++) {
      const k = (t[i] - t[0]) / span
      v[i * 3] -= dx * k
      v[i * 3 + 2] -= dz * k
    }
  }
  return clip
}

const clipCache = new WeakMap()
// a skinned model's bounds come from skinning every vertex (tens of thousands), so once per file
const boxCache = new WeakMap()

/**
 * A copy of a rigged model, scaled to `height` metres with its feet at y = 0, plus its clips
 * (made in-place once per file and shared by every copy), and its right hand for a sword.
 */
export function useRig(url, height = 1.75) {
  const gltf = useGLTF(url)
  return useMemo(() => {
    if (!clipCache.has(gltf)) clipCache.set(gltf, gltf.animations.map((c) => inPlace(c.clone())))
    const model = cloneSkinned(gltf.scene)
    let hand = null
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        // skinned bounds don't follow the animation, so don't let them cull the character
        o.frustumCulled = false
        if (o.material) o.material.envMapIntensity = 0.7
      }
      if (o.isBone && !hand && /right.?hand$|hand.?r$|r.?hand$/i.test(o.name)) hand = o
    })
    model.updateMatrixWorld(true)
    if (!boxCache.has(gltf)) boxCache.set(gltf, new THREE.Box3().setFromObject(model))
    const box = boxCache.get(gltf)
    const scale = height / Math.max(0.01, box.max.y - box.min.y)
    // metres per unit inside the hand: rigs are often built in centimetres under a 0.01 root
    const handUnit = hand ? hand.getWorldScale(new THREE.Vector3()).x * scale : 1
    return { model, clips: clipCache.get(gltf), scale, lift: -box.min.y * scale, hand, handUnit }
  }, [gltf, height])
}

/** Plays one clip at a time, cross-fading between them. */
export class Animator {
  constructor(root, clips) {
    this.mixer = new THREE.AnimationMixer(root)
    this.actions = {}
    for (const clip of clips) this.actions[clip.name] = this.mixer.clipAction(clip)
    this.current = null
    this.name = null
  }

  has(name) {
    return !!this.actions[name]
  }

  /** once: play through and hold the last frame. restart: start again even if already playing. */
  play(name, { fade = 0.18, once = false, speed = 1, restart = false } = {}) {
    const next = this.actions[name]
    if (!next) return
    next.timeScale = speed
    if (this.current === next && !restart) return
    next.reset()
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity)
    next.clampWhenFinished = once
    next.enabled = true
    next.setEffectiveWeight(1)
    next.fadeIn(fade).play()
    if (this.current && this.current !== next) this.current.fadeOut(fade)
    this.current = next
    this.name = name
  }

  /** How far through the current clip, 0 to 1. */
  progress() {
    const a = this.current
    return a ? Math.min(1, a.time / a.getClip().duration) : 0
  }

  update(dt) {
    this.mixer.update(dt)
  }

  // stop, but keep the mixer usable: React may unmount and mount the same model again
  dispose() {
    this.mixer.stopAllAction()
    this.current = null
    this.name = null
  }
}

/** Put a katana in a hand bone, sized in metres whatever units the rig uses. */
export function gripKatana(katana, hand, handUnit) {
  const k = 1 / handUnit
  katana.position.set(0, 0.08 * k, 0.02 * k)
  katana.rotation.set(Math.PI / 2, 0, 0)
  katana.scale.setScalar(k)
  hand.add(katana)
  return () => hand.remove(katana)
}

/** A katana to put in a character's hand during a swing: handle, guard and blade, about a metre. */
export function makeKatana() {
  const g = new THREE.Group()
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.26, 8), new THREE.MeshStandardMaterial({ color: "#1b1b22", roughness: 0.8 }))
  handle.position.y = -0.02
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.01, 14), new THREE.MeshStandardMaterial({ color: "#8a6a2a", metalness: 0.8, roughness: 0.35 }))
  guard.position.y = 0.115
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.74, 0.032), new THREE.MeshStandardMaterial({ color: "#d9dde3", metalness: 1, roughness: 0.18 }))
  blade.position.y = 0.49
  for (const m of [handle, guard, blade]) {
    m.castShadow = true
    g.add(m)
  }
  return g
}
