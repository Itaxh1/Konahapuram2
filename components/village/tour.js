// The guide's tours: a small road graph, routing along it, and the state the guide, the player
// and the HUD share while a tour runs.

// ---------- road graph (matches PATHS in village-scene.jsx; the plaza ring has radius 16 to 20) ----------
const R = 18
const D = R * Math.SQRT1_2
const NODES = {
  gate: [0, -92],
  forge: [0, -61],
  south: [0, -50],
  r0: [0, -R],
  r1: [D, -D],
  r2: [R, 0],
  r3: [D, D],
  r4: [0, R],
  r5: [-D, D],
  r6: [-R, 0],
  r7: [-D, -D],
  north: [0, 38],
  market: [0, 50],
  east: [42.5, 0],
  west: [-38, 0],
  tiger: [23.5, -23.5],
  osu: [42.5, -50],
  pagoda: [-42, -50],
  agro: [42.5, 50],
  omi: [-42.5, 50],
}
const EDGES = [
  ["gate", "forge"],
  ["forge", "south"],
  ["south", "r0"],
  ["r0", "r1"],
  ["r1", "r2"],
  ["r2", "r3"],
  ["r3", "r4"],
  ["r4", "r5"],
  ["r5", "r6"],
  ["r6", "r7"],
  ["r7", "r0"],
  ["r1", "tiger"],
  ["r2", "east"],
  ["r6", "west"],
  ["r4", "north"],
  ["north", "market"],
  ["market", "agro"],
  ["market", "omi"],
  ["south", "osu"],
  ["south", "pagoda"],
]

// where the guide brings you for each place: a road node, the spot to stop on, and what to face
export const DESTINATIONS = {
  konohaVillage: { node: "r0", stop: [0, -12.5], face: [0, 0], blurb: "About me" },
  hiringbae: { node: "east", stop: [42.5, 0], face: [50, 0], blurb: "Co-Founder · building Oz" },
  omi: { node: "omi", stop: [-42.5, 50], face: [-50, 50], blurb: "Product AI Engineer Intern" },
  atigercub: { node: "tiger", stop: [23.5, -23.5], face: [28, -28], blurb: "Backend Developer · Kintact" },
  oregonState: { node: "osu", stop: [42.5, -50], face: [50, -50], blurb: "Web Developer" },
  agrosperity: { node: "agro", stop: [42.5, 50], face: [50, 50], blurb: "Founding Engineer" },
  projects: { node: "north", stop: [0, 40.5], face: [0, 50], blurb: "Things I've built" },
  skills: { node: "forge", stop: [3.6, -61], face: [12, -61], blurb: "What I work with" },
  education: { node: "pagoda", stop: [-42, -50], face: [-50, -50], blurb: "Oregon State · degrees" },
  certifications: { node: "west", stop: [-38, 0], face: [-50, 0], blurb: "Certificates" },
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

function closestOnSegment(p, a, b) {
  const abx = b[0] - a[0]
  const abz = b[1] - a[1]
  const len2 = abx * abx + abz * abz || 1
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * abz) / len2))
  return [a[0] + abx * t, a[1] + abz * t]
}

// shortest route from any point to a destination, following the roads
export function planRoute(from, targetId) {
  const dest = DESTINATIONS[targetId]
  if (!dest) return null

  // join the road network at the nearest point on any road
  let best = null
  for (const [a, b] of EDGES) {
    const q = closestOnSegment(from, NODES[a], NODES[b])
    const d = dist(from, q)
    if (!best || d < best.d) best = { a, b, q, d }
  }

  // Dijkstra from that point, over the graph
  const adj = {}
  for (const [a, b] of EDGES) {
    const w = dist(NODES[a], NODES[b])
    ;(adj[a] ||= []).push([b, w])
    ;(adj[b] ||= []).push([a, w])
  }
  const cost = { [best.a]: dist(best.q, NODES[best.a]), [best.b]: dist(best.q, NODES[best.b]) }
  const prev = {}
  const done = new Set()
  for (;;) {
    let u = null
    for (const k of Object.keys(cost)) if (!done.has(k) && (u === null || cost[k] < cost[u])) u = k
    if (u === null || u === dest.node) break
    done.add(u)
    for (const [v, w] of adj[u] || []) {
      const c = cost[u] + w
      if (cost[v] === undefined || c < cost[v]) {
        cost[v] = c
        prev[v] = u
      }
    }
  }
  const chain = []
  for (let n = dest.node; n !== undefined; n = prev[n]) chain.unshift(n)

  const raw = [from, best.q, ...chain.map((n) => NODES[n]), dest.stop]
  // drop points that double back or sit on top of each other
  const points = []
  for (const p of raw) {
    const last = points[points.length - 1]
    if (!last || dist(last, p) > 0.4) points.push([p[0], p[1]])
  }
  // if joining the road means walking backwards along it, skip the join point
  if (points.length > 2) {
    const [p0, p1, p2] = points
    const ax = p1[0] - p0[0]
    const az = p1[1] - p0[1]
    const bx = p2[0] - p1[0]
    const bz = p2[1] - p1[1]
    if (ax * bx + az * bz < 0 && dist(p0, p1) < 3) points.splice(1, 1)
  }
  return points
}

// ---------- shared state ----------
export const tour = {
  status: "idle", // "idle" | "leading" | "arrived"
  target: null,
  points: [],
  cum: [],
  total: 0,
  guideS: 0, // how far along the route the guide is
  playerS: 0, // how far along the route the player is
  guideDone: false,
  skip: false,
  id: 0, // bumps for every new tour, so the guide and player can reset
}

// where the guide and the player are, for distance checks
export const guidePos = { x: 2.4, z: -84.6 }
export const playerPos = { x: 0, z: -88 }

export const GUIDE_NAME = "Hana"
export const LEAD = 3.2 // how far ahead of you the guide walks

const listeners = new Set()
let snapshot = { status: "idle", target: null, id: 0 }
function emit() {
  snapshot = { status: tour.status, target: tour.target, id: tour.id }
  for (const fn of listeners) fn()
}
export function subscribeTour(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function getTourSnapshot() {
  return snapshot
}

export function startTour(targetId) {
  const points = planRoute([playerPos.x, playerPos.z], targetId)
  if (!points || points.length < 2) return false
  const cum = [0]
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + dist(points[i - 1], points[i]))
  Object.assign(tour, {
    status: "leading",
    target: targetId,
    points,
    cum,
    total: cum[cum.length - 1],
    guideS: 0,
    playerS: 0,
    guideDone: false,
    skip: false,
    id: tour.id + 1,
  })
  emit()
  return true
}

export function stopTour() {
  if (tour.status === "idle") return
  tour.status = "idle"
  tour.skip = false
  emit()
}

export function arriveTour() {
  tour.status = "arrived"
  emit()
}

export function skipTour() {
  if (tour.status === "leading") tour.skip = true
}

// position and direction at a distance s along the current route
export function routeAt(s, out = { x: 0, z: 0, dx: 0, dz: 1 }) {
  const { points, cum, total } = tour
  if (points.length < 2) return out
  const t = Math.max(0, Math.min(total, s))
  let i = 1
  while (i < cum.length - 1 && cum[i] < t) i++
  const a = points[i - 1]
  const b = points[i]
  const seg = cum[i] - cum[i - 1] || 1
  const f = (t - cum[i - 1]) / seg
  out.x = a[0] + (b[0] - a[0]) * f
  out.z = a[1] + (b[1] - a[1]) * f
  out.dx = (b[0] - a[0]) / seg
  out.dz = (b[1] - a[1]) / seg
  return out
}

// shortest signed difference between two angles
export function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}
