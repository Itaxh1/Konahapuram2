import * as THREE from "three"

// Procedural canvas textures, so the village needs no image files.
// Most textures are near-neutral and get their colour from the material,
// which lets one texture serve several woods, stones or roof finishes.
// Surfaces that catch light get a normal map built from a height field drawn alongside the colour.

// Texture detail, fixed at load:
//   2: desktop. 2048 maps where they count (paths, plaza) and normal maps everywhere, painted
//      at full size behind the loading screen (anything first needed later is painted at medium
//      size first and sharpened in idle time)
//   1: "?quality=medium". 1024 maps
//   0: phones and "?quality=low". Small maps and no ground normal maps, well inside mobile GPU memory
export const IS_PHONE =
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(pointer: coarse)").matches &&
  Math.min(window.screen.width, window.screen.height) < 900

export const TEX_TIER = (() => {
  if (typeof window === "undefined") return 1
  const forced = { high: 2, medium: 1, low: 0 }[new URLSearchParams(window.location.search).get("quality")]
  if (forced !== undefined) return forced
  return IS_PHONE ? 0 : 2
})()

// pick a size for the current tier
const px = (high, medium = high / 2, low = medium / 2) => [low, medium, high][TEX_TIER]

// The detailed maps take seconds to paint. While the loading screen is up they're painted at full
// size only, in back-to-back slices; after that, the medium size now and the full size later, a
// slice at a time while the browser is idle, then swapped in.
// Gives [size to paint now, size to paint later or 0].
const sizes = (high, medium = high / 2, low = medium / 2) => (TEX_TIER === 2 && high !== medium ? [medium, high] : [px(high, medium, low), 0])

const cache = new Map()

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}

function canvas(w, h = w) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  // kept in CPU memory: most textures read their pixels back, which is slow from a GPU canvas
  c.getContext("2d", { willReadFrequently: true })
  return c
}

// a one-pixel canvas of one colour
function flat(fill) {
  const c = canvas(1)
  const g = c.getContext("2d")
  g.fillStyle = fill
  g.fillRect(0, 0, 1, 1)
  return c
}

// Painters are generators that yield every few milliseconds of work. This runs one to the end now.
function finish(it) {
  for (;;) {
    const step = it.next()
    if (step.done) return step.value
  }
}

const detailJobs = []
let detailStarted = false
let detailRunning = false

function paintLater(job) {
  detailJobs.push(job)
  if (detailStarted) runDetail()
}

const detailWaiters = []
// while the loading screen is up nothing is watching the frame rate, so paint in long back-to-back
// slices; after that, only in idle time
let detailUrgent = false

/**
 * Start painting the full-size maps. Safe to call twice. Resolves once they're all painted.
 * `urgent` (behind the loading screen) paints flat out until then; otherwise it paints in idle time.
 */
export function startTextureDetail({ urgent = false } = {}) {
  detailStarted = true
  if (urgent) detailUrgent = true
  runDetail()
  return new Promise((resolve) => {
    if (!detailRunning && !detailJobs.length) resolve()
    else detailWaiters.push(resolve)
  }).then(() => {
    early = false
  })
}

// true until the loading screen's painting is done: until then maps are painted at full size only
let early = true

function runDetail() {
  if (detailRunning || !detailJobs.length) return
  detailRunning = true
  // Safari has no requestIdleCallback; short timed slices instead
  const idle = (fn) => {
    if (detailUrgent) setTimeout(() => fn(null), 0)
    else if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 250 })
    else setTimeout(() => fn(null), 24)
  }
  const slice = (deadline) => {
    const budget = detailUrgent ? 40 : Math.min(12, Math.max(5, deadline ? deadline.timeRemaining() : 0))
    const end = performance.now() + budget
    while (detailJobs.length && performance.now() < end) {
      if (detailJobs[0].next().done) detailJobs.shift()
    }
    if (detailJobs.length) idle(slice)
    else {
      detailRunning = false
      detailUrgent = false
      detailWaiters.splice(0).forEach((fn) => fn())
    }
  }
  idle(slice)
}

// a texture and its repeat clones, which share one image
const families = new Map()

function family(base) {
  if (!families.has(base)) families.set(base, [base])
  return families.get(base)
}

// WebGL texture storage can't change size, so every texture sharing the image is dropped from the
// GPU and uploaded again at the new size on its next use.
function swapImage(base, image) {
  base.image = image
  for (const t of family(base)) {
    t.dispose()
    t.needsUpdate = true
  }
}

// Small seeded random generator so textures look the same on every load.
export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Draw at (x, y) and at the wrapped copies near the edges, so the texture tiles without seams.
function wrapped(w, h, x, y, margin, draw) {
  for (const dx of [-w, 0, w]) {
    for (const dy of [-h, 0, h]) {
      const X = x + dx
      const Y = y + dy
      if (X > -margin && X < w + margin && Y > -margin && Y < h + margin) draw(X, Y)
    }
  }
}

function toTexture(c, { repeat = [1, 1], color = true } = {}) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  // three clamps this to what the GPU supports; it is what keeps ground and paths sharp at grazing angles
  t.anisotropy = TEX_TIER === 0 ? 4 : 16
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

function withRepeat(key, base, repeat) {
  return cached(`${key}:${repeat[0]}x${repeat[1]}`, () => {
    const t = base.clone()
    t.repeat.set(repeat[0], repeat[1])
    t.needsUpdate = true
    family(base).push(t)
    return t
  })
}

function* blotches(g, w, h, r, count, minR, maxR, light, dark) {
  for (let i = 0; i < count; i++) {
    if (i % 8 === 7) yield
    const x = r() * w
    const y = r() * h
    const rad = minR + r() * (maxR - minR)
    const tone = r() > 0.5 ? light : dark
    wrapped(w, h, x, y, rad, (X, Y) => {
      const grd = g.createRadialGradient(X, Y, 0, X, Y, rad)
      grd.addColorStop(0, tone)
      grd.addColorStop(1, "rgba(0,0,0,0)")
      g.fillStyle = grd
      g.fillRect(X - rad, Y - rad, rad * 2, rad * 2)
    })
  }
}

// Many tiny squares, batched by tone into a few paths: fine grain without thousands of fill calls.
function speckle(g, w, h, r, count, size, tones) {
  const paths = tones.map(() => new Path2D())
  for (let i = 0; i < count; i++) {
    const p = paths[Math.floor(r() * tones.length)]
    const s = size * (0.5 + r())
    p.rect(r() * w, r() * h, s, s)
  }
  paths.forEach((p, i) => {
    g.fillStyle = tones[i]
    g.fill(p)
  })
}

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]

// hue in degrees, saturation and lightness 0..1, to [r, g, b] 0..255
function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l)
  const f = (n) => {
    const k = (n + h / 30) % 12
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255
  }
  return [f(0), f(8), f(4)]
}

/**
 * Draws many small marks (grains, blades, leaves, strands) straight into a canvas's pixels, which
 * is far faster than thousands of canvas path calls. Canvas sizes are powers of two, so wrapping
 * across the tile edges is a bit mask and every mark tiles seamlessly.
 */
class Raster {
  constructor(c) {
    this.c = c
    this.w = c.width
    this.h = c.height
    this.g = c.getContext("2d")
    this.img = this.g.getImageData(0, 0, this.w, this.h)
    this.d = this.img.data
  }

  // a filled, rotated ellipse with a one-pixel soft edge
  ellipse(cx, cy, rx, ry, rot, [r, g, b], a) {
    const { w, h, d } = this
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    const ext = Math.ceil(Math.max(rx, ry)) + 1
    const edge = Math.max(1, Math.min(rx, ry))
    for (let y = Math.floor(cy - ext); y <= cy + ext; y++) {
      const dy = y + 0.5 - cy
      const row = (y & (h - 1)) * w
      for (let x = Math.floor(cx - ext); x <= cx + ext; x++) {
        const dx = x + 0.5 - cx
        const u = (dx * cos + dy * sin) / rx
        const v = (dy * cos - dx * sin) / ry
        const q = u * u + v * v
        if (q >= 1) continue
        const cov = Math.min(1, (1 - Math.sqrt(q)) * edge) * a
        const i = (row + (x & (w - 1))) * 4
        d[i] += (r - d[i]) * cov
        d[i + 1] += (g - d[i + 1]) * cov
        d[i + 2] += (b - d[i + 2]) * cov
      }
    }
  }

