"use client"

// Static models built in Blender (by script, from Codex-generated art), loaded with the village so
// the loading screen waits for them. Each building keeps its own code-built version as a fallback.

import { useMemo } from "react"
import { useGLTF } from "@react-three/drei"
import * as THREE from "three"
import { BANDIT_URL, HERO_URL } from "./rig"

export const MACHIYA_URL = "/village/models/machiya.glb"
export const HALL_URL = "/village/models/hall.glb"
export const PAGODA_URL = "/village/models/pagoda.glb"
export const FORGE_URL = "/village/models/forge.glb"
export const SHRINE_URL = "/village/models/shrine.glb"
export const TORII_URL = "/village/models/torii.glb"
export const STALL_URL = "/village/models/stall.glb"
export const WAYFINDING_URL = "/village/models/wayfinding.glb"
export const TORO_URL = "/village/models/toro.glb"
export const RAMEN_URL = "/village/models/ramen.glb"
export const CLUTTER_URL = "/village/models/clutter.glb"
export const BRIDGE_URL = "/village/models/bridge.glb"
export const JIZO_URL = "/village/models/jizo.glb"

// Everything the loading screen waits for, fetched as soon as this file loads rather than when
// React first reaches each model.
export const MODELS = [MACHIYA_URL, HALL_URL, PAGODA_URL, FORGE_URL, SHRINE_URL, TORII_URL, STALL_URL, WAYFINDING_URL, TORO_URL, RAMEN_URL, CLUTTER_URL, BRIDGE_URL, JIZO_URL, HERO_URL, BANDIT_URL]
if (typeof window !== "undefined") MODELS.forEach((url) => useGLTF.preload(url))

function shadowed(o) {
  if (o.isMesh) {
    o.castShadow = true
    o.receiveShadow = true
  }
}

/** One copy of a static model, casting and taking shadows like the rest of the village. */
export function StaticModel({ url, ...props }) {
  const gltf = useGLTF(url)
  const model = useMemo(() => {
    const copy = gltf.scene.clone(true)
    copy.traverse(shadowed)
    return copy
  }, [gltf])
  return <primitive object={model} {...props} />
}

/** A copy of one named part of a model file (a missing part throws, so a ModelBoundary shows its fallback). */
export function ModelPart({ url, name, ...props }) {
  const gltf = useGLTF(url)
  const model = useMemo(() => {
    const part = gltf.scene.getObjectByName(name)
    if (!part) throw new Error(`${url} has no part named ${name}`)
    const copy = part.clone(true)
    copy.traverse(shadowed)
    return copy
  }, [gltf, url, name])
  // the part keeps its own offset in the file; `props` place it from the file's origin
  return (
    <group {...props}>
      <primitive object={model} />
    </group>
  )
}

// Packed models store positions as small integers with the scale on the node; to bake the node's
// placement into the geometry, positions and normals go back to plain floats first.
function toFloat(attribute) {
  const { count, itemSize } = attribute
  const out = new Float32Array(count * itemSize)
  const get = [attribute.getX, attribute.getY, attribute.getZ, attribute.getW]
  for (let i = 0; i < count; i++) for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = get[k].call(attribute, i)
  return new THREE.BufferAttribute(out, itemSize)
}

// baked once per file and part, shared by every heap or lantern group that draws them
const baked = new WeakMap()

/** The meshes of a model file with their placement baked in, for drawing many copies with instancing. */
export function useModelMeshes(url, name) {
  const gltf = useGLTF(url)
  return useMemo(() => {
    if (!baked.has(gltf)) baked.set(gltf, new Map())
    const parts = baked.get(gltf)
    if (parts.has(name)) return parts.get(name)
    gltf.scene.updateMatrixWorld(true)
    const meshes = []
    const root = name ? gltf.scene.getObjectByName(name) : gltf.scene
    if (!root) throw new Error(`${url} has no part named ${name}`)
    root.traverse((o) => {
      if (!o.isMesh) return
      const geometry = o.geometry.clone()
      for (const name of ["position", "normal"]) if (geometry.attributes[name]) geometry.setAttribute(name, toFloat(geometry.attributes[name]))
      meshes.push({ geometry: geometry.applyMatrix4(o.matrixWorld), material: o.material })
    })
    parts.set(name, meshes)
    return meshes
  }, [gltf, url, name])
}

const GOODS = ["goods_produce", "goods_pottery", "goods_fish", "goods_crafts"]

/** A market stall showing one of its four sets of goods (`produce`, `pottery`, `fish`, `crafts`), its cloth dyed `color`. */
export function StallModel({ color, goods }) {
  const gltf = useGLTF(STALL_URL)
  const model = useMemo(() => {
    const copy = gltf.scene.clone(true)
    copy.traverse((o) => {
      if (GOODS.includes(o.name)) o.visible = o.name === `goods_${goods}`
      shadowed(o)
      if (o.isMesh && o.material?.name === "cloth") {
        // dyed per stall, and seen from both sides (the camera often looks down on the awning)
        o.material = o.material.clone()
        o.material.color.set(color)
        o.material.side = THREE.DoubleSide
      }
    })
    return copy
  }, [gltf, color, goods])
  return <primitive object={model} />
}
