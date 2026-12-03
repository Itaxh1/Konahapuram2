"use client"

import { useLayoutEffect, useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { Billboard, Text } from "@react-three/drei"
import * as THREE from "three"
import { getMaterials } from "./materials"
import { rockGeometry, sagCurve } from "./geometry"
import { seeded } from "./textures"
import { ModelPart, TORO_URL, WAYFINDING_URL, useModelMeshes } from "./assets"
import { ModelBoundary } from "./rig"

const UP = new THREE.Vector3(0, 1, 0)

// ---------- shared geometries (unit sized, scaled per use) ----------

const geos = {}
function geo(name, make) {
  if (!geos[name]) geos[name] = make()
  return geos[name]
}

// cylinder with its base at the origin, so it can be scaled as a branch of a given length
const branchGeo = () =>
  geo("branch", () => {
    const g = new THREE.CylinderGeometry(0.62, 1, 1, 7, 1)
    g.translate(0, 0.5, 0)
    return g
  })

// ---------- leaf cards ----------

// Builds a BufferGeometry from quads: each quad is 4 corners, a normal per corner, an atlas cell
// (0-3) and a shade per corner (darker underneath and inside, as if self-shadowed).
function cardsGeometry(quads) {
  const pos = new Float32Array(quads.length * 12)
  const nrm = new Float32Array(quads.length * 12)
  const uv = new Float32Array(quads.length * 8)
  const col = new Float32Array(quads.length * 12)
  const idx = new Uint16Array(quads.length * 6)
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  quads.forEach((q, i) => {
    const u0 = (q.cell % 2) * 0.5
    const v0 = Math.floor(q.cell / 2) * 0.5
    for (let k = 0; k < 4; k++) {
      const o = i * 4 + k
      pos.set(q.corners[k], o * 3)
      nrm.set(q.normals[k], o * 3)
      uv.set([u0 + corners[k][0] * 0.5, v0 + corners[k][1] * 0.5], o * 2)
      col.set([q.shade[k], q.shade[k], q.shade[k]], o * 3)
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3))
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
  g.setAttribute("color", new THREE.BufferAttribute(col, 3))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  return g
}

// A clump of crossed leaf cards filling a unit sphere (flat: a cloud-pruned pad of mostly
// level cards). Normals point out from the centre, so the clump shades like a soft ball.
function cardCluster(seed, count, flat = false) {
  const r = seeded(seed)
  const quads = []
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let i = 0; i < count; i++) {
    const u = r() * 2 - 1
    const th = r() * Math.PI * 2
    const rad = 0.3 + 0.42 * Math.cbrt(r())
    const c = new THREE.Vector3(Math.sqrt(1 - u * u) * Math.cos(th) * rad, u * rad * (flat ? 0.45 : 0.85), Math.sqrt(1 - u * u) * Math.sin(th) * rad)
    const size = (flat ? 1.05 : 0.8) + r() * 0.35
    if (flat) e.set(-Math.PI / 2 + (r() - 0.5) * 0.7, (r() - 0.5) * 0.5, r() * Math.PI * 2, "XZY")
    else e.set(r() * Math.PI, r() * Math.PI * 2, r() * Math.PI)
    q.setFromEuler(e)
    const corners = []
    const normals = []
    const shade = []
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      v.set(a * size * 0.5, b * size * 0.5, 0).applyQuaternion(q).add(c)
      corners.push([v.x, v.y, v.z])
      n.copy(v)
      if (flat) n.y = n.y * 0.5 + 0.6
      n.normalize()
      normals.push([n.x, n.y, n.z])
      const under = THREE.MathUtils.smoothstep(v.y, -0.9, 0.7)
      const inner = THREE.MathUtils.smoothstep(v.length(), 0.2, 1.0)
      shade.push((0.42 + 0.58 * under) * (0.7 + 0.3 * inner))
    }
    quads.push({ corners, normals, shade, cell: Math.floor(r() * 4) })
  }
  return cardsGeometry(quads)
}