  // a blade or strand from (x0, y0) to (x1, y1), tapering from width w0 to w1
  line(x0, y0, x1, y1, w0, w1, [r, g, b], a) {
    const { w, h, d } = this
    const vx = x1 - x0
    const vy = y1 - y0
    const len2 = vx * vx + vy * vy || 1
    const pad = Math.max(w0, w1) / 2 + 1
    for (let y = Math.floor(Math.min(y0, y1) - pad); y <= Math.max(y0, y1) + pad; y++) {
      const py = y + 0.5 - y0
      const row = (y & (h - 1)) * w
      for (let x = Math.floor(Math.min(x0, x1) - pad); x <= Math.max(x0, x1) + pad; x++) {
        const px = x + 0.5 - x0
        const t = Math.max(0, Math.min(1, (px * vx + py * vy) / len2))
        const ex = px - vx * t
        const ey = py - vy * t
        const cov = Math.min(1, Math.max(0, (w0 + (w1 - w0) * t) / 2 - Math.sqrt(ex * ex + ey * ey) + 0.5)) * a
        if (cov <= 0) continue
        const i = (row + (x & (w - 1))) * 4
        d[i] += (r - d[i]) * cov
        d[i + 1] += (g - d[i + 1]) * cov
        d[i + 2] += (b - d[i + 2]) * cov
      }
    }
  }

  // per-pixel brightness noise: grain at the scale of single texels
  *grain(rand, amount) {
    const d = this.d
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * amount
      d[i] += n
      d[i + 1] += n
      d[i + 2] += n
      if ((i & 0x7ffff) === 0) yield
    }
  }

  commit() {
    this.g.putImageData(this.img, 0, 0)
    return this.c
  }
}

/**
 * Turn a height field into a tangent-space normal map (+x along u, +y along v, as three expects
 * for flipped canvas textures). Height is read from the canvas's luminance, so a colour canvas can
 * double as its own height field.
 */
