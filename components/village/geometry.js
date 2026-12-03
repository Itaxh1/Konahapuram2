import * as THREE from "three"

const cache = new Map()

/**
 * A Japanese hip roof with concave slopes and upturned corners.
 *
 * The roof is a ring of points around a rectangle that shrinks as it rises. Height follows
 * v^sag, so the slope is shallow at the eaves and steep near the ridge, which gives the
 * curved profile. Corners are lifted near the eaves. A short fascia drops below the eave line
 * so the roof edge has thickness.
 *
 * width runs along x, depth along z. ridge is the fraction of the width left at the top
 * (0 gives a pyramid, as on pagoda tiers); ridgeDepth is the same for the depth.
 */
export function roofGeometry({
  width,
  depth,
  height,
  ridge = 0.5,
  ridgeDepth = 0.02,
  sag = 1.8,
  lift = 0.5,
  fascia = 0.25,
  segU = 10,
  segV = 8,
  tile = 1.6,
}) {
  const key = JSON.stringify(arguments[0])
  if (cache.has(key)) return cache.get(key)

  const perSide = segU
  const ringCount = perSide * 4
  const positions = []
  const uvs = []
  const indices = []

  const corners = (hx, hz) => [
    [-hx, -hz],
    [hx, -hz],
    [hx, hz],
    [-hx, hz],
  ]

  const ringPoint = (hx, hz, i) => {
    const side = Math.floor(i / perSide) % 4
    const t = (i % perSide) / perSide
    const c = corners(hx, hz)
    const a = c[side]
    const b = c[(side + 1) % 4]
    const dist = Math.min(t, 1 - t)
    const cornerWeight = Math.pow(Math.max(0, 1 - dist / 0.32), 2)
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, cornerWeight]
  }

  // perimeter length along the eave, for u texture coordinates
  const sideLen = [width, depth, width, depth]
  const uAt = (i) => {
    const side = Math.floor(i / perSide)
    const t = (i % perSide) / perSide
    let u = 0
    for (let k = 0; k < side; k++) u += sideLen[k % 4]
    return (u + sideLen[side % 4] * t) / tile
  }

  const slope = Math.hypot(height, Math.max(width, depth) / 2)
  // rows: 0 is the bottom of the fascia, 1..segV+1 run from the eave (v = 0) to the ridge (v = 1)
  const rows = segV + 2
  for (let row = 0; row < rows; row++) {
    const v = row === 0 ? 0 : (row - 1) / segV
    const hx = (width / 2) * (1 - v) + ((width / 2) * ridge) * v
    const hz = (depth / 2) * (1 - v) + ((depth / 2) * ridgeDepth) * v
    for (let i = 0; i <= ringCount; i++) {
      const [x, z, cw] = ringPoint(hx, hz, i % ringCount)
      let y = height * Math.pow(v, sag) + lift * cw * Math.pow(1 - v, 2)
      if (row === 0) y -= fascia
      positions.push(x, y, z)
      uvs.push(uAt(i), row === 0 ? -fascia / tile : (v * slope) / tile)
    }
  }

  const stride = ringCount + 1
  for (let row = 0; row < rows - 1; row++) {
    for (let i = 0; i < ringCount; i++) {
      const a = row * stride + i
      const b = a + 1
      const c = a + stride
      const d = c + 1
      // wound so normals face out and up
      indices.push(a, c, b, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  cache.set(key, geo)
  return geo
}

/**
 * The round end tiles (abumi-gawara) where each channel of kawara meets the eave, for a roof made
 * by roofGeometry with the same options. They follow the eave line, corners and all, and face out.
 * One merged mesh per roof; uvs point at the crest of a tile channel so they take the roof's colour.
 */
export function eaveTilesGeometry(opts) {
  const key = `eave:${JSON.stringify(opts)}`
  if (cache.has(key)) return cache.get(key)
  const { width, depth, lift = 0.5, segU = 10, tile = 1.6 } = opts
  // one end per channel: the tile texture has 8 channels across each tile
  const spacing = tile / 8
  const radius = spacing * 0.44
  const disc = new THREE.CylinderGeometry(radius, radius, 0.08, 8, 1, false)
  disc.rotateX(Math.PI / 2)
  const tp = disc.attributes.position.array
  const tn = disc.attributes.normal.array
  const ti = disc.index.array
  const sides = [
    { a: [-width / 2, -depth / 2], b: [width / 2, -depth / 2], out: [0, -1] },
    { a: [width / 2, -depth / 2], b: [width / 2, depth / 2], out: [1, 0] },
    { a: [width / 2, depth / 2], b: [-width / 2, depth / 2], out: [0, 1] },
    { a: [-width / 2, depth / 2], b: [-width / 2, -depth / 2], out: [-1, 0] },
  ]
  // the eave's lift, sampled like the roof mesh: exact at its ring vertices, straight between them
  const liftAt = (t) => {
    const at = (q) => {
      const d = Math.min(q, 1 - q)
      return lift * Math.pow(Math.max(0, 1 - d / 0.32), 2)
    }
    const f = t * segU
    const i = Math.min(segU - 1, Math.floor(f))
    return at(i / segU) + (at((i + 1) / segU) - at(i / segU)) * (f - i)
  }
  const positions = []
  const normals = []
  const indices = []
  for (const { a, b, out } of sides) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.floor(len / spacing)
    // rotation about y that turns the disc's +z face to point outward
    const ang = Math.atan2(out[0], out[1])
    const cos = Math.cos(ang)
    const sin = Math.sin(ang)
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n
      const x = a[0] + (b[0] - a[0]) * t + out[0] * 0.02
      const z = a[1] + (b[1] - a[1]) * t + out[1] * 0.02
      const y = liftAt(t) - radius * 0.35
      const base = positions.length / 3
      for (let v = 0; v < tp.length; v += 3) {
        const px = tp[v]
        const pz = tp[v + 2]
        positions.push(x + px * cos + pz * sin, y + tp[v + 1], z - px * sin + pz * cos)
        normals.push(tn[v] * cos + tn[v + 2] * sin, tn[v + 1], -tn[v] * sin + tn[v + 2] * cos)
      }
      for (const idx of ti) indices.push(base + idx)
    }
  }
  disc.dispose()
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3))
  // every vertex samples the lit crest of a channel
  const uv = new Float32Array((positions.length / 3) * 2)
  for (let i = 0; i < uv.length; i += 2) {
    uv[i] = 0.055
    uv[i + 1] = 0.3
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2))
  geo.setIndex(indices)
  cache.set(key, geo)
  return geo
}