// A conifer of drooping branch cards in whorls up a unit-height axis (radius 1 at the base,
// apex at y = 1), each card a needle spray running from the trunk to its tip.
function coniferCards(seed) {
  const r = seeded(seed)
  const quads = []
  const tiers = 12
  const per = 10
  for (let t = 0; t < tiers; t++) {
    const y0 = 0.06 + (t / tiers) * 0.84
    const R = (1 - y0) * 1.05 + 0.07
    for (let k = 0; k < per; k++) {
      const ang = (k / per) * Math.PI * 2 + t * 0.7 + r() * 0.5
      const len = R * (0.85 + r() * 0.3)
      const droop = 0.2 + r() * 0.25
      const dx = Math.cos(ang)
      const dz = Math.sin(ang)
      // across the branch, level, with a slight upward cup at the edges
      const sx = -dz
      const sz = dx
      const w0 = len * 0.2
      const w1 = len * 0.62
      const tip = [dx * len, y0 - droop * len * 0.35, dz * len]
      const root = [dx * 0.03, y0 + 0.012, dz * 0.03]
      const corners = [
        [root[0] - sx * w0, root[1], root[2] - sz * w0],
        [root[0] + sx * w0, root[1], root[2] + sz * w0],
        [tip[0] + sx * w1, tip[1] + 0.02, tip[2] + sz * w1],
        [tip[0] - sx * w1, tip[1] + 0.02, tip[2] - sz * w1],
      ]
      const nn = new THREE.Vector3(dx, 0.75, dz).normalize()
      const shade = 0.5 + 0.5 * y0
      quads.push({
        corners,
        normals: [nn, nn, nn, nn].map((v) => [v.x, v.y, v.z]),
        shade: [shade * 0.7, shade * 0.7, shade, shade],
        cell: Math.floor(r() * 4),
      })
    }
  }
  // the leader: two crossed upright cards at the top
  for (let k = 0; k < 2; k++) {
    const a = k * (Math.PI / 2)
    const sx = Math.cos(a) * 0.09
    const sz = Math.sin(a) * 0.09
    quads.push({
      corners: [
        [-sx, 0.82, -sz],
        [sx, 0.82, sz],
        [sx * 0.6, 1.02, sz * 0.6],
        [-sx * 0.6, 1.02, -sz * 0.6],
      ],
      normals: [
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
      ],
      shade: [0.85, 0.85, 1, 1],
      cell: k,
    })
  }
  return cardsGeometry(quads)
}

const blossomCards = () => geo("blossom-cards", () => cardCluster(11, 26))
const padCards = () => geo("pad-cards", () => cardCluster(23, 16, true))
const shrubCards = () => geo("shrub-cards", () => cardCluster(37, 14))
const cedarCards = () => geo("cedar-cards", () => coniferCards(41))

const culmGeo = () =>
  geo("culm", () => {
    const g = new THREE.CylinderGeometry(0.75, 1, 1, 6, 1)
    g.translate(0, 0.5, 0)
    return g
  })
const leafGeo = () =>
  geo("leaf", () => {
    const g = new THREE.SphereGeometry(1, 5, 3)
    g.scale(0.22, 0.05, 1)
    return g
  })
const nodeGeo = () => geo("node", () => new THREE.TorusGeometry(1, 0.18, 4, 8))

// ---------- instancing helper ----------

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler()
const _c = new THREE.Color()

/**
 * Renders many copies of one geometry as a single draw call.
 * Each item: { position, rotation? (Euler array) | quaternion? (THREE.Quaternion), scale? (number | [x,y,z]), color? }
 */
export function Instanced({ geometry, material, items, castShadow = true, receiveShadow = false }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    items.forEach((it, i) => {
      _p.set(it.position[0], it.position[1], it.position[2])
      if (it.quaternion) _q.copy(it.quaternion)
      else _q.setFromEuler(_e.set(...(it.rotation || [0, 0, 0])))
      const sc = it.scale ?? 1
      if (Array.isArray(sc)) _s.set(sc[0], sc[1], sc[2])
      else _s.set(sc, sc, sc)
      _m.compose(_p, _q, _s)
      mesh.setMatrixAt(i, _m)
      if (it.color) mesh.setColorAt(i, _c.set(it.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [items])
  if (!items.length) return null
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
    />
  )
}

// A branch from point a to point b, as an instance of branchGeo.
function branch(a, b, radius) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize())
  return { position: [a.x, a.y, a.z], quaternion: q, scale: [radius, len, radius] }
}