function* normalMap(hc, strength) {
  const w = hc.width
  const h = hc.height
  const src = hc.getContext("2d").getImageData(0, 0, w, h).data
  const height = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) height[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) / 255
  yield
  const c = canvas(w, h)
  const g = c.getContext("2d")
  const img = g.createImageData(w, h)
  const d = img.data
  // slopes are per texel, so scale them to keep the same look at every resolution
  const s = strength * (w / 512)
  for (let y = 0; y < h; y++) {
    if (y % 32 === 31) yield
    const r0 = (y === 0 ? h - 1 : y - 1) * w
    const r1 = y * w
    const r2 = (y === h - 1 ? 0 : y + 1) * w
    for (let x = 0; x < w; x++) {
      const x0 = x === 0 ? w - 1 : x - 1
      const x2 = x === w - 1 ? 0 : x + 1
      const dx = height[r0 + x2] + 2 * height[r1 + x2] + height[r2 + x2] - height[r0 + x0] - 2 * height[r1 + x0] - height[r2 + x0]
      const dy = height[r2 + x0] + 2 * height[r2 + x] + height[r2 + x2] - height[r0 + x0] - 2 * height[r0 + x] - height[r0 + x2]
      const nx = -dx * s * 0.125
      const ny = dy * s * 0.125
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1)
      const i = (r1 + x) * 4
      d[i] = (nx * inv * 0.5 + 0.5) * 255
      d[i + 1] = (ny * inv * 0.5 + 0.5) * 255
      d[i + 2] = (inv * 0.5 + 0.5) * 255
      d[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  return c
}

// A colour texture and its normal map, painted from one canvas pair and cached together.
// paint(size) is a generator that returns { color, height? } canvases.
// A null strength paints no normal map.
function pair(key, [now, full], paint, strength) {
  return cached(key, () => {
    const build = function* (s) {
      const { color, height } = yield* paint(s)
      return { color, normal: strength === null ? null : yield* normalMap(height ?? color, strength) }
    }
    // Behind the loading screen nothing is drawn until the reveal, which waits for this painting, so
    // only the full size is painted, in the queued slices: painting it here at once held up the model
    // downloads (the browser reads them on this same thread). Plain stand-ins until then.
    const first = full && early ? { color: flat("#808080"), normal: strength === null ? null : flat("#8080ff") } : finish(build(now))
    const out = { color: toTexture(first.color), normal: first.normal && toTexture(first.normal, { color: false }) }
    if (full) {
      paintLater(
        (function* () {
          const next = yield* build(full)
          // a photo may have replaced the painted colours already; keep it
          if (!out.color.userData.photo) swapImage(out.color, next.color)
          if (out.normal) swapImage(out.normal, next.normal)
        })(),
      )
    }
    return out
  })
}

// ---------- ground: grass and dirt (sampled in world space by the ground shader) ----------

// Grass seen from above: soft patches and many short blades. Tiles every 10 world units.
const grassPair = () =>
  pair(
    "grass",
    sizes(1024, 1024, 1024),
    function* (s) {
      const k = s / 512
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(11)
      g.fillStyle = "#56752f"
      g.fillRect(0, 0, s, s)
      yield* blotches(g, s, s, r, 70, 25 * k, 90 * k, "rgba(150,170,85,0.22)", "rgba(35,60,25,0.25)")
      const ras = new Raster(c)
      yield* ras.grain(r, 16)
      // the same number of blades at every size: higher resolution draws each one finer
      for (let i = 0; i < 16000; i++) {
        if (i % 400 === 399) yield
        const x = r() * s
        const y = r() * s
        const len = (3 + r() * 7) * k * 0.8
        const lean = (r() - 0.5) * 4 * k * 0.8
        const width = Math.max(1, k * (0.7 + r() * 0.5))
        const col = hsl(70 + r() * 32, 0.3 + r() * 0.3, 0.17 + r() * 0.29)
        ras.line(x, y, x + lean, y - len, width, width * 0.35, col, 0.85)
      }
      // clover leaves and a few tiny flowers
      const clover = ["#4d7a2c", "#5d8a34", "#3f6a26"].map(hex)
      for (let i = 0; i < 1400; i++) {
        if (i % 400 === 399) yield
        const rad = (0.9 + r() * 0.8) * k
        ras.ellipse(r() * s, r() * s, rad, rad * 0.8, r() * 3, clover[Math.floor(r() * 3)], 0.9)
      }
      const petals = ["#f2efe2", "#f1d36a", "#d9b6e6"].map(hex)
      for (let i = 0; i < 160; i++) {
        const rad = (0.5 + r() * 0.5) * k
        ras.ellipse(r() * s, r() * s, rad, rad, 0, petals[Math.floor(r() * 3)], 0.95)
      }
      return { color: ras.commit() }
    },
    1.6,
  )

export const grassTexture = () => grassPair().color
export const grassNormalTexture = () => grassPair().normal

// Packed earth with gravel and small stones. Tiles every 5 world units.
const dirtPair = () =>
  pair(
    "dirt",
    sizes(2048, 1024, 1024),
    function* (s) {
      const k = s / 512
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(23)
      g.fillStyle = "#a28a66"
      g.fillRect(0, 0, s, s)
      yield* blotches(g, s, s, r, 60, 20 * k, 70 * k, "rgba(215,198,165,0.25)", "rgba(100,80,55,0.22)")
      yield* blotches(g, s, s, r, 40, 6 * k, 18 * k, "rgba(230,215,185,0.18)", "rgba(80,62,42,0.2)")
      const ras = new Raster(c)
      yield* ras.grain(r, 30)
      // fine crumbs of lighter and darker earth
      const crumbs = [hex("#6a553c"), hex("#d8c7a4"), hex("#8c7354")]
      for (let i = 0; i < 9000; i++) {
        if (i % 1000 === 999) yield
        const rad = (0.35 + r() * 0.5) * k
        ras.ellipse(r() * s, r() * s, rad, rad * (0.6 + r() * 0.4), r() * 3, crumbs[Math.floor(r() * 3)], 0.55)
      }
      // gravel; each grain gets a shadowed foot and a lit top
      const palette = ["#8d8174", "#b09f86", "#756a5d", "#c4b293", "#9a8467", "#857a6c", "#a8977c", "#6a6056"].map(hex)
      const dark = [45, 35, 25]
      const light = [255, 248, 230]
      for (let i = 0; i < 3200; i++) {
        if (i % 200 === 199) yield
        const x = r() * s
        const y = r() * s
        const rad = (0.6 + r() * 2.0) * k
        const rot = r() * Math.PI
        const sq = 0.55 + r() * 0.4
        ras.ellipse(x + rad * 0.3, y + rad * 0.35, rad, rad * sq, rot, dark, 0.4)
        ras.ellipse(x, y, rad, rad * sq, rot, palette[Math.floor(r() * palette.length)], 1)
        ras.ellipse(x - rad * 0.25, y - rad * 0.25, rad * 0.45, rad * 0.45 * sq, rot, light, 0.25)
      }
      ras.commit()
      // a few bigger stones, shaded one by one
      for (let i = 0; i < 110; i++) {
        if (i % 10 === 9) yield
        const x = r() * s
        const y = r() * s
        const rad = (2.5 + r() * 4.5) * k
        const tone = 110 + r() * 70
        const rot = r() * Math.PI
        wrapped(s, s, x, y, rad * 2, (X, Y) => {
          g.fillStyle = "rgba(40,30,20,0.4)"
          g.beginPath()
          g.ellipse(X + rad * 0.25, Y + rad * 0.3, rad * 1.05, rad * 0.8, 0, 0, Math.PI * 2)
          g.fill()
          const grd = g.createRadialGradient(X - rad * 0.35, Y - rad * 0.35, rad * 0.1, X, Y, rad)
          grd.addColorStop(0, `rgb(${tone + 50},${tone + 45},${tone + 35})`)
          grd.addColorStop(1, `rgb(${tone - 25},${tone - 30},${tone - 36})`)
          g.fillStyle = grd
          g.beginPath()
          g.ellipse(X, Y, rad, rad * 0.75, rot, 0, Math.PI * 2)
          g.fill()
        })
      }
      return { color: c }
    },
    2.2,
  )

export const dirtTexture = () => dirtPair().color
export const dirtNormalTexture = () => dirtPair().normal

// ---------- ishidatami: granite paving for the plaza and market ----------

const paversPair = () =>
  pair(
    "pavers",
    sizes(2048, 1024, 512),
    function* (s) {
      const k = s / 512
      const c = canvas(s)
      const h = canvas(s)
      const g = c.getContext("2d")
      const hg = h.getContext("2d")
      const r = seeded(31)
      // joints: dark soil with moss
      g.fillStyle = "#4a4639"
      g.fillRect(0, 0, s, s)
      hg.fillStyle = "#000"
      hg.fillRect(0, 0, s, s)
      g.lineJoin = "round"
      hg.lineJoin = "round"
      // hand-laid: courses of uneven height, stones of uneven width with slightly skewed corners
      const rows = 8
      const weights = Array.from({ length: rows }, () => 0.7 + r() * 0.6)
      const total = weights.reduce((a, b) => a + b, 0)
      const gap = 2.2 * k
      const stones = []
      let y = 0
      for (const wt of weights) {
        const rh = (wt / total) * s
        let x = r() * 60 * k
        const start = x
        while (x < start + s) {
          const w = Math.min((36 + r() * 80) * k, start + s - x)
          const corners = [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([u, v]) => [u, v, (r() - 0.5) * 5 * k, (r() - 0.5) * 5 * k])
          stones.push({ x, y, w, h: rh, corners, tone: r(), warm: r(), lift: r(), shade: r() })
          x += w
        }
        y += rh
      }
      // a slab's outline, shrunk by inset towards its centre
      const slab = (ctx, X, Y, st, inset) => {
        const cx = X + st.w / 2
        const cy = Y + st.h / 2
        ctx.beginPath()
        st.corners.forEach(([u, v, jx, jy], i) => {
          const px = cx + u * (st.w / 2 - inset) + jx
          const py = cy + v * (st.h / 2 - inset) + jy
          if (i) ctx.lineTo(px, py)
          else ctx.moveTo(px, py)
        })
        ctx.closePath()
      }
      // moss creeping out of some joints
      g.lineWidth = 7 * k
      for (const [i, st] of stones.entries()) {
        if (i % 16 === 15) yield
        if (r() > 0.45) continue
        g.strokeStyle = `rgba(${70 + r() * 30},${95 + r() * 30},${40 + r() * 15},${0.35 + r() * 0.4})`
        wrapped(s, s, st.x, st.y, st.w, (X, Y) => {
          slab(g, X, Y, st, 0)
          g.stroke()
        })
      }
      for (const [i, st] of stones.entries()) {
        if (i % 8 === 7) yield
        // granite from cool grey to warm buff, with the odd dark stone
        const base = st.tone < 0.1 ? 88 + st.tone * 120 : 104 + st.tone * 78
        const warm = (st.warm - 0.35) * 26
        const fill = `rgb(${base + warm + 6},${base + warm * 0.6 + 2},${base - warm * 0.3 - 8})`
        const a = st.shade * Math.PI * 2
        wrapped(s, s, st.x, st.y, st.w, (X, Y) => {
          g.fillStyle = fill
          slab(g, X, Y, st, gap)
          g.fill()
          // no stone is one flat tone: a soft wash across it
          const cx = X + st.w / 2
          const cy = Y + st.h / 2
          const grd = g.createLinearGradient(cx - Math.cos(a) * st.w * 0.5, cy - Math.sin(a) * st.h * 0.5, cx + Math.cos(a) * st.w * 0.5, cy + Math.sin(a) * st.h * 0.5)
          grd.addColorStop(0, "rgba(255,250,240,0.09)")
          grd.addColorStop(1, "rgba(50,42,30,0.1)")
          g.fillStyle = grd
          g.fill()
          // worn, darker rims
          g.strokeStyle = "rgba(40,36,28,0.22)"
          g.lineWidth = 3 * k
          g.stroke()
          // height: a bevelled slab, some sitting a little proud or sunk
          const top = 150 + st.lift * 70
          for (let b = 0; b < 5; b++) {
            const v = Math.round(top * (0.45 + b * 0.14))
            hg.fillStyle = `rgb(${v},${v},${v})`
            slab(hg, X, Y, st, gap + b * 1.3 * k)
            hg.fill()
          }
        })
      }
      // stains and wear, then granite grain
      yield* blotches(g, s, s, r, 50, 10 * k, 45 * k, "rgba(255,250,240,0.08)", "rgba(60,50,35,0.12)")
      const ras = new Raster(c)
      yield* ras.grain(r, 26)
      const crystals = [[235, 232, 225], [40, 38, 36], [170, 150, 125]]
      for (let i = 0; i < 12000; i++) {
        if (i % 2000 === 1999) yield
        const rad = (0.3 + r() * 0.5) * k
        ras.ellipse(r() * s, r() * s, rad, rad, 0, crystals[Math.floor(r() * 3)], 0.35)
      }
      ras.commit()
      const hpx = new Raster(h)
      yield* hpx.grain(r, 22)
      hpx.commit()
      return { color: c, height: h }
    },
    3.2,
  )

export const paversTexture = (repeat = [4, 4]) => withRepeat("pavers", paversPair().color, repeat)
export const paversNormalTexture = (repeat = [4, 4]) => withRepeat("pavers-n", paversPair().normal, repeat)

// ---------- wood, bark, plaster, stone ----------

// Boards with flowing grain, near-white so the material tints it. Six boards across one tile.
const woodPair = () =>
  pair(
    "wood",
    sizes(1024, 512, 256),
    function* (w) {
      const h = w * 2
      const k = w / 256
      const c = canvas(w, h)
      const g = c.getContext("2d")
      const r = seeded(41)
      g.fillStyle = "#e9e3da"
      g.fillRect(0, 0, w, h)
      const boards = 6
      const bw = w / boards
      for (let b = 0; b < boards; b++) {
        const t = 0.9 + r() * 0.2
        g.fillStyle = `rgba(${t > 1 ? 255 : 60},${t > 1 ? 250 : 45},${t > 1 ? 240 : 30},${Math.abs(t - 1) * 0.9})`
        g.fillRect(b * bw, 0, bw, h)
      }
      // grain, computed per pixel: a profile of dark lines across the board, displaced by slow
      // waves whose phase drifts across the width, so neighbouring lines flow together
      const profile = new Float32Array(w)
      for (let i = 0; i < 300; i++) {
        const x = r() * w
        const width = (0.4 + r() * 1.6) * k
        const dark = 0.05 + r() * 0.22
        for (let dx = -Math.ceil(width * 2); dx <= width * 2; dx++) {
          profile[(Math.floor(x) + dx) & (w - 1)] += dark * Math.exp(-((dx / width) ** 2))
        }
      }
      const phase = new Float32Array(w)
      const p0 = r() * 10
      for (let x = 0; x < w; x++) phase[x] = p0 + Math.sin((x / w) * Math.PI * 2 * 3) * 1.5 + Math.sin((x / w) * Math.PI * 2 * 7 + 1) * 0.6
      const ras = new Raster(c)
      const d = ras.d
      for (let y = 0; y < h; y++) {
        if (y % 64 === 63) yield
        for (let x = 0; x < w; x++) {
          const off = Math.sin((y / h) * Math.PI * 2 * 4 + phase[x]) * 4 * k + Math.sin((y / h) * Math.PI * 2 * 11 + phase[x] * 2) * 1.2 * k
          const xs = x + off
          const x0 = Math.floor(xs)
          const f = xs - x0
          const v = profile[x0 & (w - 1)] * (1 - f) + profile[(x0 + 1) & (w - 1)] * f
          const keep = 1 - Math.min(0.75, v)
          const i = (y * w + x) * 4
          d[i] = d[i] * keep + 60 * (1 - keep)
          d[i + 1] = d[i + 1] * keep + 40 * (1 - keep)
          d[i + 2] = d[i + 2] * keep + 25 * (1 - keep)
        }
      }
      yield* ras.grain(r, 10)
      ras.commit()
      // knots
      for (let i = 0; i < 6; i++) {
        const x = r() * w
        const y = r() * h
        const rad = (5 + r() * 7) * k
        wrapped(w, h, x, y, rad, (X, Y) => {
          const grd = g.createRadialGradient(X, Y, 0, X, Y, rad)
          grd.addColorStop(0, "rgba(50,30,15,0.55)")
          grd.addColorStop(0.5, "rgba(80,50,25,0.25)")
          grd.addColorStop(1, "rgba(50,30,15,0)")
          g.fillStyle = grd
          g.beginPath()
          g.ellipse(X, Y, rad * 0.7, rad * 1.3, 0, 0, Math.PI * 2)
          g.fill()
        })
      }
      // board seams
      g.fillStyle = "rgba(40,25,15,0.55)"
      for (let b = 0; b < boards; b++) g.fillRect(b * bw - 0.8 * k, 0, 1.6 * k, h)
      return { color: c }
    },
    1.6,
  )

export const woodTexture = (repeat = [1, 1]) => withRepeat("wood", woodPair().color, repeat)
export const woodNormalTexture = (repeat = [1, 1]) => withRepeat("wood-n", woodPair().normal, repeat)

// Deeply furrowed bark, near-white so each tree's material tints it.
const barkPair = () =>
  pair(
    "bark",
    sizes(512, 256, 256),
    function* (w) {
      const h = w * 2
      const k = w / 256
      const c = canvas(w, h)
      const g = c.getContext("2d")
      const r = seeded(43)
      g.fillStyle = "#d9d2c8"
      g.fillRect(0, 0, w, h)
      yield* blotches(g, w, h, r, 40, 10 * k, 40 * k, "rgba(255,255,255,0.2)", "rgba(40,30,20,0.2)")
      // furrows: dark, broken vertical cracks
      for (let i = 0; i < 90 * k; i++) {
        if (i % 20 === 19) yield
        const x = r() * w
        const y0 = r() * h
        const len = (40 + r() * 160) * k
        g.strokeStyle = `rgba(35,25,18,${0.35 + r() * 0.4})`
        g.lineWidth = (1 + r() * 3) * k
        g.beginPath()
        let xx = x
        for (let y = 0; y <= len; y += 6 * k) {
          xx += (r() - 0.5) * 3 * k
          const Y = (y0 + y) % h
          if (y === 0 || Y < 6 * k) g.moveTo(xx, Y)
          else g.lineTo(xx, Y)
        }
        g.stroke()
      }
      const ras = new Raster(c)
      yield* ras.grain(r, 34)
      return { color: ras.commit() }
    },
    2.6,
  )

export const barkTexture = (repeat = [1, 1]) => withRepeat("bark", barkPair().color, repeat)
export const barkNormalTexture = (repeat = [1, 1]) => withRepeat("bark-n", barkPair().normal, repeat)

// Lime plaster: fine grain, faint trowel sweeps, and rain streaks running down from the top.
const plasterPair = () =>
  pair(
    "plaster",
    sizes(1024, 512, 256),
    function* (s) {
      const k = s / 256
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(53)
      g.fillStyle = "#f2efe8"
      g.fillRect(0, 0, s, s)
      yield* blotches(g, s, s, r, 30, 20 * k, 70 * k, "rgba(255,255,255,0.18)", "rgba(120,110,95,0.05)")
      // trowel sweeps
      for (let i = 0; i < 70; i++) {
        if (i % 10 === 9) yield
        const x = r() * s
        const y = r() * s
        const rad = (20 + r() * 50) * k
        const a = r() * Math.PI * 2
        const tone = r() > 0.5 ? "rgba(255,255,255,0.22)" : "rgba(130,120,100,0.07)"
        const lw = (2 + r() * 5) * k
        const sweep = 0.6 + r() * 0.8
        wrapped(s, s, x, y, rad, (X, Y) => {
          g.strokeStyle = tone
          g.lineWidth = lw
          g.beginPath()
          g.arc(X, Y, rad, a, a + sweep)
          g.stroke()
        })
      }
      // streaks: in the box mapping v runs up the wall, so these hang from the top of each tile
      for (let i = 0; i < 26; i++) {
        const x = r() * s
        const len = (40 + r() * 140) * k
        const grd = g.createLinearGradient(0, 0, 0, len)
        grd.addColorStop(0, `rgba(110,100,85,${0.04 + r() * 0.06})`)
        grd.addColorStop(1, "rgba(110,100,85,0)")
        g.fillStyle = grd
        g.fillRect(x, 0, (1 + r() * 4) * k, len)
      }
      const ras = new Raster(c)
      yield* ras.grain(r, 9)
      return { color: ras.commit() }
    },
    0.7,
  )

export const plasterTexture = (repeat = [1, 1]) => withRepeat("plaster", plasterPair().color, repeat)
export const plasterNormalTexture = (repeat = [1, 1]) => withRepeat("plaster-n", plasterPair().normal, repeat)

// Weathered granite for lanterns, rocks and hearths.
const stonePair = () =>
  pair(
    "stone",
    sizes(1024, 512, 256),
    function* (s) {
      const k = s / 256
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(61)
      g.fillStyle = "#cfcac0"
      g.fillRect(0, 0, s, s)
      yield* blotches(g, s, s, r, 60, 8 * k, 40 * k, "rgba(255,255,255,0.18)", "rgba(60,60,50,0.18)")
      const ras = new Raster(c)
      yield* ras.grain(r, 30)
      const crystals = [[245, 242, 235], [35, 34, 32], [130, 112, 95]]
      for (let i = 0; i < 7000; i++) {
        if (i % 1000 === 999) yield
        const rad = (0.3 + r() * 0.6) * k
        ras.ellipse(r() * s, r() * s, rad, rad * (0.6 + r() * 0.4), r() * 3, crystals[Math.floor(r() * 3)], 0.4)
      }
      ras.commit()
      // hairline cracks
      for (let i = 0; i < 14; i++) {
        let x = r() * s
        let y = r() * s
        g.strokeStyle = `rgba(40,38,34,${0.2 + r() * 0.25})`
        g.lineWidth = (0.6 + r() * 0.9) * k
        g.beginPath()
        g.moveTo(x, y)
        const a = r() * Math.PI * 2
        for (let j = 0; j < 10; j++) {
          x += Math.cos(a + (r() - 0.5) * 1.4) * 6 * k
          y += Math.sin(a + (r() - 0.5) * 1.4) * 6 * k
          g.lineTo(x, y)
        }
        g.stroke()
      }
      return { color: c }
    },
    1.8,
  )

export const stoneTexture = (repeat = [1, 1]) => withRepeat("stone", stonePair().color, repeat)
export const stoneNormalTexture = (repeat = [1, 1]) => withRepeat("stone-n", stonePair().normal, repeat)

// Dressed stone blocks in courses, for the podiums. One tile: 3 courses of a 2.4 x 1.2 unit area.
const ashlarPair = () =>
  pair(
    "ashlar",
    sizes(1024, 512, 512),
    function* (w) {
      const h = w / 2
      const k = w / 512
      const c = canvas(w, h)
      const hc = canvas(w, h)
      const g = c.getContext("2d")
      const hg = hc.getContext("2d")
      const r = seeded(67)
      g.fillStyle = "#5d5850"
      g.fillRect(0, 0, w, h)
      hg.fillStyle = "#000"
      hg.fillRect(0, 0, w, h)
      const courses = 3
      const ch = h / courses
      const gap = 1.8 * k
      for (let row = 0; row < courses; row++) {
        let x = r() * 80 * k
        const start = x
        while (x < start + w) {
          yield
          const bw = Math.min((90 + r() * 120) * k, start + w - x)
          const pick = r()
          const tone = pick < 0.12 ? 112 + r() * 20 : 138 + r() * 64
          const warm = (r() - 0.4) * 18
          const top = 170 + r() * 60
          const lit = r() > 0.5
          wrapped(w, h, x, row * ch, bw, (X, Y) => {
            g.fillStyle = `rgb(${tone + warm},${tone + warm * 0.6},${tone - 6})`
            g.fillRect(X + gap, Y + gap, bw - gap * 2, ch - gap * 2)
            const grd = g.createLinearGradient(X, Y, X + bw, Y + ch)
            grd.addColorStop(0, lit ? "rgba(255,250,240,0.1)" : "rgba(40,36,30,0.12)")
            grd.addColorStop(1, lit ? "rgba(40,36,30,0.1)" : "rgba(255,250,240,0.08)")
            g.fillStyle = grd
            g.fillRect(X + gap, Y + gap, bw - gap * 2, ch - gap * 2)
            for (let b = 0; b < 4; b++) {
              const inset = gap + b * 1.5 * k
              const v = Math.round(top * (0.5 + b * 0.16))
              hg.fillStyle = `rgb(${v},${v},${v})`
              hg.fillRect(X + inset, Y + inset, bw - inset * 2, ch - inset * 2)
            }
          })
          x += bw
        }
      }
      yield* blotches(g, w, h, r, 50, 6 * k, 30 * k, "rgba(255,255,255,0.12)", "rgba(40,40,30,0.16)")
      const ras = new Raster(c)
      yield* ras.grain(r, 28)
      ras.commit()
      // chisel marks for the height field
      const hpx = new Raster(hc)
      yield* hpx.grain(r, 26)
      hpx.commit()
      return { color: c, height: hc }
    },
    2.4,
  )

export const ashlarTexture = (repeat = [1, 1]) => withRepeat("ashlar", ashlarPair().color, repeat)
export const ashlarNormalTexture = (repeat = [1, 1]) => withRepeat("ashlar-n", ashlarPair().normal, repeat)

// ---------- roofs ----------

// Kawara roof tiles: rounded channels running down the slope, overlapping in courses.
const tilesPair = () =>
  pair(
    "tiles",
    sizes(1024, 512, 256),
    function* (s) {
      const k = s / 256
      const c = canvas(s)
      const hc = canvas(s)
      const g = c.getContext("2d")
      const hg = hc.getContext("2d")
      const r = seeded(73)
      const cols = 8
      const rows = 6
      const cw = s / cols
      const rh = s / rows
      for (let i = 0; i < cols; i++) {
        const grd = g.createLinearGradient(i * cw, 0, (i + 1) * cw, 0)
        grd.addColorStop(0, "#5e5e5e")
        grd.addColorStop(0.2, "#b5b5b5")
        grd.addColorStop(0.45, "#e6e6e6")
        grd.addColorStop(0.75, "#a0a0a0")
        grd.addColorStop(1, "#3e3e3e")
        g.fillStyle = grd
        g.fillRect(i * cw, 0, cw, s)
        // a rounded profile for the height field
        const hgrd = hg.createLinearGradient(i * cw, 0, (i + 1) * cw, 0)
        hgrd.addColorStop(0, "#202020")
        hgrd.addColorStop(0.5, "#f0f0f0")
        hgrd.addColorStop(1, "#202020")
        hg.fillStyle = hgrd
        hg.fillRect(i * cw, 0, cw, s)
      }
      // per-tile tone, so the roof isn't one flat colour
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const v = r()
          g.fillStyle = v > 0.5 ? `rgba(255,255,255,${(v - 0.5) * 0.16})` : `rgba(0,0,0,${(0.5 - v) * 0.22})`
          g.fillRect(i * cw, j * rh, cw, rh)
        }
      }
      // each course overlaps the one below: a shadowed lip at the bottom of every tile
      for (let j = 0; j < rows; j++) {
        const y = j * rh
        const grd = g.createLinearGradient(0, y, 0, y + 7 * k)
        grd.addColorStop(0, "rgba(0,0,0,0.6)")
        grd.addColorStop(1, "rgba(0,0,0,0)")
        g.fillStyle = grd
        g.fillRect(0, y, s, 7 * k)
        g.fillStyle = "rgba(255,255,255,0.18)"
        g.fillRect(0, y - 1.5 * k, s, 1.5 * k)
        const hgrd = hg.createLinearGradient(0, y - rh * 0.25, 0, y + 6 * k)
        hgrd.addColorStop(0, "rgba(255,255,255,0.35)")
        hgrd.addColorStop(0.8, "rgba(255,255,255,0.5)")
        hgrd.addColorStop(1, "rgba(0,0,0,0.9)")
        hg.fillStyle = hgrd
        hg.fillRect(0, y - rh * 0.25, s, rh * 0.25 + 6 * k)
      }
      // lichen and grime
      yield* blotches(g, s, s, r, 40, 3 * k, 12 * k, "rgba(170,175,120,0.14)", "rgba(20,20,15,0.2)")
      const ras = new Raster(c)
      yield* ras.grain(r, 18)
      ras.commit()
      return { color: c, height: hc }
    },
    2.4,
  )

