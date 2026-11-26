import * as THREE from "three"

// Procedural canvas textures, so the village needs no image files.
// Most textures are near-neutral and get their colour from the material,
// which lets one texture serve several woods, stones or roof finishes.

const cache = new Map()

function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}

function canvas(w, h = w) {
  const c = document.createElement("canvas")
  c.width = w
  c.height = h
  return c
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
function wrapped(size, x, y, margin, draw) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const X = x + dx
      const Y = y + dy
      if (X > -margin && X < size + margin && Y > -margin && Y < size + margin) draw(X, Y)
    }
  }
}

function toTexture(c, { repeat = [1, 1], color = true } = {}) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat[0], repeat[1])
  t.anisotropy = 8
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

function withRepeat(key, base, repeat) {
  return cached(`${key}:${repeat[0]}x${repeat[1]}`, () => {
    const t = base.clone()
    t.repeat.set(repeat[0], repeat[1])
    t.needsUpdate = true
    return t
  })
}

function blotches(g, size, r, count, minR, maxR, light, dark) {
  for (let i = 0; i < count; i++) {
    const x = r() * size
    const y = r() * size
    const rad = minR + r() * (maxR - minR)
    const tone = r() > 0.5 ? light : dark
    wrapped(size, x, y, rad, (X, Y) => {
      const grd = g.createRadialGradient(X, Y, 0, X, Y, rad)
      grd.addColorStop(0, tone)
      grd.addColorStop(1, "rgba(0,0,0,0)")
      g.fillStyle = grd
      g.fillRect(X - rad, Y - rad, rad * 2, rad * 2)
    })
  }
}

const baseGrass = () =>
  cached("grass-base", () => {
    const s = 512
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(11)
    g.fillStyle = "#5b7b37"
    g.fillRect(0, 0, s, s)
    blotches(g, s, r, 70, 25, 90, "rgba(150,170,85,0.22)", "rgba(35,60,25,0.25)")
    for (let i = 0; i < 14000; i++) {
      const x = r() * s
      const y = r() * s
      const len = 3 + r() * 7
      const hue = 72 + r() * 30
      const sat = 30 + r() * 30
      const lig = 20 + r() * 24
      g.strokeStyle = `hsla(${hue},${sat}%,${lig}%,0.85)`
      g.lineWidth = 1
      const lean = (r() - 0.5) * 4
      wrapped(s, x, y, 10, (X, Y) => {
        g.beginPath()
        g.moveTo(X, Y)
        g.lineTo(X + lean, Y - len)
        g.stroke()
      })
    }
    return toTexture(c)
  })

export const grassTexture = (repeat = [60, 60]) => withRepeat("grass", baseGrass(), repeat)

const baseDirt = () =>
  cached("dirt-base", () => {
    const s = 512
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(23)
    g.fillStyle = "#b9a27c"
    g.fillRect(0, 0, s, s)
    blotches(g, s, r, 60, 20, 70, "rgba(215,200,170,0.25)", "rgba(110,90,60,0.22)")
    for (let i = 0; i < 5000; i++) {
      const x = r() * s
      const y = r() * s
      const rad = 0.6 + r() * 2.6
      const l = 45 + r() * 35
      g.fillStyle = `hsla(${30 + r() * 15},${15 + r() * 15}%,${l}%,0.9)`
      wrapped(s, x, y, 4, (X, Y) => {
        g.beginPath()
        g.ellipse(X, Y, rad, rad * (0.6 + r() * 0.4), r() * Math.PI, 0, Math.PI * 2)
        g.fill()
      })
    }
    return toTexture(c)
  })

export const dirtTexture = (repeat = [1, 10]) => withRepeat("dirt", baseDirt(), repeat)

const basePavers = () =>
  cached("pavers-base", () => {
    const s = 512
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(31)
    g.fillStyle = "#6f6a61"
    g.fillRect(0, 0, s, s)
    const rows = 8
    const rh = s / rows
    for (let row = 0; row < rows; row++) {
      let x = r() * 60
      const start = x
      while (x < start + s) {
        const w = 40 + r() * 70
        const tone = 150 + r() * 50
        const warm = r() * 10
        g.fillStyle = `rgb(${tone + warm},${tone + warm * 0.6},${tone - 6})`
        const y = row * rh
        const draw = (X) => {
          g.beginPath()
          g.roundRect(X + 2, y + 2, Math.min(w, start + s - x) - 4, rh - 4, 5)
          g.fill()
        }
        draw(x)
        if (x + w > s) draw(x - s)
        x += w
      }
    }
    // speckle and wear
    for (let i = 0; i < 9000; i++) {
      const v = r() > 0.5 ? 255 : 0
      g.fillStyle = `rgba(${v},${v},${v},${0.04 + r() * 0.06})`
      g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2)
    }
    return toTexture(c)
  })