// ---------- trees ----------

const SAKURA = ["#f7c6d3", "#fad6de", "#f3b0c3", "#fde4ea", "#f5bccb"]
const MAPLE = ["#c8452c", "#d9632f", "#b5352a", "#e0883a", "#a82e25"]

// Builds a branching broadleaf tree (sakura or maple) as branch and blossom instances.
function broadleaf(origin, seed, scale, palette, density = 1) {
  const r = seeded(seed)
  const branches = []
  const blossoms = []
  const base = new THREE.Vector3(...origin)
  const lean = new THREE.Vector3((r() - 0.5) * 0.5, 1, (r() - 0.5) * 0.5).normalize()
  const trunkTop = base.clone().addScaledVector(lean, 2.4 * scale)
  branches.push(branch(base, trunkTop, 0.32 * scale))
  const mains = 4 + Math.floor(r() * 2)
  for (let i = 0; i < mains; i++) {
    const ang = (i / mains) * Math.PI * 2 + r() * 0.6
    const tilt = 0.55 + r() * 0.45
    const dir = new THREE.Vector3(Math.cos(ang) * tilt, 0.75 + r() * 0.35, Math.sin(ang) * tilt).normalize()
    const len = (2.1 + r() * 1.1) * scale
    const end = trunkTop.clone().addScaledVector(dir, len)
    branches.push(branch(trunkTop, end, 0.17 * scale))
    // two twigs from each main branch
    for (let k = 0; k < 2; k++) {
      const tdir = dir
        .clone()
        .add(new THREE.Vector3((r() - 0.5) * 0.9, (r() - 0.2) * 0.5, (r() - 0.5) * 0.9))
        .normalize()
      const tend = end.clone().addScaledVector(tdir, (1 + r() * 0.8) * scale)
      branches.push(branch(end, tend, 0.08 * scale))
      blossoms.push({
        position: [tend.x, tend.y, tend.z],
        scale: [(1.2 + r() * 0.6) * scale, (0.95 + r() * 0.4) * scale, (1.2 + r() * 0.6) * scale],
        rotation: [r(), r(), r()],
        color: palette[Math.floor(r() * palette.length)],
      })
    }
    blossoms.push({
      position: [end.x, end.y + 0.3 * scale, end.z],
      scale: [(1.5 + r() * 0.6) * scale, (1.1 + r() * 0.4) * scale, (1.5 + r() * 0.6) * scale],
      rotation: [r(), r(), r()],
      color: palette[Math.floor(r() * palette.length)],
    })
  }
  // fill the crown so it reads as one canopy
  const crownCount = Math.round(6 * density)
  for (let i = 0; i < crownCount; i++) {
    const ang = r() * Math.PI * 2
    const rad = r() * 2.2 * scale
    blossoms.push({
      position: [trunkTop.x + Math.cos(ang) * rad, trunkTop.y + (1.6 + r() * 1.6) * scale, trunkTop.z + Math.sin(ang) * rad],
      scale: [(1.6 + r() * 0.7) * scale, (1.1 + r() * 0.5) * scale, (1.6 + r() * 0.7) * scale],
      rotation: [r(), r(), r()],
      color: palette[Math.floor(r() * palette.length)],
    })
  }
  return { branches, blossoms }
}