/** A curved timber beam (the kasagi on a torii): a box bent upward toward both ends. */
export function curvedBeamGeometry({ length, height, depth, curve = 0.6, segments = 24 }) {
  const key = `beam:${length}:${height}:${depth}:${curve}:${segments}`
  if (cache.has(key)) return cache.get(key)
  const geo = new THREE.BoxGeometry(length, height, depth, segments, 1, 1)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const t = (2 * x) / length
    pos.setY(i, pos.getY(i) + curve * Math.pow(Math.abs(t), 2.4))
  }
  geo.computeVertexNormals()
  cache.set(key, geo)
  return geo
}

/** A rope (shimenawa, lantern strings) hanging between two points with a little sag. */
export function sagCurve(a, b, sag) {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5)
  mid.y -= sag
  return new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone())
}

/** A rock: an icosahedron with its vertices pushed in and out, seeded for a stable shape. */
export function rockGeometry(seed = 1, detail = 1) {
  const key = `rock:${seed}:${detail}`
  if (cache.has(key)) return cache.get(key)
  const geo = new THREE.IcosahedronGeometry(1, detail)
  const pos = geo.attributes.position
  let s = seed * 9301 + 49297
  const rand = () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
  // keep shared vertices together so the surface doesn't split
  const offsets = new Map()
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`
    if (!offsets.has(k)) offsets.set(k, 0.75 + rand() * 0.45)
    const f = offsets.get(k)
    pos.setXYZ(i, pos.getX(i) * f, pos.getY(i) * f * 0.8, pos.getZ(i) * f)
  }
  geo.computeVertexNormals()
  cache.set(key, geo)
  return geo
}