export const tileTexture = (repeat = [1, 1]) => withRepeat("tiles", tilesPair().color, repeat)
export const tileNormalTexture = (repeat = [1, 1]) => withRepeat("tiles-n", tilesPair().normal, repeat)

// Shoji paper with a kumiko wooden grid; also used as the emissive map so windows glow at night.
export const shojiTexture = () =>
  cached("shoji", () => {
    const s = px(512, 512, 256)
    const k = s / 256
    const c = canvas(s)
    const g = c.getContext("2d")
    g.fillStyle = "#fbf6ea"
    g.fillRect(0, 0, s, s)
    const r = seeded(71)
    // paper fibres
    for (let i = 0; i < 900 * k; i++) {
      g.strokeStyle = `rgba(190,170,130,${r() * 0.12})`
      g.lineWidth = 0.6 * k
      const x = r() * s
      const y = r() * s
      const a = r() * Math.PI
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(a) * 6 * k, y + Math.sin(a) * 6 * k)
      g.stroke()
    }
    g.fillStyle = "#3b2a1c"
    const cols = 4
    const rows = 6
    for (let i = 0; i <= cols; i++) g.fillRect((i * s) / cols - 3 * k, 0, 6 * k, s)
    for (let j = 0; j <= rows; j++) g.fillRect(0, (j * s) / rows - 2 * k, s, 4 * k)
    return toTexture(c)
  })