// Japanese black pine: a leaning trunk with arms that end in flat, cloud-pruned pads.
function pine(origin, seed, scale) {
  const r = seeded(seed)
  const branches = []
  const pads = []
  const base = new THREE.Vector3(...origin)
  const lean = new THREE.Vector3((r() - 0.5) * 0.9, 1, (r() - 0.5) * 0.9).normalize()
  const mid = base.clone().addScaledVector(lean, 2.6 * scale)
  const lean2 = lean.clone().add(new THREE.Vector3((r() - 0.5) * 0.8, 0.4, (r() - 0.5) * 0.8)).normalize()
  const top = mid.clone().addScaledVector(lean2, 2.4 * scale)
  branches.push(branch(base, mid, 0.36 * scale))
  branches.push(branch(mid, top, 0.26 * scale))
  const greens = ["#2f4f2c", "#36592f", "#2a4627", "#3b5f33"]
  const arms = 5 + Math.floor(r() * 3)
  for (let i = 0; i < arms; i++) {
    const t = 0.35 + (i / arms) * 0.65
    const from = base.clone().lerp(top, t)
    const ang = r() * Math.PI * 2
    const reach = (1.4 + r() * 1.8) * scale * (1.2 - t * 0.5)
    const to = from.clone().add(new THREE.Vector3(Math.cos(ang) * reach, 0.3 * scale, Math.sin(ang) * reach))
    branches.push(branch(from, to, 0.1 * scale))
    pads.push({
      position: [to.x, to.y + 0.25 * scale, to.z],
      scale: [(1.3 + r() * 0.6) * scale, (0.42 + r() * 0.15) * scale, (1.1 + r() * 0.5) * scale],
      rotation: [0, r() * Math.PI, 0],
      color: greens[Math.floor(r() * greens.length)],
    })
  }
  pads.push({
    position: [top.x, top.y + 0.3 * scale, top.z],
    scale: [1.6 * scale, 0.55 * scale, 1.4 * scale],
    rotation: [0, r() * Math.PI, 0],
    color: greens[0],
  })
  return { branches, pads }
}

/** All the village's sakura, maples and pines, batched into a few draw calls. */
export function Trees({ sakura = [], maples = [], pines = [] }) {
  const m = getMaterials()
  const { trunks, blossoms, leaves, pads } = useMemo(() => {
    const trunks = []
    const blossoms = []
    const leaves = []
    const pads = []
    sakura.forEach(([x, z, s = 1], i) => {
      const t = broadleaf([x, 0, z], 100 + i * 7, s, SAKURA)
      trunks.push(...t.branches)
      blossoms.push(...t.blossoms)
    })
    maples.forEach(([x, z, s = 1], i) => {
      const t = broadleaf([x, 0, z], 500 + i * 13, s * 0.9, MAPLE, 1.4)
      trunks.push(...t.branches)
      leaves.push(...t.blossoms)
    })
    pines.forEach(([x, z, s = 1], i) => {
      const t = pine([x, 0, z], 900 + i * 17, s)
      trunks.push(...t.branches)
      pads.push(...t.pads)
    })
    return { trunks, blossoms, leaves, pads }
  }, [sakura, maples, pines])

  return (
    <group>
      <Instanced geometry={branchGeo()} material={m.barkSakura} items={trunks} />
      <Instanced geometry={blossomCards()} material={m.sakuraCards} items={blossoms} />
      <Instanced geometry={blossomCards()} material={m.mapleCards} items={leaves} />
      <Instanced geometry={padCards()} material={m.needleCards} items={pads} />
    </group>
  )
}

/** A ring of tall cedars around the village, with a gap for the approach to the gate. */
export function CedarForest({ count = 320, inner = 88, outer = 150, seed = 3, avoid = [] }) {
  const m = getMaterials()
  const { trunks, canopies } = useMemo(() => {
    const r = seeded(seed)
    const trunks = []
    const canopies = []
    const greens = ["#26412a", "#2d4a2e", "#223b26", "#31512f", "#294428"]
    let placed = 0
    let guard = 0
    while (placed < count && guard < count * 10) {
      guard++
      const ang = r() * Math.PI * 2
      const rad = inner + Math.pow(r(), 0.8) * (outer - inner)
      const x = Math.cos(ang) * rad
      const z = Math.sin(ang) * rad
      if (avoid.some(([ax, az, ar]) => (x - ax) ** 2 + (z - az) ** 2 < ar * ar)) continue
      const h = 14 + r() * 12
      const w = 2.6 + r() * 1.6
      trunks.push({ position: [x, 0, z], scale: [0.45, h * 0.35, 0.45], color: "#5d4634" })
      const color = greens[Math.floor(r() * greens.length)]
      canopies.push({ position: [x, h * 0.22, z], scale: [w, h * 0.55, w], rotation: [0, r() * 3, 0], color })
      canopies.push({ position: [x, h * 0.48, z], scale: [w * 0.75, h * 0.5, w * 0.75], rotation: [0, r() * 3, 0], color })
      placed++
    }
    return { trunks, canopies }
  }, [count, inner, outer, seed, avoid])

  return (
    <group>
      <Instanced geometry={culmGeo()} material={m.trunk} items={trunks} castShadow={false} />
      <Instanced geometry={cedarCards()} material={m.needleCards} items={canopies} castShadow={false} />
    </group>
  )
}

