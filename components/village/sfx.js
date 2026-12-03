// Small sounds, made on the fly with Web Audio (no files): a chime when you find a secret, a soft
// whoosh when you travel, a wooden slide for doors, a gong, and fireworks. Quiet by design, only
// ever in answer to something you did, and off with one click (remembered on this device).

let ctx = null
let master = null
let muted = typeof window !== "undefined" && window.localStorage?.getItem("village-sound") === "off"
const listeners = new Set()

function audio() {
  if (muted || typeof window === "undefined") return null
  prepareSound()
  if (!ctx) return null
  if (ctx.state === "suspended") ctx.resume()
  return ctx
}

/** Sets up the audio behind the loading screen: the first sound would otherwise stall a frame. */
export function prepareSound() {
  if (muted || typeof window === "undefined" || ctx) return
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  // it starts suspended until the first click or key, which audio() resumes
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = 0.32
  master.connect(ctx.destination)
}

export const isMuted = () => muted
export function setMuted(value) {
  muted = value
  try {
    window.localStorage.setItem("village-sound", value ? "off" : "on")
  } catch {}
  listeners.forEach((fn) => fn())
}
export function subscribeSound(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function tone(freq, { at = 0, dur = 1, gain = 0.2, type = "sine", glide, pan = 0 } = {}) {
  const a = audio()
  if (!a) return
  const t = a.currentTime + at
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  const out = pan && a.createStereoPanner ? a.createStereoPanner() : null
  if (out) out.pan.value = pan
  o.connect(g).connect(out ?? master)
  if (out) out.connect(master)
  o.start(t)
  o.stop(t + dur + 0.05)
}

let noiseBuf = null
function noise({ at = 0, dur = 0.5, gain = 0.15, from = 400, to = 2400, q = 0.8, type = "bandpass", pan = 0 } = {}) {
  const a = audio()
  if (!a) return
  const t = a.currentTime + at
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const src = a.createBufferSource()
  src.buffer = noiseBuf
  const f = a.createBiquadFilter()
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(from, t)
  f.frequency.exponentialRampToValueAtTime(to, t + dur)
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.35)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  const out = pan && a.createStereoPanner ? a.createStereoPanner() : null
  if (out) out.pan.value = pan
  src.connect(f).connect(g).connect(out ?? master)
  if (out) out.connect(master)
  src.start(t, Math.random() * (2 - dur - 0.1))
  src.stop(t + dur + 0.05)
}