export const paversTexture = (repeat = [4, 4]) => withRepeat("pavers", basePavers(), repeat)

const baseWood = () =>
  cached("wood-base", () => {
    const w = 256
    const h = 512
    const c = canvas(w, h)
    const g = c.getContext("2d")
    const r = seeded(41)
    g.fillStyle = "#e9e3da"
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 260; i++) {
      const x = r() * w
      const a = 0.05 + r() * 0.18
      g.strokeStyle = `rgba(60,40,25,${a})`
      g.lineWidth = 0.5 + r() * 2
      g.beginPath()
      const wobble = 2 + r() * 5
      const phase = r() * 10
      for (let y = 0; y <= h; y += 16) {
        const xx = x + Math.sin(y / 60 + phase) * wobble
        if (y === 0) g.moveTo(xx, y)
        else g.lineTo(xx, y)
      }
      g.stroke()
    }
    // knots
    for (let i = 0; i < 4; i++) {
      const x = r() * w
      const y = r() * h
      const grd = g.createRadialGradient(x, y, 0, x, y, 6 + r() * 6)
      grd.addColorStop(0, "rgba(50,30,15,0.5)")
      grd.addColorStop(1, "rgba(50,30,15,0)")
      g.fillStyle = grd
      g.fillRect(x - 14, y - 14, 28, 28)
    }
    return toTexture(c)
  })

export const woodTexture = (repeat = [1, 1]) => withRepeat("wood", baseWood(), repeat)

const basePlaster = () =>
  cached("plaster-base", () => {
    const s = 256
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(53)
    g.fillStyle = "#f2efe8"
    g.fillRect(0, 0, s, s)
    blotches(g, s, r, 40, 10, 50, "rgba(255,255,255,0.3)", "rgba(120,110,95,0.10)")
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `rgba(90,80,70,${r() * 0.07})`
      g.fillRect(r() * s, r() * s, 1, 1)
    }
    return toTexture(c)
  })

export const plasterTexture = (repeat = [1, 1]) => withRepeat("plaster", basePlaster(), repeat)

const baseStone = () =>
  cached("stone-base", () => {
    const s = 256
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(61)
    g.fillStyle = "#cfcac0"
    g.fillRect(0, 0, s, s)
    blotches(g, s, r, 50, 8, 40, "rgba(255,255,255,0.18)", "rgba(60,60,50,0.18)")
    for (let i = 0; i < 6000; i++) {
      const v = r() > 0.5 ? 255 : 30
      g.fillStyle = `rgba(${v},${v},${v},${0.05 + r() * 0.08})`
      g.fillRect(r() * s, r() * s, 1 + r() * 1.5, 1 + r() * 1.5)
    }
    // a little moss
    for (let i = 0; i < 25; i++) {
      const x = r() * s
      const y = r() * s
      const rad = 4 + r() * 12
      wrapped(s, x, y, rad, (X, Y) => {
        const grd = g.createRadialGradient(X, Y, 0, X, Y, rad)
        grd.addColorStop(0, "rgba(90,110,50,0.35)")
        grd.addColorStop(1, "rgba(90,110,50,0)")
        g.fillStyle = grd
        g.fillRect(X - rad, Y - rad, rad * 2, rad * 2)
      })
    }
    return toTexture(c)
  })

export const stoneTexture = (repeat = [1, 1]) => withRepeat("stone", baseStone(), repeat)

// Kawara roof tiles: rounded channels running down the slope, with a course line every row.
const baseTiles = () =>
  cached("tiles-base", () => {
    const s = 256
    const c = canvas(s)
    const g = c.getContext("2d")
    const cols = 8
    const rows = 6
    const cw = s / cols
    for (let i = 0; i < cols; i++) {
      const grd = g.createLinearGradient(i * cw, 0, (i + 1) * cw, 0)
      grd.addColorStop(0, "#6e6e6e")
      grd.addColorStop(0.2, "#bdbdbd")
      grd.addColorStop(0.45, "#e8e8e8")
      grd.addColorStop(0.75, "#a6a6a6")
      grd.addColorStop(1, "#4a4a4a")
      g.fillStyle = grd
      g.fillRect(i * cw, 0, cw, s)
    }
    const rh = s / rows
    for (let j = 0; j < rows; j++) {
      const y = j * rh
      const grd = g.createLinearGradient(0, y, 0, y + 6)
      grd.addColorStop(0, "rgba(0,0,0,0.55)")
      grd.addColorStop(1, "rgba(0,0,0,0)")
      g.fillStyle = grd
      g.fillRect(0, y, s, 6)
    }
    return toTexture(c)
  })