/** A bamboo grove: tall culms with nodes and leaf sprays near the top. */
export function BambooGrove({ center, radius = 7, count = 110, seed = 5 }) {
  const m = getMaterials()
  const { culms, nodes, leaves } = useMemo(() => {
    const r = seeded(seed)
    const culms = []
    const nodes = []
    const leaves = []
    for (let i = 0; i < count; i++) {
      const ang = r() * Math.PI * 2
      const rad = Math.sqrt(r()) * radius
      const x = center[0] + Math.cos(ang) * rad
      const z = center[1] + Math.sin(ang) * rad
      const h = 7 + r() * 6
      const w = 0.09 + r() * 0.05
      const tilt = [(r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12]
      culms.push({ position: [x, 0, z], rotation: tilt, scale: [w, h, w], color: r() > 0.3 ? "#8ea54f" : "#9fae5a" })
      for (let y = 0.7; y < h - 0.3; y += 0.75 + r() * 0.2) {
        nodes.push({
          position: [x + tilt[2] * -y, y, z + tilt[0] * y],
          rotation: [Math.PI / 2, 0, 0],
          scale: [w * 1.05, w * 1.05, w * 1.6],
        })
      }
      // slender leaves hanging off short twigs in the top half
      const sprays = 22 + Math.floor(r() * 10)
      for (let k = 0; k < sprays; k++) {
        const y = h * (0.5 + r() * 0.5)
        const a = r() * Math.PI * 2
        const out = 0.25 + r() * 0.75
        leaves.push({
          position: [x + Math.cos(a) * out + tilt[2] * -y, y - out * 0.3, z + Math.sin(a) * out + tilt[0] * y],
          rotation: [0.9 + r() * 0.6, a, (r() - 0.5) * 0.8],
          scale: [0.3 + r() * 0.12, 0.4, 0.3 + r() * 0.14],
          color: r() > 0.4 ? "#ffffff" : "#d8e4b0",
        })
      }
    }
    return { culms, nodes, leaves }
  }, [center, radius, count, seed])

  return (
    <group>
      <Instanced geometry={culmGeo()} material={m.bambooCulm} items={culms} />
      <Instanced geometry={nodeGeo()} material={m.bambooCulm} items={nodes} castShadow={false} />
      <Instanced geometry={leafGeo()} material={m.bambooLeaf} items={leaves} />
    </group>
  )
}

/** Low shrubs (azalea-like mounds) to soften building bases and path edges. */
export function Shrubs({ items }) {
  const m = getMaterials()
  const list = useMemo(() => {
    const greens = ["#3f6331", "#486d36", "#355a2b"]
    return items.map(([x, z, s = 1], i) => ({
      position: [x, 0.35 * s, z],
      scale: [1.1 * s, 0.75 * s, 1 * s],
      rotation: [0, i, 0],
      color: greens[i % greens.length],
    }))
  }, [items])
  return <Instanced geometry={shrubCards()} material={m.leafCards} items={list} />
}

// ---------- lanterns ----------

const toroGeos = () =>
  geo("toro", () => ({
    base: new THREE.CylinderGeometry(0.55, 0.65, 0.3, 6),
    post: new THREE.CylinderGeometry(0.17, 0.2, 1.3, 8),
    platform: new THREE.CylinderGeometry(0.5, 0.38, 0.22, 6),
    fire: new THREE.CylinderGeometry(0.3, 0.3, 0.5, 6),
    frame: new THREE.BoxGeometry(0.09, 0.5, 0.09),
    roof: new THREE.ConeGeometry(0.78, 0.42, 6),
    bud: new THREE.SphereGeometry(0.11, 8, 6),
  }))

const toroGlow = () => geo("toroGlow", () => new THREE.CylinderGeometry(0.26, 0.26, 0.44, 6).rotateY(Math.PI / 6))

// The Blender lantern, one instanced mesh per material, with the glowing paper insert in its fire box.
function StoneLanternModels({ items }) {
  const m = getMaterials()
  const meshes = useModelMeshes(TORO_URL)
  const placed = useMemo(() => items.map(([x, z, ry = 0]) => ({ position: [x, 0, z], rotation: [0, ry, 0] })), [items])
  const glow = useMemo(() => items.map(([x, z, ry = 0]) => ({ position: [x, 2.07, z], rotation: [0, ry, 0] })), [items])
  return (
    <group>
      {meshes.map((mesh, i) => (
        <Instanced key={i} geometry={mesh.geometry} material={mesh.material} items={placed} receiveShadow />
      ))}
      <Instanced geometry={toroGlow()} material={m.lanternFire} items={glow} castShadow={false} />
    </group>
  )
}

// The lanterns built in code: shown if the Blender model can't load.
function StoneLanternShell({ items }) {
  const m = getMaterials()
  const g = toroGeos()
  const parts = useMemo(() => {
    const base = []
    const post = []
    const platform = []
    const fire = []
    const frame = []
    const roof = []
    const bud = []
    items.forEach(([x, z, ry = 0]) => {
      base.push({ position: [x, 0.15, z], rotation: [0, ry, 0] })
      post.push({ position: [x, 0.95, z], rotation: [0, ry, 0] })
      platform.push({ position: [x, 1.7, z], rotation: [0, ry, 0] })
      fire.push({ position: [x, 2.06, z], rotation: [0, ry, 0] })
      for (let k = 0; k < 4; k++) {
        const a = ry + Math.PI / 4 + (k * Math.PI) / 2
        frame.push({ position: [x + Math.cos(a) * 0.36, 2.06, z + Math.sin(a) * 0.36], rotation: [0, -a, 0] })
      }
      roof.push({ position: [x, 2.52, z], rotation: [0, ry, 0] })
      bud.push({ position: [x, 2.82, z] })
    })
    return { base, post, platform, fire, frame, roof, bud }
  }, [items])
  return (
    <group>
      <Instanced geometry={g.base} material={m.stone} items={parts.base} />
      <Instanced geometry={g.post} material={m.stone} items={parts.post} />
      <Instanced geometry={g.platform} material={m.stone} items={parts.platform} />
      <Instanced geometry={g.fire} material={m.lanternFire} items={parts.fire} castShadow={false} />
      <Instanced geometry={g.frame} material={m.stone} items={parts.frame} />
      <Instanced geometry={g.roof} material={m.stone} items={parts.roof} />
      <Instanced geometry={g.bud} material={m.stone} items={parts.bud} />
    </group>
  )
}

/** Kasuga-style stone lanterns (toro), all instanced. items: [x, z, rotationY?] */
export function StoneLanterns({ items }) {
  return (
    <ModelBoundary fallback={<StoneLanternShell items={items} />}>
      <StoneLanternModels items={items} />
    </ModelBoundary>
  )
}

/** A hanging paper lantern (chochin). */
export function Chochin({ position, material, scale = 1, hang = 0.35 }) {
  const m = getMaterials()
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.62 + hang / 2, 0]}>
        <cylinderGeometry args={[0.015, 0.015, hang, 4]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh position={[0, 0.5, 0]} material={m.lacquer}>
        <cylinderGeometry args={[0.2, 0.22, 0.1, 12]} />
      </mesh>
      <mesh scale={[1, 1.35, 1]} material={material ?? m.lanternRed}>
        <sphereGeometry args={[0.36, 16, 12]} />
      </mesh>
      <mesh position={[0, -0.5, 0]} material={m.lacquer}>
        <cylinderGeometry args={[0.22, 0.2, 0.1, 12]} />
      </mesh>
    </group>
  )
}