export const sfx = {
  /** a found secret: a little rising wind-chime */
  chime() {
    ;[880, 1174.7, 1568, 2093].forEach((f, i) => {
      tone(f, { at: i * 0.075, dur: 1.4, gain: 0.09 })
      tone(f * 2.01, { at: i * 0.075, dur: 0.6, gain: 0.02 })
    })
  },
  /** the iris closing: air rushing past */
  whoosh() {
    noise({ dur: 0.55, gain: 0.12, from: 300, to: 2600, q: 0.7 })
  },
  /** a paper door sliding in its wooden track */
  door() {
    noise({ dur: 0.38, gain: 0.08, from: 900, to: 500, q: 2.5 })
    tone(120, { at: 0.34, dur: 0.12, gain: 0.08, type: "triangle" })
  },
  gong() {
    ;[98, 147.5, 196.8, 263].forEach((f, i) => tone(f, { dur: 4.5 - i * 0.6, gain: 0.16 / (i + 1), type: "sine" }))
    tone(99.4, { dur: 4, gain: 0.08 })
  },
  /** a shrine bell: bright, with the odd overtones real bells have */
  bell() {
    ;[1046.5, 1046.5 * 2.76, 1046.5 * 5.4].forEach((f, i) => tone(f, { dur: 2.6 - i * 0.7, gain: 0.1 / (i + 1) }))
    tone(1050, { at: 0.42, dur: 2, gain: 0.06 })
  },
  /** the forge fire roaring up */
  fire() {
    noise({ dur: 1.6, gain: 0.16, from: 180, to: 700, q: 0.5, type: "lowpass" })
  },
  /** a footstep: soft earth outside, a hollow knock on wooden floors inside */
  step(inside, run = 0) {
    const v = 0.8 + Math.random() * 0.4
    if (inside) {
      tone(150 + Math.random() * 40, { dur: 0.07, gain: 0.03 * v * (1 + run * 0.5), type: "triangle" })
      noise({ dur: 0.05, gain: 0.012 * v, from: 2400, to: 1600, q: 1.2 })
    } else {
      noise({ dur: 0.09, gain: 0.03 * v * (1 + run * 0.6), from: 1100 + Math.random() * 300, to: 600, q: 0.9 })
    }
  },
  /** a shuriken leaving your hand: a thin whistle */
  throwStar() {
    noise({ dur: 0.22, gain: 0.05, from: 2600, to: 5200, q: 3 })
    tone(1800, { dur: 0.18, gain: 0.012, glide: 2600 })
  },
  /** the spiral orb gathering: a rising whir */
  orbCharge() {
    tone(120, { dur: 0.6, gain: 0.07, glide: 480, type: "sawtooth" })
    noise({ dur: 0.6, gain: 0.06, from: 300, to: 2000, q: 4 })
  },
  orbBoom() {
    tone(90, { dur: 0.9, gain: 0.25, glide: 35 })
    noise({ dur: 1.1, gain: 0.14, from: 1800, to: 200, q: 0.5, type: "lowpass" })
  },
  /** lightning crackling in your palm */
  zap() {
    for (let i = 0; i < 9; i++) noise({ at: i * 0.07 + Math.random() * 0.03, dur: 0.05, gain: 0.05, from: 5000, to: 2500, q: 0.7, type: "highpass" })
    tone(60, { dur: 0.7, gain: 0.05, type: "sawtooth" })
  },
  /** something struck */
  hit() {
    tone(160, { dur: 0.12, gain: 0.12, glide: 70, type: "triangle" })
    noise({ dur: 0.1, gain: 0.07, from: 1500, to: 600, q: 0.8 })
  },
  /** air rushing past in a flip */
  flip() {
    noise({ dur: 0.32, gain: 0.05, from: 500, to: 1800, q: 0.9 })
  },
  land(inside) {
    if (inside) tone(110, { dur: 0.12, gain: 0.06, type: "triangle" })
    noise({ dur: 0.14, gain: 0.05, from: 800, to: 300, q: 0.7 })
  },
  /** one firework: a rising whistle, a thump and a crackle */
  firework(at = 0) {
    tone(600, { at, dur: 0.5, gain: 0.025, glide: 1800, type: "triangle" })
    tone(70, { at: at + 0.5, dur: 0.6, gain: 0.22, glide: 40 })
    noise({ at: at + 0.52, dur: 0.9, gain: 0.07, from: 3000, to: 900, q: 0.4, type: "highpass" })
  },
}

// ---------- ambience: birds by day, crickets and the odd owl at night, quiet indoors ----------
// It only starts once a sound has already been played in answer to you, so it never autoplays.

const amb = { day: true, inside: false, on: false, timer: 0 }

function chirp() {
  const pan = Math.random() * 1.6 - 0.8
  const base = 2400 + Math.random() * 1400
  const n = 2 + Math.floor(Math.random() * 4)
  for (let i = 0; i < n; i++) tone(base, { at: i * 0.09, dur: 0.07, gain: 0.012, glide: base * (1.25 + Math.random() * 0.3), pan })
}
function crickets() {
  const pan = Math.random() * 1.4 - 0.7
  const f = 4300 + Math.random() * 500
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) tone(f, { at: k * 0.32 + i * 0.045, dur: 0.03, gain: 0.006, pan })
}
function owl() {
  tone(390, { dur: 0.35, gain: 0.02, glide: 340, pan: -0.5 })
  tone(380, { at: 0.55, dur: 0.6, gain: 0.018, glide: 330, pan: -0.5 })
}
function tick() {
  if (!amb.on || muted || !ctx || ctx.state !== "running" || amb.inside) return
  const r = Math.random()
  if (amb.day) r < 0.35 && chirp()
  else if (r < 0.03) owl()
  else if (r < 0.75) crickets()
}

/** what to play around you; pass on = false when the village is hidden */
export function setAmbience({ day, inside, on }) {
  amb.day = day
  amb.inside = inside
  amb.on = on
  if (typeof window === "undefined") return
  if (on && !amb.timer) amb.timer = window.setInterval(tick, 900)
  if (!on && amb.timer) {
    window.clearInterval(amb.timer)
    amb.timer = 0
  }
}