export const tileTexture = (repeat = [1, 1]) => withRepeat("tiles", baseTiles(), repeat)

// Shoji paper with a kumiko wooden grid; also used as the emissive map so windows glow at night.
export const shojiTexture = () =>
  cached("shoji", () => {
    const s = 256
    const c = canvas(s)
    const g = c.getContext("2d")
    g.fillStyle = "#fbf6ea"
    g.fillRect(0, 0, s, s)
    const r = seeded(71)
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = `rgba(200,180,140,${r() * 0.08})`
      g.fillRect(r() * s, r() * s, 2, 2)
    }
    g.fillStyle = "#3b2a1c"
    const cols = 4
    const rows = 6
    for (let i = 0; i <= cols; i++) g.fillRect((i * s) / cols - 3, 0, 6, s)
    for (let j = 0; j <= rows; j++) g.fillRect(0, (j * s) / rows - 2, s, 4)
    return toTexture(c)
  })

// Koshi lattice for machiya street fronts: close vertical slats over a dark interior.
export const latticeTexture = (repeat = [1, 1]) =>
  withRepeat(
    "lattice",
    cached("lattice-base", () => {
      const s = 256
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
      return toTexture(c)
    }),
    repeat,
  )

// Woven straw for thatch and tatami-like surfaces.
export const strawTexture = (repeat = [1, 1]) =>
  withRepeat(
    "straw",
    cached("straw-base", () => {
      const s = 256
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(83)
      g.fillStyle = "#cbb68a"
      g.fillRect(0, 0, s, s)
      for (let i = 0; i < 3500; i++) {
        const x = r() * s
        const y = r() * s
        const len = 8 + r() * 18
        g.strokeStyle = `rgba(${90 + r() * 80},${70 + r() * 60},${30 + r() * 30},0.5)`
        g.lineWidth = 1
        wrapped(s, x, y, 30, (X, Y) => {
          g.beginPath()
          g.moveTo(X, Y)
          g.lineTo(X + (r() - 0.5) * 3, Y + len)
          g.stroke()
        })
      }
      return toTexture(c)
    }),
    repeat,
  )

// Raked gravel for the rock garden: straight rakes, with rings drawn around each stone.
export function rakedGravelTexture(stones, size = [16, 11]) {
  const key = `raked:${JSON.stringify(stones)}:${size.join("x")}`
  return cached(key, () => {
    const pxPerUnit = 48
    const w = Math.round(size[0] * pxPerUnit)
    const h = Math.round(size[1] * pxPerUnit)
    const c = canvas(w, h)
    const g = c.getContext("2d")
    g.fillStyle = "#dcd7cb"
    g.fillRect(0, 0, w, h)
    const toPx = ([x, z]) => [(x / size[0] + 0.5) * w, (z / size[1] + 0.5) * h]
    const ringClear = stones.map(([x, z, rad]) => ({ c: toPx([x, z]), r: rad * pxPerUnit * 2.4 }))
    // straight rake lines, skipped inside each stone's rings
    g.lineWidth = 3
    for (let y = 6; y < h; y += 12) {
      for (let x = 0; x < w; x += 3) {
        const inside = ringClear.some(({ c: [cx, cy], r }) => (x - cx) ** 2 + (y - cy) ** 2 < r * r)
        if (inside) continue
        g.fillStyle = "rgba(120,112,98,0.45)"
        g.fillRect(x, y, 3, 2)
        g.fillStyle = "rgba(255,255,255,0.5)"
        g.fillRect(x, y - 3, 3, 1.5)
      }
    }
    // concentric rings
    for (const { c: [cx, cy], r } of ringClear) {
      for (let rr = r * 0.45; rr < r; rr += 12) {
        g.strokeStyle = "rgba(120,112,98,0.45)"
        g.beginPath()
        g.arc(cx, cy, rr, 0, Math.PI * 2)
        g.stroke()
        g.strokeStyle = "rgba(255,255,255,0.5)"
        g.beginPath()
        g.arc(cx, cy, rr - 3, 0, Math.PI * 2)
        g.stroke()
      }
    }
    const r = seeded(97)
    for (let i = 0; i < 8000; i++) {
      const v = r() > 0.5 ? 255 : 60
      g.fillStyle = `rgba(${v},${v},${v},${r() * 0.12})`
      g.fillRect(r() * w, r() * h, 1.5, 1.5)
    }
    const t = toTexture(c)
    t.wrapS = THREE.ClampToEdgeWrapping
    t.wrapT = THREE.ClampToEdgeWrapping
    return t
  })
}