/** A rope of small lanterns strung between two points, as at a festival market. */
export function LanternString({ from, to, sag = 1.2, count = 7, materials }) {
  const m = getMaterials()
  const papers = materials ?? [m.lanternRed]
  // the lanterns are Chochin at 0.7 size, drawn as instances: cords, caps, and the paper by colour
  const { tube, cords, caps, paper } = useMemo(() => {
    const curve = sagCurve(new THREE.Vector3(...from), new THREE.Vector3(...to), sag)
    const tube = new THREE.TubeGeometry(curve, 24, 0.025, 4, false)
    const cords = []
    const caps = []
    const paper = papers.map(() => [])
    for (let i = 0; i < count; i++) {
      const p = curve.getPoint((i + 1) / (count + 1))
      const at = (y) => [p.x, p.y - 0.75 + y * 0.7, p.z]
      cords.push({ position: at(0.72), scale: 0.7 })
      caps.push({ position: at(0.5), scale: 0.7 }, { position: at(-0.5), rotation: [Math.PI, 0, 0], scale: 0.7 })
      paper[i % papers.length].push({ position: at(0), scale: [0.7, 0.945, 0.7] })
    }
    return { tube, cords, caps, paper }
  }, [from, to, sag, count, papers.length])
  return (
    <group>
      <mesh geometry={tube} material={m.lacquer} />
      <Instanced geometry={geo("chochin-cord", () => new THREE.CylinderGeometry(0.015, 0.015, 0.2, 4))} material={m.lacquer} items={cords} castShadow={false} />
      <Instanced geometry={geo("chochin-cap", () => new THREE.CylinderGeometry(0.2, 0.22, 0.1, 12))} material={m.lacquer} items={caps} castShadow={false} />
      {papers.map((mat, i) => (
        <Instanced key={i} geometry={geo("chochin-paper", () => new THREE.SphereGeometry(0.36, 16, 12))} material={mat} items={paper[i]} castShadow={false} />
      ))}
    </group>
  )
}

