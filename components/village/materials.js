import * as THREE from "three"
import {
  dirtTexture,
  grassTexture,
  groundVariationTexture,
  latticeTexture,
  leafTexture,
  paversTexture,
  plasterTexture,
  shojiTexture,
  stoneTexture,
  strawTexture,
  tileTexture,
  waterNormalTexture,
  woodTexture,
} from "./textures"

// Shared materials, created once on the client. Sharing keeps the GPU from compiling and
// holding hundreds of near-identical materials.

let materials = null

const std = (opts) => new THREE.MeshStandardMaterial(opts)

// the colour texture doubles as a bump map, so surfaces catch light in their grain and joints
const bumpy = (map, bumpScale, opts) => std({ map, bumpMap: map, bumpScale, ...opts })

// Breaks up the repeating grass texture with large soft patches of lighter, darker and drier ground.
function groundMaterial() {
  const map = grassTexture([90, 90])
  const m = std({ color: "#ffffff", map, bumpMap: map, bumpScale: 1.2, roughness: 1 })
  const variation = groundVariationTexture()
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uVariation = { value: variation }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uVariation;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
// map uvs repeat 90 times across the ground; the variation repeats about 7 times
vec3 groundVar = texture2D(uVariation, vMapUv * 0.078).rgb;
vec3 groundVar2 = texture2D(uVariation, vMapUv * 0.021 + 0.37).rgb;
diffuseColor.rgb *= mix(0.72, 1.18, groundVar.r) * mix(0.85, 1.1, groundVar2.r);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.12, 0.62), clamp(groundVar.g * 0.9 + groundVar2.g * 0.4, 0.0, 0.85));`,
      )
  }
  return m
}

// Canopy materials: white so per-instance colours show, a leafy texture, and vertex colours that
// darken the underside of each clump. The colour is pushed above 1 to make up for the texture's darkening.
function canopy(opts) {
  const leaves = leafTexture([2, 2])
  const m = std({ map: leaves, bumpMap: leaves, bumpScale: 2.2, roughness: 0.9, vertexColors: true, ...opts })
  m.color.setRGB(1.55, 1.55, 1.55)
  return m
}

// Materials that glow at night. [material, day intensity, night intensity]
const glowing = []

function glow(material, day, night) {
  glowing.push([material, day, night])
  return material
}

export function getMaterials() {
  if (materials) return materials
  const wood = woodTexture([1, 1])
  const woodTall = woodTexture([1, 3])

  materials = {
    grass: groundMaterial(),
    dirt: bumpy(dirtTexture([1, 12]), 1.6, { color: "#c7b391", roughness: 1 }),
    plaza: bumpy(paversTexture([5, 5]), 2.5, { color: "#ffffff", roughness: 0.92 }),
    pavers: bumpy(paversTexture([2, 2]), 2.5, { color: "#ffffff", roughness: 0.92 }),

    woodDark: bumpy(woodTall, 1.4, { color: "#5b3a24", roughness: 0.82 }),
    woodMid: bumpy(woodTall, 1.4, { color: "#8a5c3a", roughness: 0.78 }),
    woodLight: bumpy(wood, 1.4, { color: "#c49a6c", roughness: 0.72 }),
    woodCharred: bumpy(woodTall, 1.8, { color: "#2b2420", roughness: 0.9 }),
    vermilion: std({ color: "#c23d27", roughness: 0.42 }),
    vermilionDark: std({ color: "#8e2a1b", roughness: 0.6 }),
    lacquer: std({ color: "#1d1917", roughness: 0.3 }),
    gold: std({ color: "#c9a14a", metalness: 0.85, roughness: 0.32 }),
    bronze: std({ color: "#5c4a33", metalness: 0.7, roughness: 0.45 }),
    iron: std({ color: "#3a3a3c", metalness: 0.75, roughness: 0.5 }),

    plaster: bumpy(plasterTexture([2, 2]), 0.8, { color: "#f1ece2", roughness: 0.95 }),
    plasterWarm: bumpy(plasterTexture([2, 2]), 0.8, { color: "#e8dcc4", roughness: 0.95 }),
    stone: bumpy(stoneTexture([1, 1]), 2.2, { color: "#a29d93", roughness: 0.93 }),
    stoneDark: bumpy(stoneTexture([1, 1]), 2.2, { color: "#77736b", roughness: 0.93 }),
    stoneBase: bumpy(stoneTexture([3, 1]), 2.2, { color: "#b3ada2", roughness: 0.93 }),
    rock: bumpy(stoneTexture([1, 1]), 3, { color: "#7d7a72", roughness: 0.96, flatShading: true }),
    moss: std({ color: "#4f6b2f", roughness: 1 }),

    roofTile: bumpy(tileTexture([1, 1]), 2.6, { color: "#4a5059", roughness: 0.55, side: THREE.DoubleSide }),
    roofTileDark: bumpy(tileTexture([1, 1]), 2.6, { color: "#33373d", roughness: 0.55, side: THREE.DoubleSide }),
    roofCopper: bumpy(tileTexture([1, 1]), 2.6, { color: "#5f9a88", roughness: 0.5, metalness: 0.25, side: THREE.DoubleSide }),
    roofBark: bumpy(strawTexture([2, 2]), 2.4, { color: "#6e4a33", roughness: 0.95, side: THREE.DoubleSide }),
    thatch: bumpy(strawTexture([3, 3]), 3.2, { color: "#b49766", roughness: 1, side: THREE.DoubleSide }),
    ridge: std({ color: "#2e3237", roughness: 0.55 }),

    shoji: glow(
      std({
        color: "#ffffff",
        map: shojiTexture(),
        emissive: new THREE.Color("#ffb45e"),
        emissiveMap: shojiTexture(),
        emissiveIntensity: 0,
        roughness: 0.9,
      }),
      0,
      1.25,
    ),
    lattice: std({ color: "#ffffff", map: latticeTexture([2, 1]), roughness: 0.85 }),
    windowSlot: glow(std({ color: "#20170f", emissive: new THREE.Color("#ff9a3c"), emissiveIntensity: 0 }), 0, 0.9),

    lanternRed: glow(
      std({ color: "#d63b26", emissive: new THREE.Color("#ff4a1c"), emissiveIntensity: 0.12, roughness: 0.7 }),
      0.12,
      2.2,
    ),
    lanternPaper: glow(
      std({ color: "#f4e7c9", emissive: new THREE.Color("#ffbe6b"), emissiveIntensity: 0.08, roughness: 0.8 }),
      0.08,
      2.4,
    ),
    lanternFire: glow(std({ color: "#ffd38a", emissive: new THREE.Color("#ffad42"), emissiveIntensity: 0.3 }), 0.3, 3.2),
    forgeFire: glow(std({ color: "#ff8a2a", emissive: new THREE.Color("#ff5a10"), emissiveIntensity: 1.6 }), 1.6, 4),

    rope: std({ color: "#d9c79a", map: strawTexture([4, 1]), roughness: 1 }),
    paper: std({ color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide }),
    cloth: std({ color: "#ffffff", roughness: 0.95, side: THREE.DoubleSide }),

    bark: bumpy(woodTall, 2.4, { color: "#5a4636", roughness: 1 }),
    barkSakura: bumpy(woodTall, 2.4, { color: "#4a3530", roughness: 1 }),
    pine: std({ color: "#2f4d2c", roughness: 0.95, flatShading: true }),
    cedar: std({ color: "#29432b", roughness: 1, flatShading: true }),
    sakura: canopy({ roughness: 0.85 }),
    maple: canopy({ roughness: 0.85 }),
    bambooCulm: std({ color: "#8aa24d", roughness: 0.6 }),
    bambooLeaf: std({ color: "#5e8a3a", roughness: 0.9, side: THREE.DoubleSide }),
    shrub: std({ color: "#3f6331", roughness: 1, flatShading: true }),
    // white base so per-instance colours show true (pine pads, cedar canopies)
    foliage: canopy({ roughness: 0.95 }),
    trunk: bumpy(woodTall, 2.4, { color: "#ffffff", roughness: 1 }),
    petal: std({ color: "#f7c4d2", roughness: 0.8, side: THREE.DoubleSide }),
    lily: std({ color: "#3f7a3a", roughness: 0.7, side: THREE.DoubleSide }),

    water: std({
      color: "#1b3d3f",
      roughness: 0.04,
      metalness: 0,
      normalMap: waterNormalTexture(),
      normalScale: new THREE.Vector2(0.35, 0.35),
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.84,
    }),
    koi: std({ color: "#f07a2a", roughness: 0.5 }),
    koiWhite: std({ color: "#f4f1ea", roughness: 0.5 }),
    mountain: std({ color: "#ffffff", roughness: 1, vertexColors: true }),
    mountainFar: std({ color: "#ffffff", roughness: 1, vertexColors: true }),
    snow: std({ color: "#f3f6f8", roughness: 0.85 }),

    skin: std({ color: "#e2b791", roughness: 0.7 }),
    hair: std({ color: "#161210", roughness: 0.6 }),
    indigo: std({ color: "#2d3c63", roughness: 0.85 }),
    indigoDark: std({ color: "#1d2540", roughness: 0.85 }),
    obi: std({ color: "#b5862d", roughness: 0.7 }),
    straw: std({ color: "#caa86c", map: strawTexture([2, 2]), roughness: 1 }),
  }
  return materials
}

/** Turn lantern, shoji and fire glow up for night and down for day. */
export function applyNight(isNight) {
  getMaterials()
  for (const [material, day, night] of glowing) {
    material.emissiveIntensity = isNight ? night : day
  }
}

// One cached material per colour, for noren, awnings and lanterns in a company's colour.
const tinted = new Map()
export function clothMaterial(color) {
  const key = `cloth:${color}`
  if (!tinted.has(key)) tinted.set(key, std({ color, roughness: 0.95, side: THREE.DoubleSide }))
  return tinted.get(key)
}

export function lanternMaterial(color) {
  const key = `lantern:${color}`
  if (!tinted.has(key)) {
    tinted.set(
      key,
      glow(std({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.12, roughness: 0.7 }), 0.12, 2),
    )
  }
  return tinted.get(key)
}
