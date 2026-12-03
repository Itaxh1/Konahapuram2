// Ninja arts, learned from scrolls. Five of the buildings keep a scroll inside; read one (E) and
// you learn its art for good (remembered on this device). The scene throws, hits and lights things
// up; this module is the shared state between the page, the player and the scene.

import { ROOMS } from "./interior-state"

/** Each art: where its scroll is (room, x, z from the room's centre), its key, and what it does. */
export const ARTS = {
  shuriken: {
    name: "Shuriken",
    key: "1",
    room: "skills",
    at: [1.8, -1.2],
    cooldown: 0.28,
    how: "Press 1 to throw a shuriken. Try the straw dummies at the training ground.",
  },
  orb: {
    name: "Spiral Orb",
    key: "2",
    room: "education",
    at: [-2.4, -1.8],
    cooldown: 1.2,
    how: "Press 2: gather a spinning orb of wind in your palms and send it flying.",
  },
  palm: {
    name: "Thunder Palm",
    key: "3",
    room: "certifications",
    at: [0, 1.2],
    cooldown: 1.4,
    how: "Press 3: lightning gathers in your hand and you dash forward with it.",
  },
  sight: {
    name: "True Sight",
    key: "4",
    room: "konohaVillage",
    at: [0, 2.6],
    cooldown: 0.3,
    how: "Press 4 to open your eyes: walls turn to glass, and every building shows what's inside.",
  },
  step: {
    name: "Cloud Step",
    key: "Space ×2",
    room: "projects",
    at: [-3.0, -2.0],
    cooldown: 0,
    how: "Press Space again in the air for a second jump, with a front flip.",
  },
}

export const ART_IDS = Object.keys(ARTS)

/** where each scroll stands, in world coordinates */
export const SCROLLS = ART_IDS.map((id) => {
  const a = ARTS[id]
  const room = ROOMS[a.room]
  return { id, room: a.room, x: room.x + a.at[0], z: room.z + a.at[1] }
})

// ---------- what you've learned, and whether True Sight is open ----------

const KEY = "village-arts"
let learned = []
try {
  if (typeof window !== "undefined") learned = JSON.parse(window.localStorage.getItem(KEY) || "[]").filter((id) => ARTS[id])
} catch {}
let snapshot = { learned, sight: false }
const listeners = new Set()
function emit(next) {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((fn) => fn())
}
export const subscribeArts = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export const getArts = () => snapshot
const SERVER = { learned: [], sight: false }
export const getServerArts = () => SERVER

export const knows = (id) => snapshot.learned.includes(id)

/** read a scroll: returns true the first time */
export function learn(id) {
  if (!ARTS[id] || knows(id)) return false
  const next = [...snapshot.learned, id]
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {}
  emit({ learned: next })
  return true
}

export function setSight(on) {
  emit({ sight: on })
}

// ---------- the player, as the scene sees it (set every frame by the player) ----------

export const actor = { x: 0, y: 0, z: 0, heading: 0, hand: null } // hand: the hero model's right-hand bone, once loaded

/** Camera shake from big hits, in metres; the player's camera fades it out. None for reduced motion. */
export const camShake = { v: 0 }
const calm = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
export function shake(v) {
  if (!calm) camShake.v = Math.max(camShake.v, v)
}

/** things that can be hit: villagers and dummies register themselves, with live positions */
export const targets = new Map()

// casts waiting for the scene to play them, and the player's pose for each
export const pending = []
export const pose = {
  kind: null,
  at: -1e9,
  dashUntil: -1e9,
  hurtAt: -1e9,
  hurtDir: null,
}
const lastCast = {}

/** use an art: false if you haven't learned it yet, or it's still cooling down */
export function cast(id) {
  if (!knows(id) || performance.now() / 1000 < vitals.downUntil) return false
  if (id === "sight") {
    setSight(!snapshot.sight)
    return true
  }
  const now = performance.now() / 1000
  if (now - (lastCast[id] ?? -1e9) < ARTS[id].cooldown) return false
  lastCast[id] = now
  pose.kind = id
  pose.at = now
  if (id === "palm") pose.dashUntil = now + 0.55
  pending.push({ id, at: now })
  return true
}

// ---------- your health, for fights with the bandits ----------

export const CAMP = { x: -30, z: 70 }
export const vitals = { hp: 5, max: 5, combatUntil: -1e9, downUntil: -1e9 }
let vitalsSnap = { hp: 5, max: 5, combat: false, down: false }
const vitalListeners = new Set()
function emitVitals() {
  const now = performance.now() / 1000
  vitalsSnap = {
    hp: vitals.hp,
    max: vitals.max,
    combat: now < vitals.combatUntil,
    down: now < vitals.downUntil,
  }
  vitalListeners.forEach((fn) => fn())
}
export const subscribeVitals = (fn) => {
  vitalListeners.add(fn)
  return () => vitalListeners.delete(fn)
}
export const getVitals = () => vitalsSnap
const SERVER_VITALS = { hp: 5, max: 5, combat: false, down: false }
export const getServerVitals = () => SERVER_VITALS

/** a fight is on: keep the health bar up for a while */
export function inCombat() {
  const now = performance.now() / 1000
  const was = now < vitals.combatUntil
  vitals.combatUntil = now + 6
  if (!was) emitVitals()
}

const downListeners = new Set()
export const onDowned = (fn) => {
  downListeners.add(fn)
  return () => downListeners.delete(fn)
}

/** a bandit's blade connects: lose health, get knocked back; at zero you're down for a moment */
export function hurtPlayer(dmg, dir) {
  const now = performance.now() / 1000
  // a moment's grace after each hit, so two blades can't land at once
  if (now < vitals.downUntil || now - pose.hurtAt < 0.9) return
  vitals.hp = Math.max(0, vitals.hp - dmg)
  pose.hurtAt = now
  pose.hurtDir = dir
  inCombat()
  if (vitals.hp === 0) {
    vitals.downUntil = now + 2.6
    downListeners.forEach((fn) => fn())
  }
  emitVitals()
}

/** back on your feet, rested */
export function restore() {
  vitals.hp = vitals.max
  vitals.downUntil = -1e9
  emitVitals()
}

// the katana is yours from the start: R to slash
const SLASH_COOLDOWN = 0.42
let lastSlash = -1e9
export function slash() {
  const now = performance.now() / 1000
  if (now < vitals.downUntil || now - lastSlash < SLASH_COOLDOWN) return false
  lastSlash = now
  pose.kind = "sword"
  pose.at = now
  pending.push({ id: "sword", at: now })
  return true
}

/** call now and then: lets the health bar drop once a fight has been over for a while */
export function tickVitals() {
  const now = performance.now() / 1000
  if (now < vitals.combatUntil !== vitalsSnap.combat || now < vitals.downUntil !== vitalsSnap.down) emitVitals()
}