// Clusters of small leaves, near-neutral so it can tint any canopy colour. Also used as its bump map.
export const leafTexture = (repeat = [2, 2]) =>
  withRepeat(
    "leaves",
    cached("leaves-base", () => {
      const s = 256
      const c = canvas(s)
      const g = c.getContext("2d")
      const r = seeded(131)
      g.fillStyle = "#8a8a8a"
      g.fillRect(0, 0, s, s)
      for (let i = 0; i < 2600; i++) {
        const x = r() * s
        const y = r() * s
        const len = 4 + r() * 6
        const l = 105 + r() * 150
        g.fillStyle = `rgb(${l},${l},${l})`
        const rot = r() * Math.PI
        wrapped(s, x, y, 12, (X, Y) => {
          g.beginPath()
          g.ellipse(X, Y, len, len * 0.42, rot, 0, Math.PI * 2)
          g.fill()
        })
      }
      // a few dark gaps between clumps
      blotches(g, s, r, 40, 6, 18, "rgba(255,255,255,0.08)", "rgba(0,0,0,0.28)")
      return toTexture(c)
    }),
    repeat,
  )

// Low-frequency variation for the ground, read in the shader: red = brightness, green = dry patches.
export const groundVariationTexture = () =>
  cached("ground-variation", () => {
    const s = 256
    const c = canvas(s)
    const g = c.getContext("2d")
    const r = seeded(211)
    g.fillStyle = "rgb(110,30,0)"
    g.fillRect(0, 0, s, s)
    g.globalCompositeOperation = "lighter"
    for (let i = 0; i < 90; i++) {
      const x = r() * s
      const y = r() * s
      const rad = 10 + r() * 46
      const dry = r() > 0.62
      const tone = dry ? `rgba(0,255,0,${0.22 + r() * 0.3})` : `rgba(255,0,0,${0.1 + r() * 0.22})`
      wrapped(s, x, y, rad, (X, Y) => {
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

// A tileable ripple normal map for water: a height field of soft bumps turned into normals.
export const waterNormalTexture = () =>
  cached("water-normal", () => {
    const s = 256
    const hc = canvas(s)
    const g = hc.getContext("2d")
    const r = seeded(307)
    g.fillStyle = "#808080"
    g.fillRect(0, 0, s, s)
    blotches(g, s, r, 260, 4, 22, "rgba(255,255,255,0.18)", "rgba(0,0,0,0.18)")
    const height = g.getImageData(0, 0, s, s).data
    const c = canvas(s)
    const out = c.getContext("2d")
    const img = out.createImageData(s, s)
    const at = (x, y) => height[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255
    const strength = 3.2
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength
        const len = Math.hypot(dx, dy, 1)
        const i = (y * s + x) * 4
        img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255
        img.data[i + 1] = ((-dy / len) * 0.5 + 0.5) * 255
        img.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255
        img.data[i + 3] = 255
      }
    }
    out.putImageData(img, 0, 0)
    return toTexture(c, { repeat: [3, 3], color: false })
  })

// A soft cumulus cloud on a transparent background, lit from above.
export const cloudTexture = (seed = 1) =>
  cached(`cloud-${seed}`, () => {
    const w = 512
    const h = 256
    const c = canvas(w, h)
    const g = c.getContext("2d")
    const r = seeded(400 + seed)
    const puffs = 34
    for (let i = 0; i < puffs; i++) {
      const t = i / puffs
      const x = w * (0.16 + 0.68 * r())
      const y = h * (0.45 + (r() - 0.35) * 0.32) + Math.abs(x - w / 2) * 0.12
      const rad = (34 + r() * 52) * (1 - Math.abs(x / w - 0.5) * 0.9)
      // brighter tops, a cooler grey base
      const top = 245 + r() * 10
      const base = 196 + r() * 18
      const grd = g.createRadialGradient(x, y - rad * 0.35, rad * 0.1, x, y, rad)
      grd.addColorStop(0, `rgba(${top},${top},${top},${0.55 + t * 0.2})`)
      grd.addColorStop(0.55, `rgba(${base},${base + 6},${base + 16},0.35)`)
      grd.addColorStop(1, "rgba(200,208,222,0)")
      g.fillStyle = grd
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  })