// Koshi lattice for machiya street fronts: close vertical slats over a dark interior.
export const latticeTexture = (repeat = [1, 1]) =>
  withRepeat(
    "lattice",
    cached("lattice-base", () => {
      const s = px(512, 256, 256)
      const k = s / 256
      const c = canvas(s)
      const g = c.getContext("2d")
      g.fillStyle = "#1c130d"
      g.fillRect(0, 0, s, s)
      const slats = 16
      const sw = s / slats
      for (let i = 0; i < slats; i++) {
        const grd = g.createLinearGradient(i * sw, 0, i * sw + sw * 0.62, 0)
        grd.addColorStop(0, "#7b5638")
        grd.addColorStop(0.5, "#9a7049")
        grd.addColorStop(1, "#5a3c26")
        g.fillStyle = grd
        g.fillRect(i * sw, 0, sw * 0.62, s)
      }
      // a cross rail, and grain on the slats
      g.fillStyle = "#6b4a30"
      g.fillRect(0, s * 0.48, s, 5 * k)
      const ras = new Raster(c)
      finish(ras.grain(seeded(5), 14))
      return toTexture(ras.commit())
    }),
    repeat,
  )

// Woven straw for thatch and tatami-like surfaces.
const strawPair = () =>
  pair(
    "straw",
    sizes(1024, 512, 256),
    function* (s) {
      const k = s / 256
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(83)
      g.fillStyle = "#b9a273"
      g.fillRect(0, 0, s, s)
      const ras = new Raster(c)
      yield* ras.grain(r, 14)
      for (let i = 0; i < 4200; i++) {
        if (i % 300 === 299) yield
        const x = r() * s
        const y = r() * s
        const len = (8 + r() * 18) * k
        const lean = (r() - 0.5) * 3 * k
        const t = r()
        const width = Math.max(1, (0.7 + r() * 0.5) * k)
        ras.line(x, y, x + lean, y + len, width, width, [80 + t * 110, 62 + t * 92, 28 + t * 50], 0.6)
      }
      return { color: ras.commit() }
    },
    2,
  )