// ---------- small props ----------

export function Rock({ position, scale = 1, seed = 1, rotation = 0, mossy = false }) {
  const m = getMaterials()
  const s = Array.isArray(scale) ? scale : [scale, scale, scale]
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh geometry={rockGeometry(seed)} material={m.rock} scale={s} castShadow receiveShadow />
      {mossy && (
        <mesh
          geometry={rockGeometry(seed)}
          material={m.moss}
          scale={[s[0] * 0.92, s[1] * 0.5, s[2] * 0.92]}
          position={[0, s[1] * 0.42, 0]}
        />
      )}
    </group>
  )
}

/** An invisible box the player can't walk through. */
export function Collider({ position, size, rotation = 0 }) {
  return (
    <mesh position={position} rotation={[0, rotation, 0]} visible={false} userData={{ isCollider: true }}>
      <boxGeometry args={size} />
      <meshBasicMaterial />
    </mesh>
  )
}

// The notice board built in code: shown if the Blender model can't load.
function NoticeShell({ width }) {
  const m = getMaterials()
  return (
    <group>
      {[-width / 2 + 0.1, width / 2 - 0.1].map((x) => (
        <mesh key={x} position={[x, 1.3, 0]} material={m.woodDark} castShadow>
          <boxGeometry args={[0.16, 2.6, 0.16]} />
        </mesh>
      ))}
      <mesh position={[0, 1.75, 0]} material={m.woodLight} castShadow>
        <boxGeometry args={[width, 1.5, 0.08]} />
      </mesh>
      <mesh position={[0, 2.72, 0]} rotation={[0, 0, 0]} material={m.roofTileDark} castShadow>
        <boxGeometry args={[width + 0.5, 0.1, 0.9]} />
      </mesh>
    </group>
  )
}

/** A wooden notice board (kosatsu) with a small roof and text on it. The model is 3.4 m wide, stretched to `width`. */
export function NoticeBoard({ position, rotation = 0, title, lines = [], width = 3.4 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <ModelBoundary fallback={<NoticeShell width={width} />}>
        {/* the model's writing side faces -z; this board's text faces +z */}
        <ModelPart url={WAYFINDING_URL} name="notice_board" rotation={[0, Math.PI, 0]} scale={[width / 3.4, 1, 1]} />
      </ModelBoundary>
      <Text position={[0, 2.22, 0.05]} fontSize={0.22} color="#2a1a0e" anchorX="center" anchorY="middle" textAlign="center" maxWidth={width - 0.3}>
        {title}
      </Text>
      <Text
        position={[0, 1.6, 0.05]}
        fontSize={0.16}
        lineHeight={1.35}
        color="#3b2716"
        anchorX="center"
        anchorY="middle"
        textAlign="center"
        maxWidth={width - 0.3}
      >
        {lines.join("\n")}
      </Text>
    </group>
  )
}

