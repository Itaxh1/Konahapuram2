// Where the player is: out in the village, or inside one of its buildings.
// Every building has a room, built far outside the village (x 5000 and up) so the two never
// overlap. Going in or out teleports the player behind a quick fade, the same way skipping a
// tour does, and the village stops drawing while you're inside.

import { DESTINATIONS } from "./tour"

const ROOM_X = 5000
const GAP = 120

/** Each room: size in metres (w across, d deep, h tall) and its look. */
const SPECS = {
  konohaVillage: { theme: "hall", w: 20, d: 18, h: 7.5, title: "Summary Hall", board: 6.4, boardX: -5.4 },
  hiringbae: { theme: "studio", w: 14, d: 12, h: 4.8, accent: "#6a45c4", title: "HiringBae" },
  omi: { theme: "studio", w: 14, d: 12, h: 4.8, accent: "#3b3b40", title: "Omi" },
  atigercub: { theme: "studio", w: 14, d: 12, h: 4.8, accent: "#e0892f", title: "A Tiger Cub" },
  oregonState: { theme: "studio", w: 14, d: 12, h: 4.8, accent: "#d73f09", title: "Oregon State" },
  agrosperity: { theme: "studio", w: 14, d: 12, h: 4.8, accent: "#4d8a3c", title: "Agrosperity" },
  education: { theme: "library", w: 15, d: 13, h: 6, title: "Education Pagoda" },
  skills: { theme: "forge", w: 15, d: 13, h: 6, title: "Skill Forge" },
  projects: { theme: "workshop", w: 17, d: 13, h: 5.4, title: "Projects Workshop" },
  certifications: { theme: "shrine", w: 13, d: 12, h: 5.6, title: "Certification Shrine" },
}

export const ROOMS = Object.fromEntries(
  Object.entries(SPECS).map(([id, spec], i) => {
    const x = ROOM_X + i * GAP
    const z = 0
    return [
      id,
      {
        id,
        ...spec,
        x,
        z,
        // you come in through the door in the near (-z) wall, facing in
        spawn: { x, z: z - spec.d / 2 + 3.6, heading: 0 },
        door: { x, z: z - spec.d / 2 + 0.6 },
        // the story board stands against the far wall (or out from it), and you read it from just in front
        board: z + spec.d / 2 - (spec.board ?? 0.14),
        boardX: spec.boardX ?? 0,
        focus: { x: x + (spec.boardX ?? 0), z: z + spec.d / 2 - (spec.board ?? 0.14) - 2.4 },
      },
    ]
  }),
)

export const place = {
  inside: null,
  /** a pending jump for the player, taken on its next frame */
  teleport: null,
}

const listeners = new Set()
let snapshot = { inside: null }
function emit() {
  snapshot = { inside: place.inside }
  listeners.forEach((fn) => fn())
}
export function subscribeRoom(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const getRoomSnapshot = () => snapshot

export function enterRoom(id) {
  const room = ROOMS[id]
  if (!room) return false
  place.inside = id
  place.teleport = { ...room.spawn }
  emit()
  return true
}

/** Back out of the door, onto the path in front of the building, facing away from it. */
export function leaveRoom() {
  const id = place.inside
  if (!id) return
  const dest = DESTINATIONS[id]
  place.inside = null
  if (dest) {
    const [sx, sz] = dest.stop
    const [fx, fz] = dest.face
    place.teleport = { x: sx, z: sz, heading: Math.atan2(sx - fx, sz - fz) }
  }
  emit()
}

/** The room you're in, for the camera to stay inside its walls. */
export function currentRoom() {
  return place.inside ? ROOMS[place.inside] : null
}

// ---------- secrets: small things to find, in rooms and around the village ----------

const secretListeners = new Set()
/** tell the page a secret was found: it shows the message, and the scene can react */
export function revealSecret(secret) {
  secretListeners.forEach((fn) => fn(secret))
}
export function onSecret(fn) {
  secretListeners.add(fn)
  return () => secretListeners.delete(fn)
}

/** the player's bow (G), in performance.now() seconds; villagers nearby bow back */
export const emote = { bowAt: -1e9 }

/** things you do rather than find (jumping a lot, bowing to someone): the page counts them as secrets */
const achieveListeners = new Set()
export function achieve(id) {
  achieveListeners.forEach((fn) => fn(id))
}
export function onAchieve(fn) {
  achieveListeners.add(fn)
  return () => achieveListeners.delete(fn)
}