export const strawTexture = (repeat = [1, 1]) => withRepeat("straw", strawPair().color, repeat)
export const strawNormalTexture = (repeat = [1, 1]) => withRepeat("straw-n", strawPair().normal, repeat)

// Raked gravel for the rock garden: straight rakes, with rings drawn around each stone.
export function rakedGravelTexture(stones, size = [16, 11]) {
  const key = `raked:${JSON.stringify(stones)}:${size.join("x")}`
  return cached(key, () => {
    const pxPerUnit = px(96, 64, 48)
    const k = pxPerUnit / 48
    const w = Math.round(size[0] * pxPerUnit)
    const h = Math.round(size[1] * pxPerUnit)
    const c = canvas(w, h)
    const g = c.getContext("2d")
    g.fillStyle = "#dcd7cb"
    g.fillRect(0, 0, w, h)
    const toPx = ([x, z]) => [(x / size[0] + 0.5) * w, (z / size[1] + 0.5) * h]
    const ringClear = stones.map(([x, z, rad]) => ({ c: toPx([x, z]), r: rad * pxPerUnit * 2.4 }))
    // straight rake lines, skipped inside each stone's rings
    const groove = new Path2D()
    const ridge = new Path2D()
    for (let y = 6 * k; y < h; y += 12 * k) {
      for (let x = 0; x < w; x += 3 * k) {
        const inside = ringClear.some(({ c: [cx, cy], r }) => (x - cx) ** 2 + (y - cy) ** 2 < r * r)
        if (inside) continue
        groove.rect(x, y, 3 * k, 2 * k)
        ridge.rect(x, y - 3 * k, 3 * k, 1.5 * k)
      }
    }
    g.fillStyle = "rgba(120,112,98,0.45)"
    g.fill(groove)
    g.fillStyle = "rgba(255,255,255,0.5)"
    g.fill(ridge)
    // concentric rings
    g.lineWidth = 3 * k
    for (const { c: [cx, cy], r } of ringClear) {
      for (let rr = r * 0.45; rr < r; rr += 12 * k) {
        g.strokeStyle = "rgba(120,112,98,0.45)"
        g.beginPath()
        g.arc(cx, cy, rr, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = "rgba(255,255,255,0.5)"
        g.beginPath()
        g.arc(cx, cy, rr - 3 * k, 0, Math.PI * 2)
        g.stroke()
      }
    }
    const r = seeded(97)
    speckle(g, w, h, r, 8000 * k * k, 1.5 * k, ["rgba(255,255,255,0.1)", "rgba(60,60,60,0.1)"])
    const t = toTexture(c)
    t.wrapS = THREE.ClampToEdgeWrapping
    t.wrapT = THREE.ClampToEdgeWrapping
    return t
  })
}

// Clusters of small leaves, near-neutral so it can tint any canopy colour.
const leafPair = () =>
  pair(
    "leaves",
    sizes(1024, 512, 256),
    function* (s) {
      const k = s / 256
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(131)
      g.fillStyle = "#5a5a5a"
      g.fillRect(0, 0, s, s)
      // leaves; brighter ones are drawn last, so they sit on top like outer leaves
      const leaves = Array.from({ length: 3000 }, () => ({ x: r() * s, y: r() * s, len: (3.5 + r() * 5) * k, rot: r() * Math.PI, t: Math.pow(r(), 0.8) }))
      leaves.sort((a, b) => a.t - b.t)
      const ras = new Raster(c)
      for (const [i, { x, y, len, rot, t }] of leaves.entries()) {
        if (i % 100 === 99) yield
        const l = 95 + t * 160
        ras.ellipse(x, y, len, len * 0.42, rot, [l, l, l], 1)
      }
      ras.commit()
      // dark gaps between clumps
      yield* blotches(g, s, s, r, 40, 6 * k, 18 * k, "rgba(255,255,255,0.06)", "rgba(0,0,0,0.3)")
      return { color: c }
    },
    null, // nothing uses a normal map for leaves
  )

export const leafTexture = (repeat = [2, 2]) => withRepeat("leaves", leafPair().color, repeat)
// Low-frequency variation for the ground, read in shaders:
// red = brightness, green = dry patches, blue = clover and lush patches.
export const groundVariationTexture = () =>
  cached("ground-variation", () => {
    const s = px(512, 256, 256)
    const k = s / 256
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(211)
    g.fillStyle = "rgb(110,30,0)"
    g.fillRect(0, 0, s, s)
    g.globalCompositeOperation = "lighter"
    for (let i = 0; i < 130; i++) {
      const x = r() * s
      const y = r() * s
      const rad = (8 + r() * 46) * k
      const kind = r()
      const tone =
        kind > 0.7 ? `rgba(0,255,0,${0.22 + r() * 0.3})` : kind > 0.45 ? `rgba(0,0,255,${0.3 + r() * 0.4})` : `rgba(255,0,0,${0.1 + r() * 0.22})`
      wrapped(s, s, x, y, rad, (X, Y) => {
        const grd = g.createRadialGradient(X, Y, 0, X, Y, rad)
        grd.addColorStop(0, tone)
        grd.addColorStop(1, "rgba(0,0,0,0)")
        g.fillStyle = grd
        g.fillRect(X - rad, Y - rad, rad * 2, rad * 2)
      })
    }
    g.globalCompositeOperation = "source-over"
    return toTexture(c, { color: false })
  })

/**
 * The village's ground layout, painted once from the path segments and read by the grass and
 * ground shaders. world: the mask covers -world/2..world/2 on x and z.
 *   red: where grass blades grow (white), with a soft margin so blades shorten towards walkways
 *   green: bare earth, soft-edged, for paths and the trodden ground in front of buildings
 *   blue: worn grass in a wider band around the paths
 */
export function groundMaskTexture(paths, { clearings = [], rects = [], dirt = [], world = 300 } = {}) {
  const key = `mask:${JSON.stringify([paths, clearings, rects, dirt, world])}`
  return cached(key, () => {
    const size = 1024
    const k = size / world
    const at = (v) => (v / world + 0.5) * size
    const layer = (draw) => {
      const c = canvas(size)
      const g = c.getContext("2d")
      g.fillStyle = "#000"
      g.fillRect(0, 0, size, size)
      g.lineCap = "round"
      draw(g)
      return g.getImageData(0, 0, size, size).data
    }
    const stroke = (g, extra, alpha) => {
      g.strokeStyle = `rgba(255,255,255,${alpha})`
      g.fillStyle = g.strokeStyle
      for (const [a, b, w = 4.5] of paths) {
        g.lineWidth = Math.max(1, (w + extra) * k)
        g.beginPath()
        g.moveTo(at(a[0]), at(a[1]))
        g.lineTo(at(b[0]), at(b[1]))
        g.stroke()
      }
    }
    // grass: start white, cut out paths and clearings, with a soft grey margin first
    const grass = layer((g) => {
      g.fillStyle = "#fff"
      g.fillRect(0, 0, size, size)
      for (const [shade, extra] of [
        ["#777", 1.6],
        ["#000", 0.5],
      ]) {
        g.strokeStyle = shade
        g.fillStyle = shade
        for (const [a, b, w = 4.5] of paths) {
          g.lineWidth = (w + extra) * k
          g.beginPath()
          g.moveTo(at(a[0]), at(a[1]))
          g.lineTo(at(b[0]), at(b[1]))
          g.stroke()
        }
        for (const [x, z, r] of clearings) {
          g.beginPath()
          g.arc(at(x), at(z), (r + extra * 0.5) * k, 0, Math.PI * 2)
          g.fill()
        }
        for (const [x, z, w, d] of rects) {
          const W = (w + extra) * k
          const D = (d + extra) * k
          g.fillRect(at(x) - W / 2, at(z) - D / 2, W, D)
        }
      }
    })
    // earth: stacked soft strokes build a smooth ramp from the edge to the middle of each path
    const earth = layer((g) => {
      const steps = 7
      for (let i = 0; i < steps; i++) stroke(g, 1.4 - i * 0.45, 0.26)
      for (const [x, z, r] of dirt) {
        for (let i = 0; i < steps; i++) {
          g.fillStyle = "rgba(255,255,255,0.26)"
          g.beginPath()
          g.arc(at(x), at(z), Math.max(0.5, r + 1.2 - i * 0.4) * k, 0, Math.PI * 2)
          g.fill()
        }
      }
    })
    const worn = layer((g) => {
      for (let i = 0; i < 6; i++) stroke(g, 7 - i, 0.16)
    })
    const c = canvas(size)
    const g = c.getContext("2d")
    const img = g.createImageData(size, size)
    for (let i = 0; i < size * size * 4; i += 4) {
      img.data[i] = grass[i]
      img.data[i + 1] = earth[i]
      img.data[i + 2] = worn[i]
      img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.flipY = false
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
    t.minFilter = THREE.LinearFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    return t
  })
}

// A tileable ripple normal map for water: a height field of soft bumps turned into normals.
export const waterNormalTexture = () =>
  cached("water-normal", () => {
    const s = px(512, 512, 256)
    const k = s / 256
    const hc = canvas(s)
    const g = hc.getContext("2d")
    const r = seeded(307)
    g.fillStyle = "#808080"
    g.fillRect(0, 0, s, s)
    finish(blotches(g, s, s, r, 260, 4 * k, 22 * k, "rgba(255,255,255,0.18)", "rgba(0,0,0,0.18)"))
    finish(blotches(g, s, s, r, 500, 2 * k, 6 * k, "rgba(255,255,255,0.1)", "rgba(0,0,0,0.1)"))
    return toTexture(finish(normalMap(hc, 1.6)), { color: false })
  })

// A soft cumulus cloud on a transparent background: bright sunlit tops, cool grey bases.
export const cloudTexture = (seed = 1) =>
  cached(`cloud-${seed}`, () => {
    const w = px(1024, 512, 512)
    const h = w / 2
    const k = w / 512
    const c = canvas(w, h)
    const g = c.getContext("2d")
    const r = seeded(400 + seed)
    const puffs = []
    for (let i = 0; i < 46; i++) {
      const x = w * (0.14 + 0.72 * r())
      const edge = Math.abs(x / w - 0.5)
      const y = h * (0.5 + (r() - 0.4) * 0.3) + edge * h * 0.22
      const rad = (30 + r() * 50) * k * (1 - edge * 0.95)
      puffs.push({ x, y, rad })
    }
    // shadowed underside first, then the lit body offset upwards, so each puff has form
    for (const { x, y, rad } of puffs) {
      const grd = g.createRadialGradient(x, y + rad * 0.2, rad * 0.1, x, y + rad * 0.1, rad)
      grd.addColorStop(0, "rgba(176,186,204,0.55)")
      grd.addColorStop(0.6, "rgba(186,196,214,0.32)")
      grd.addColorStop(1, "rgba(200,208,222,0)")
      g.fillStyle = grd
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
    for (const { x, y, rad } of puffs) {
      const rr = rad * 0.82
      const cy = y - rad * 0.22
      const grd = g.createRadialGradient(x - rr * 0.2, cy - rr * 0.35, rr * 0.05, x, cy, rr)
      grd.addColorStop(0, "rgba(255,253,248,0.95)")
      grd.addColorStop(0.45, "rgba(246,246,246,0.6)")
      grd.addColorStop(1, "rgba(225,230,240,0)")
      g.fillStyle = grd
      g.fillRect(x - rr, cy - rr, rr * 2, rr * 2)
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  })

/**
 * Tileable fractal value noise with an independent pattern in each channel, for shaders that
 * need organic variation: weathering, ragged path edges, foam.
 */
export const noiseTexture = () =>
  cached("noise", () => {
    const s = 256
    const data = new Uint8Array(s * s * 4)
    const field = new Float32Array(s * s)
    const smooth = (t) => t * t * (3 - 2 * t)
    for (let ch = 0; ch < 4; ch++) {
      const r = seeded(900 + ch * 31)
      field.fill(0)
      let amp = 1
      let total = 0
      for (const period of [4, 8, 16, 32, 64]) {
        const lattice = Float32Array.from({ length: period * period }, () => r())
        const step = s / period
        for (let y = 0; y < s; y++) {
          const gy = y / step
          const y0 = Math.floor(gy)
          const ty = smooth(gy - y0)
          const ya = (y0 % period) * period
          const yb = ((y0 + 1) % period) * period
          for (let x = 0; x < s; x++) {
            const gx = x / step
            const x0 = Math.floor(gx)
            const tx = smooth(gx - x0)
            const xa = x0 % period
            const xb = (x0 + 1) % period
            const top = lattice[ya + xa] + (lattice[ya + xb] - lattice[ya + xa]) * tx
            const bottom = lattice[yb + xa] + (lattice[yb + xb] - lattice[yb + xa]) * tx
            field[y * s + x] += (top + (bottom - top) * ty) * amp
          }
        }
        total += amp
        amp *= 0.55
      }
      // stretch to the full range so thresholds in shaders behave predictably
      let lo = Infinity
      let hi = -Infinity
      for (let i = 0; i < field.length; i++) {
        lo = Math.min(lo, field[i])
        hi = Math.max(hi, field[i])
      }
      for (let i = 0; i < field.length; i++) data[i * 4 + ch] = ((field[i] - lo) / (hi - lo)) * 255
    }
    // a data texture, not a canvas, so the alpha channel's values survive unpremultiplied
    const t = new THREE.DataTexture(data, s, s, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.needsUpdate = true
    return t
  })

// A soft round glow, for lantern halos at night.
export const glowTexture = () =>
  cached("glow", () => {
    const s = 128
    const c = canvas(s)
    const g = c.getContext("2d")
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
    grd.addColorStop(0, "rgba(255,255,255,1)")
    grd.addColorStop(0.18, "rgba(255,255,255,0.55)")
    grd.addColorStop(0.5, "rgba(255,255,255,0.12)")
    grd.addColorStop(1, "rgba(255,255,255,0)")
    g.fillStyle = grd
    g.fillRect(0, 0, s, s)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  })

// ---------- photo textures (public/village/tex), swapped in over the painted ones once loaded ----------

/**
 * Loads the photographic textures and hands each one over as it arrives: bark, thatch, roof tiles,
 * stone walls and rock replace the painted maps everywhere they're used; grass, wildflowers, dirt,
 * kimono cloth and the hat's weave go to \`use(name, texture)\`.
 * Phones keep the painted ones (smaller, and already loaded).
 */
/** Resolves once every photo has arrived (or failed: a missing photo keeps its painted texture). */
export function loadPhotoTextures(use) {
  if (typeof window === "undefined" || TEX_TIER === 0) return Promise.resolve()
  const waits = []
  const load = (name, done) =>
    waits.push(
      new Promise((resolve) => {
        const img = new Image()
        img.decoding = "async"
        img.onload = () => {
          done(img)
          resolve()
        }
        img.onerror = () => resolve()
        img.src = `/village/tex/${name}.jpg`
      }),
    )
  const swap = (base) => (img) => {
    base.userData.photo = true
    swapImage(base, img)
  }
  load("bark", swap(barkPair().color))
  load("thatch", swap(strawPair().color))
  load("roof-tile", swap(tilesPair().color))
  load("stone", swap(ashlarPair().color))
  load("rock", swap(stonePair().color))
  load("straw", (img) => use("hat", toTexture(img)))
  load("flowers", (img) => use("flowers", toTexture(img)))
  load("grass", (img) => use("grass", toTexture(img)))
  load("dirt-path", (img) => use("dirt", toTexture(img)))
  load("kimono-indigo", (img) => use("kimono", toTexture(img)))
  load("hakama", (img) => use("hakama", toTexture(img)))
  load("leather", (img) => use("leather", toTexture(img)))
  load("sashiko", (img) => use("sashiko", toTexture(img)))
  return Promise.all(waits)
}

// ---------- cut-out foliage for leaf cards ----------

// One leaf: an ellipse with a darker midrib, in a grey so the tree's instance colour tints it.
function leafShape(g, x, y, len, angle, tone, kind) {
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.fillStyle = `rgb(${tone},${tone},${tone})`
  g.beginPath()
  if (kind === "maple") {
    // five pointed lobes
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2
      const rr = i % 2 ? len * 0.42 : len
      g.lineTo(Math.cos(a) * rr * 0.55, Math.sin(a) * rr * 0.55)
    }
  } else if (kind === "blossom") {
    // five round petals
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      g.moveTo(Math.cos(a) * len * 0.32 + len * 0.22, Math.sin(a) * len * 0.32)
      g.arc(Math.cos(a) * len * 0.32, Math.sin(a) * len * 0.32, len * 0.22, 0, Math.PI * 2)
    }
  } else {
    g.ellipse(0, -len * 0.5, len * 0.24, len * 0.5, 0, 0, Math.PI * 2)
  }
  g.fill()
  if (kind === "broad") {
    g.strokeStyle = `rgba(0,0,0,0.25)`
    g.lineWidth = Math.max(1, len * 0.04)
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(0, -len * 0.9)
    g.stroke()
  }
  g.restore()
}

// A leafy spray in one atlas cell: twigs from the bottom centre, leaves crowded towards the
// middle and thinning to a ragged edge, so a card reads as a clump, not a square.
function leafClump(g, ox, oy, cell, r, kind) {
  const cx = ox + cell / 2
  const cy = oy + cell / 2
  g.strokeStyle = "rgb(70,60,52)"
  g.lineCap = "round"
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 2.2
    g.lineWidth = cell * (0.006 + r() * 0.006)
    g.beginPath()
    g.moveTo(cx, oy + cell * 0.96)
    g.quadraticCurveTo(cx + (r() - 0.5) * cell * 0.2, cy + cell * 0.15, cx + Math.cos(a) * cell * 0.36, cy + Math.sin(a) * cell * 0.36)
    g.stroke()
  }
  const n = kind === "blossom" ? 420 : kind === "maple" ? 170 : 300
  const size = kind === "blossom" ? 0.05 : kind === "maple" ? 0.11 : 0.085
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2
    const d = Math.pow(r(), 0.65) * cell * 0.44
    const x = cx + Math.cos(a) * d
    const y = cy + Math.sin(a) * d * 0.9
    // darker inside the clump, lighter on the rim where light catches it
    const tone = Math.round((kind === "blossom" ? 165 : 120) + (kind === "blossom" ? 90 : 135) * Math.min(1, (d / (cell * 0.44)) * 0.6 + r() * 0.5))
    leafShape(g, x, y, cell * size * (0.7 + r() * 0.6), r() * Math.PI * 2, tone, kind)
  }
}

// A needle spray: a twig running from the bottom of the cell (the trunk end) to the top (the tip),
// side twigs off it, and short needles all along, like a cedar or pine branch.
function needleSpray(g, ox, oy, cell, r) {
  const twig = (x0, y0, x1, y1, w, depth) => {
    g.strokeStyle = "rgb(80,66,52)"
    g.lineWidth = w
    g.beginPath()
    g.moveTo(x0, y0)
    g.lineTo(x1, y1)
    g.stroke()
    const len = Math.hypot(x1 - x0, y1 - y0)
    const steps = Math.floor(len / (cell * 0.008))
    const ang = Math.atan2(y1 - y0, x1 - x0)
    for (let i = 0; i < steps; i++) {
      const t = i / steps
      const x = x0 + (x1 - x0) * t
      const y = y0 + (y1 - y0) * t
      const nl = cell * (0.06 + r() * 0.04) * (1 - t * 0.4)
      for (const side of [-1, 1]) {
        const a = ang + side * (0.75 + r() * 0.35)
        const tone = Math.round(130 + r() * 125)
        g.strokeStyle = `rgb(${tone},${tone},${tone})`
        g.lineWidth = Math.max(1.5, cell * 0.007)
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + Math.cos(a) * nl, y + Math.sin(a) * nl)
        g.stroke()
      }
      if (depth > 0 && r() < 0.16) {
        const side = r() < 0.5 ? -1 : 1
        const a = ang + side * (0.6 + r() * 0.4)
        const l = len * (0.3 + r() * 0.3) * (1 - t * 0.7)
        twig(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, w * 0.6, depth - 1)
      }
    }
  }
  g.lineCap = "round"
  twig(ox + cell * 0.5, oy + cell * 0.98, ox + cell * (0.45 + r() * 0.1), oy + cell * 0.06, cell * 0.012, 2)
}

/**
 * Leaf-card textures: a 2x2 atlas of sprays on a transparent background, in greys so each
 * tree's instance colour tints them. kind: "broad", "blossom", "maple" or "needle".
 */
export const foliageCardTexture = (kind) =>
  cached(`card:${kind}`, () => {
    const s = px(1024, 512, 512)
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded({ broad: 797, blossom: 799, maple: 823, needle: 811 }[kind])
    const cell = s / 2
    for (let cy = 0; cy < 2; cy++)
      for (let cx = 0; cx < 2; cx++) {
        g.save()
        g.beginPath()
        g.rect(cx * cell, cy * cell, cell, cell)
        g.clip()
        if (kind === "needle") needleSpray(g, cx * cell, cy * cell, cell, r)
        else leafClump(g, cx * cell, cy * cell, cell, r, kind)
        g.restore()
      }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  })