/** A floating building name that faces the camera and fades in only as you approach. */
export function NameLabel({ position, name, color = "#fff8ec", near = 18, far = 46, size = 0.95 }) {
  const ref = useRef()
  const textRef = useRef()
  const at = useMemo(() => new THREE.Vector3(...position), [position])
  const world = useRef(new THREE.Vector3())
  useFrame(({ camera }) => {
    if (!ref.current || !textRef.current) return
    ref.current.getWorldPosition(world.current)
    const d = world.current.distanceTo(camera.position)
    const o = Math.max(0, Math.min(1, (far - d) / (far - near)))
    ref.current.visible = o > 0.01
    textRef.current.fillOpacity = o
    textRef.current.outlineOpacity = o
  })
  return (
    <Billboard ref={ref} position={at}>
      <Text ref={textRef} fontSize={size} color={color} anchorX="center" anchorY="middle" outlineWidth={size * 0.055} outlineColor="#1b120b">
        {name}
      </Text>
    </Billboard>
  )
}

// The signpost built in code: shown if the Blender model can't load.
function SignpostShell({ boards }) {
  const m = getMaterials()
  const tip = useMemo(() => {
    const shape = new THREE.Shape()
    shape.moveTo(0, -0.2)
    shape.lineTo(0.32, 0)
    shape.lineTo(0, 0.2)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false })
  }, [])
  return (
    <group>
      <mesh position={[0, 1.6, 0]} material={m.woodDark} castShadow>
        <boxGeometry args={[0.18, 3.2, 0.18]} />
      </mesh>
      <mesh position={[0, 3.25, 0]} material={m.woodDark} castShadow>
        <coneGeometry args={[0.2, 0.25, 4]} />
      </mesh>
      {boards.map((b) => (
        <group key={b.label} position={[0, b.y, 0]} rotation={[0, -b.angle, 0]}>
          <mesh position={[1.25, 0, 0]} material={m.woodLight} castShadow>
            <boxGeometry args={[2.3, 0.4, 0.07]} />
          </mesh>
          <mesh geometry={tip} position={[2.4, 0, -0.035]} material={m.woodLight} />
        </group>
      ))}
    </group>
  )
}

/**
 * A wooden signpost with arrow boards pointing toward places in the village.
 * position is [x, z]; each arrow is { label, to: [x, z] }.
 */
export function Signpost({ position, arrows }) {
  const boards = useMemo(
    () =>
      arrows.map((a, i) => {
        const angle = Math.atan2(a.to[1] - position[1], a.to[0] - position[0])
        return { ...a, angle, y: 2.75 - i * 0.48 }
      }),
    [arrows, position],
  )
  return (
    <group position={[position[0], 0, position[1]]}>
      <ModelBoundary fallback={<SignpostShell boards={boards} />}>
        <ModelPart url={WAYFINDING_URL} name="signpost_post" />
        {boards.map((b) => (
          <ModelPart key={b.label} url={WAYFINDING_URL} name="signpost_board" position={[0, b.y, 0]} rotation={[0, -b.angle, 0]} />
        ))}
      </ModelBoundary>
      {boards.map((b) => (
        // world angle from +x; the group's local +x points at the destination
        <group key={b.label} position={[0, b.y, 0]} rotation={[0, -b.angle, 0]}>
          <Text position={[1.3, 0, 0.045]} fontSize={0.21} color="#2a1a0e" anchorX="center" anchorY="middle" maxWidth={2.1}>
            {b.label}
          </Text>
          <Text position={[1.3, 0, -0.045]} rotation={[0, Math.PI, 0]} fontSize={0.21} color="#2a1a0e" anchorX="center" anchorY="middle" maxWidth={2.1}>
            {b.label}
          </Text>
        </group>
      ))}
      <Collider position={[0, 1, 0]} size={[0.5, 2, 0.5]} />
    </group>
  )
}
