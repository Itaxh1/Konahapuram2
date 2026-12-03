import * as THREE from "three"
import {
  TEX_TIER,
  ashlarNormalTexture,
  ashlarTexture,
  barkNormalTexture,
  barkTexture,
  dirtNormalTexture,
  dirtTexture,
  grassNormalTexture,
  grassTexture,
  groundVariationTexture,
  latticeTexture,
  foliageCardTexture,
  leafTexture,
  noiseTexture,
  paversNormalTexture,
  paversTexture,
  plasterNormalTexture,
  plasterTexture,
  shojiTexture,
  stoneNormalTexture,
  stoneTexture,
  strawNormalTexture,
  strawTexture,
  tileNormalTexture,
  tileTexture,
  waterNormalTexture,
  woodNormalTexture,
  woodTexture,
  loadPhotoTextures,
} from "./textures"

// Shared materials, created once on the client. Sharing keeps the GPU from compiling and
// holding hundreds of near-identical materials.

// a low, late-afternoon sun from the west: long shadows that model the buildings
export const SUN_DIRECTION = new THREE.Vector3(-0.78, 0.34, -0.32).normalize()
export const MOON_DIRECTION = new THREE.Vector3(0.45, 0.7, -0.55).normalize()

// Sky colours, used by the sky dome, fog, water reflections and mountain haze so they all agree.
export const SKY = {
  day: { zenith: "#7d96ad", horizon: "#d3cec0", haze: "#b8b5a7", sun: "#ffdcae" },
  night: { zenith: "#02050c", horizon: "#0e1830", haze: "#0f1a34", sun: "#9db3ff" },
}

// Uniforms shared by many shaders: one clock for wind and water, and the sky's current colours.
export const shared = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(0.86, 0.51) },
  uZenith: { value: new THREE.Color(SKY.day.zenith) },
  uHorizon: { value: new THREE.Color(SKY.day.horizon) },
  uHaze: { value: new THREE.Color(SKY.day.haze) },
  uSunDir: { value: SUN_DIRECTION.clone() },
  uSunColor: { value: new THREE.Color(SKY.day.sun) },
  uNight: { value: 0 },
}

// ---------- fog: height-aware, and matched to the sky ----------

// Three mixes fog in after tone mapping, so a fog colour equal to the sky's horizon came out
// darker than the sky itself whenever post-processing was off. Fog here goes through the same
// tone mapping as the surface it covers. It also thins with height, so hill and tree tops stay
// crisp while a low mist gathers along the ground in the distance.
if (typeof window !== "undefined" && !THREE.ShaderChunk.fog_fragment.includes("towardSun")) {
  THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogHeight;
#endif`
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  // world height from the view-space position: the inverse of the view matrix's rotation
  vFogHeight = dot( viewMatrix[ 1 ].xyz, mvPosition.xyz - viewMatrix[ 3 ].xyz );
#endif`
  THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogHeight;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    float mistAmount = clamp( fogDensity * 110.0, 0.0, 0.5 );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    float mistAmount = 0.15;
  #endif
  fogFactor *= mix( 1.0, 0.5, smoothstep( 3.0, 50.0, vFogHeight ) );
  float mist = ( 1.0 - smoothstep( -0.5, 7.0, vFogHeight ) ) * smoothstep( 30.0, 150.0, vFogDepth ) * mistAmount;
  fogFactor = max( fogFactor, mist );
  vec3 fogOut = fogColor;
  // looking toward the sun, the haze lights up (forward scattering), as it does at golden hour
  #if defined( STANDARD ) && NUM_DIR_LIGHTS > 0
    float towardSun = max( dot( normalize( - vViewPosition ), directionalLights[ 0 ].direction ), 0.0 );
    fogOut += fogColor * directionalLights[ 0 ].color * ( 0.16 * pow( towardSun, 8.0 ) + 0.035 * pow( towardSun, 2.0 ) );
  #endif
  #if defined( TONE_MAPPING )
    fogOut = toneMapping( fogOut );
  #endif
  fogOut = linearToOutputTexel( vec4( fogOut, 1.0 ) ).rgb;
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogOut, fogFactor );
#endif`
}

let materials = null

const std = (opts) => new THREE.MeshStandardMaterial(opts)
const nrm = (normalMap, scale = 1) => ({ normalMap, normalScale: new THREE.Vector2(scale, scale) })

// ---------- ground ----------

/**
 * The whole ground in one material: grass, worn grass and earth paths, blended by the painted
 * layout mask and sampled in world space, at two scales and angles so the tiles never line up.
 * The mask arrives later from <Ground>, which knows the path layout.
 */
function groundMaterial() {
  const m = std({ color: "#ffffff", roughness: 1 })
  const uniforms = {
    uGrass: { value: grassTexture() },
    uGrassN: { value: grassNormalTexture() },
    uDirt: { value: dirtTexture() },
    uDirtN: { value: dirtNormalTexture() },
    uVariation: { value: groundVariationTexture() },
    uNoise: { value: noiseTexture() },
    uMask: { value: null },
    // photo grass and earth, for close-up detail; uPhoto fades them in once they've loaded
    uGrassPhoto: { value: grassTexture() },
    uDirtPhoto: { value: dirtTexture() },
    uGrassAvg: { value: new THREE.Vector3(1, 1, 1) },
    uDirtAvg: { value: new THREE.Vector3(1, 1, 1) },
    uPhoto: { value: 0 },
    uFlowers: { value: grassTexture() },
    uFlowersOn: { value: 0 },
  }
  m.userData.uniforms = uniforms
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vGroundPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;")
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
#define TIER ${TEX_TIER}
uniform sampler2D uGrass;
uniform sampler2D uGrassN;
uniform sampler2D uDirt;
uniform sampler2D uDirtN;
uniform sampler2D uVariation;
uniform sampler2D uNoise;
uniform sampler2D uMask;
uniform sampler2D uGrassPhoto;
uniform sampler2D uDirtPhoto;
uniform vec3 uGrassAvg;
uniform vec3 uDirtAvg;
uniform float uPhoto;
uniform sampler2D uFlowers;
uniform float uFlowersOn;
varying vec3 vGroundPos;
float groundDirt;
float groundWet;
float groundPuddle;
vec2 groundGp;`,
      )
      .replace(
        "#include <map_fragment>",
        `{
  vec2 gp = vGroundPos.xz;
  groundGp = gp;
  vec3 var1 = texture2D(uVariation, gp / 130.0).rgb;
  vec3 var2 = texture2D(uVariation, gp / 470.0 + 0.37).rgb;
  vec4 fine = texture2D(uNoise, gp / 7.0);
  vec3 grass = texture2D(uGrass, gp / 10.0).rgb;
  vec3 dirt = texture2D(uDirt, gp / 5.0).rgb;
  #if TIER > 0
  // a second, rotated sample at another scale hides the tile repeat
  vec3 grass2 = texture2D(uGrass, mat2(0.8, -0.6, 0.6, 0.8) * gp / 23.0).rgb;
  grass = mix(grass, grass2, 0.25 + 0.5 * smoothstep(0.3, 0.7, fine.b));
  vec3 dirt2 = texture2D(uDirt, mat2(0.6, 0.8, -0.8, 0.6) * gp / 11.0).rgb;
  dirt = mix(dirt, dirt2, 0.3);
  #endif
  #if TIER > 0
  // photographic detail: blades, clover and pebbles up close, at two scales and angles. Only the
  // photo's variation is borrowed (divided by its average colour), so the village keeps its palette.
  vec3 gph = texture2D(uGrassPhoto, gp / 2.6).rgb;
  vec3 gph2 = texture2D(uGrassPhoto, mat2(0.6, -0.8, 0.8, 0.6) * gp / 6.3).rgb;
  const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
  float gDetail = clamp(dot(mix(gph, gph2, 0.4), LUM) / dot(uGrassAvg, LUM), 0.35, 2.2);
  grass *= mix(1.0, gDetail, uPhoto * 0.8);
  vec3 dph = texture2D(uDirtPhoto, gp / 2.2).rgb;
  vec3 dph2 = texture2D(uDirtPhoto, mat2(0.8, 0.6, -0.6, 0.8) * gp / 5.1).rgb;
  float dDetail = clamp(dot(mix(dph, dph2, 0.35), LUM) / dot(uDirtAvg, LUM), 0.35, 2.2);
  dirt *= mix(1.0, dDetail, uPhoto * 0.85);
  #endif
  grass *= mix(0.72, 1.18, var1.r) * mix(0.85, 1.1, var2.r);
  grass = mix(grass, grass * vec3(1.32, 1.12, 0.62), clamp(var1.g * 0.9 + var2.g * 0.4, 0.0, 0.85));
  grass = mix(grass, grass * vec3(0.8, 1.06, 0.74), var1.b * 0.6);
  vec3 lay = texture2D(uMask, gp / 300.0 + 0.5).rgb;
  #if TIER > 0
  // wildflower meadows in drifts across the grass, away from the paths
  float meadow = smoothstep(0.52, 0.7, texture2D(uVariation, gp / 61.0 + 0.71).b) * (1.0 - lay.b) * uFlowersOn;
  vec3 fl = texture2D(uFlowers, gp / 3.4).rgb;
  grass = mix(grass, fl * (dot(grass, vec3(0.2126, 0.7152, 0.0722)) / 0.17), meadow * 0.85);
  #endif
  // worn grass along the paths: duller and browner
  grass = mix(grass, grass * vec3(1.06, 0.97, 0.76), lay.b * 0.6);
  // the edge of the earth wanders, so paths read as trodden rather than painted on
  groundDirt = smoothstep(0.3, 0.6, lay.g + (fine.r - 0.5) * 0.42 + (fine.g - 0.5) * 0.12);
  dirt *= mix(0.82, 1.04, smoothstep(0.45, 0.85, lay.g)) * mix(0.9, 1.06, var1.r);
  // rain-soaked ruts: wet, darker mud with standing puddles in the middle of the trodden earth
  float pn = texture2D(uNoise, gp / 11.0).r * 0.62 + texture2D(uNoise, gp / 3.7 + 0.3).g * 0.38;
  float core = groundDirt * smoothstep(0.5, 0.8, lay.g);
  groundWet = smoothstep(0.5, 0.6, pn) * core;
  groundPuddle = smoothstep(0.6, 0.625, pn) * core;
  dirt *= 1.0 - groundWet * 0.42;
  dirt = mix(dirt, vec3(0.05, 0.048, 0.042), groundPuddle * 0.85);
  diffuseColor.rgb *= mix(grass, dirt, groundDirt);
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.42, groundWet);
roughnessFactor = mix(roughnessFactor, 0.03, groundPuddle);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{
  vec3 gn = texture2D(uGrassN, groundGp / 10.0).xyz * 2.0 - 1.0;
  vec3 dn = texture2D(uDirtN, groundGp / 5.0).xyz * 2.0 - 1.0;
  vec3 tn = normalize(mix(gn * vec3(0.8, 0.8, 1.0), dn, groundDirt));
  // standing water lies flat, with only a faint ripple
  tn = normalize(mix(tn, vec3(0.0, 0.0, 1.0), groundPuddle * 0.92));
  // texture u runs along world x and v along world z; the ground faces up
  normal = normalize((viewMatrix * vec4(tn.x, tn.z, tn.y, 0.0)).xyz);
}`,
      )
  }
  m.customProgramCacheKey = () => `ground${TEX_TIER}`
  return m
}

/** Give the ground its painted layout (from groundMaskTexture). */
export function setGroundMask(texture) {
  getMaterials().grass.userData.uniforms.uMask.value = texture
}

// ---------- architecture: box mapping and weathering ----------

const SURFACE_PARS = `
uniform vec2 uBoxScale;
uniform float uGrime;
uniform float uMoss;
uniform sampler2D uNoise;
varying vec3 vBoxPos;
varying vec3 vBoxNormal;
varying vec3 vWeatherPos;
varying vec3 vWeatherN;
vec2 boxUv;`

const WEATHER = `
{
  vec3 wp = vWeatherPos;
  float n1 = texture2D(uNoise, wp.xz * 0.19 + wp.y * 0.07).r;
  float n2 = texture2D(uNoise, vec2(wp.x + wp.z, wp.y) * 0.9).g;
  // a damp, darker band at the foot of walls, with a ragged top edge
  float foot = (1.0 - smoothstep(0.0, uGrime * (0.55 + n1 * 0.9), wp.y)) * step(0.001, uGrime);
  diffuseColor.rgb *= 1.0 - foot * (0.28 + n2 * 0.18);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.24, 0.1) * (0.5 + dot(diffuseColor.rgb, vec3(0.4))), foot * 0.35 * n2);
  // moss gathers on faces that look up at the sky
  float up = smoothstep(0.5, 0.92, vWeatherN.y) * uMoss;
  // a finer layer too, so small things (lantern caps, pebbles) get patches rather than all or nothing
  float n3 = texture2D(uNoise, wp.xz * 1.4 + wp.y * 0.6).b;
  float mossAmt = up * smoothstep(0.5, 0.72, n1 * 0.45 + n2 * 0.4 + n3 * 0.35 - 0.1);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.16, 0.06) * (0.7 + n2 * 0.5), mossAmt);
}`

/**
 * Box mapping and weathering for buildings, stones and props.
 * box: [tile width, tile height] in world units. Each triangle takes the texture projected along its
 * dominant axis in the mesh's own space, so a long beam and a small block get the same texel size
 * and nothing stretches, whatever the geometry's uvs are.
 * grime: height of the damp band at the foot of walls. moss: how much moss collects on top faces.
 */
function surface(m, { box = [1, 1], grime = 0, moss = 0 } = {}) {
  const uniforms = {
    uBoxScale: { value: new THREE.Vector2(1 / box[0], 1 / box[1]) },
    uGrime: { value: grime },
    uMoss: { value: moss },
    uNoise: { value: noiseTexture() },
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vBoxPos;
varying vec3 vBoxNormal;
varying vec3 vWeatherPos;
varying vec3 vWeatherN;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vBoxPos = position;
vBoxNormal = normal;
vec4 weatherPos = vec4(transformed, 1.0);
vec3 weatherN = objectNormal;
#ifdef USE_INSTANCING
weatherPos = instanceMatrix * weatherPos;
weatherN = mat3(instanceMatrix) * weatherN;
#endif
vWeatherPos = (modelMatrix * weatherPos).xyz;
vWeatherN = normalize(mat3(modelMatrix) * weatherN);`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SURFACE_PARS}`)
      .replace(
        "void main() {",
        `void main() {
{
  // the face's own normal, constant per triangle, picks the projection, so faces never smear
  vec3 faceN = abs(cross(dFdx(vBoxPos), dFdy(vBoxPos)));
  vec3 s = sign(vBoxNormal + 1e-4);
  if (faceN.x >= faceN.y && faceN.x >= faceN.z) boxUv = vec2(-s.x * vBoxPos.z, vBoxPos.y);
  else if (faceN.z >= faceN.y) boxUv = vec2(s.z * vBoxPos.x, vBoxPos.y);
  else boxUv = vec2(vBoxPos.x, -s.y * vBoxPos.z);
  boxUv *= uBoxScale;
}`,
      )
      .replace("#include <map_fragment>", THREE.ShaderChunk.map_fragment.replaceAll("vMapUv", "boxUv") + WEATHER)
      .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replaceAll("vNormalMapUv", "boxUv"))
      .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replaceAll("vNormalMapUv", "boxUv"))
  }
  // the injected code is the same for every surface; only uniforms differ
  m.customProgramCacheKey = () => "surface"
  return m
}

// ---------- foliage: wind, leaf detail and light through the leaves ----------

const WIND_PARS = `
uniform float uTime;
uniform vec2 uWind;
uniform float uSwayK;
uniform float uFlutter;`

// Sway grows with the square of height above the ground, so trunks stay planted, tall bamboo
// bends, and branches, nodes and leaves at the same height move together.
const WIND_VERTEX = `
{
  vec4 windPos = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mat3 windBasis = mat3(modelMatrix) * mat3(instanceMatrix);
  windPos = instanceMatrix * windPos;
  #else
  mat3 windBasis = mat3(modelMatrix);
  #endif
  windPos = modelMatrix * windPos;
  float phase = dot(windPos.xz, vec2(0.21, 0.17));
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 + windPos.x * 0.031 + windPos.z * 0.023);
  float sway = (sin(uTime * 1.3 + phase) * 0.7 + sin(uTime * 2.7 + phase * 1.9) * 0.3) * gust;
  float h = max(windPos.y, 0.0);
  vec3 offset = vec3(uWind.x, 0.0, uWind.y) * sway * uSwayK * h * h;
  transformed += inverse(windBasis) * offset;
  // leaves flutter on their own, faster and smaller
  transformed += normal * sin(uTime * 5.3 + dot(position, vec3(9.1, 7.3, 8.7)) + phase * 3.0) * uFlutter * gust;
}`

function windy(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms, { uTime: shared.uTime, uWind: shared.uWind })
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${WIND_PARS}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>\n${WIND_VERTEX}`)
}

/** Any material that should move in the wind (bamboo, bark). */
function swaying(m, { k, flutter = 0 }) {
  const uniforms = { uSwayK: { value: k }, uFlutter: { value: flutter } }
  m.onBeforeCompile = (shader) => windy(shader, uniforms)
  m.customProgramCacheKey = () => "sway"
  return m
}

/**
 * Canopy materials: white so per-instance colours show, a leafy texture, and vertex colours that
 * darken the underside of each clump. The colour is pushed above 1 to make up for the texture's
 * darkening. The texture is projected three ways in the clump's own space (one way on low), so it
 * never smears down the sides, and sunlight glows through the leaves when you look towards the sun.
 */
function canopy(opts, { k = 0.004, flutter = 0.03, translucency = 1, leafScale = 0.85 } = {}) {
  const leaves = leafTexture([1, 1])
  const m = std({ map: leaves, roughness: 0.9, vertexColors: true, ...opts })
  m.color.setRGB(1.55, 1.55, 1.55)
  const triplanar = TEX_TIER > 0
  const uniforms = {
    uSwayK: { value: k },
    uFlutter: { value: flutter },
    uTranslucency: { value: translucency },
    uLeafScale: { value: leafScale },
  }
  m.onBeforeCompile = (shader) => {
    windy(shader, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLeafPos;\nvarying vec3 vLeafN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLeafPos = position;\nvLeafN = normal;")
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTranslucency;
uniform float uLeafScale;
varying vec3 vLeafPos;
varying vec3 vLeafN;`,
      )
      .replace(
        "#include <map_fragment>",
        triplanar
          ? `{
  vec3 tw = pow(abs(normalize(vLeafN)), vec3(4.0));
  tw /= tw.x + tw.y + tw.z;
  vec3 p = vLeafPos * uLeafScale;
  vec4 tx = texture2D(map, p.zy) * tw.x + texture2D(map, p.xz + 0.31) * tw.y + texture2D(map, p.xy + 0.67) * tw.z;
  diffuseColor *= tx;
}`
          : `{
  vec4 tx = texture2D(map, vMapUv);
  diffuseColor *= tx;
}`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 L = directionalLights[0].direction;
  vec3 V = normalize(vViewPosition);
  float back = pow(saturate(dot(V, -L)), 3.0);
  float wrap = saturate(-dot(normal, L));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * (back * 0.5 + wrap * 0.16) * uTranslucency;
}
#endif`,
      )
  }
  m.customProgramCacheKey = () => `canopy${triplanar ? 3 : 1}`
  return m
}

/**
 * Leaf cards: crossed, cut-out quads of a leaf or needle spray. The geometry's normals point out
 * from each clump's centre, so a clump shades like a soft ball while its edge stays ragged and
 * see-through. Back faces keep those normals (no flip), sunlight glows through from behind, and
 * the cut-out edge is held up in the distance so far trees don't thin to nothing as the texture
 * shrinks.
 */
function leafCards(kind, { k = 0.004, flutter = 0.02, translucency = 1, bright = 1.3 } = {}) {
  const m = std({ map: foliageCardTexture(kind), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true })
  m.color.setRGB(bright, bright, bright)
  const uniforms = { uSwayK: { value: k }, uFlutter: { value: flutter }, uTranslucency: { value: translucency } }
  m.onBeforeCompile = (shader) => {
    windy(shader, uniforms)
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uTranslucency;")
      .replace(
        "#include <alphatest_fragment>",
        `{
  vec2 texel = vMapUv * 512.0;
  float lod = log2(max(max(length(dFdx(texel)), length(dFdy(texel))), 1.0));
  diffuseColor.a *= 1.0 + lod * 0.32;
}
#include <alphatest_fragment>`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
#ifdef DOUBLE_SIDED
  normal *= faceDirection;
#endif`,
      )
      .replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  vec3 L = directionalLights[0].direction;
  vec3 V = normalize(vViewPosition);
  float back = pow(saturate(dot(V, -L)), 3.0);
  float wrap = saturate(-dot(normal, L));
  reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * (back * 0.6 + wrap * 0.22) * uTranslucency;
}
#endif`,
      )
  }
  m.customProgramCacheKey = () => "leafcards"
  return m
}

// ---------- water ----------

/**
 * The koi pond: two drifting ripple layers, a sky reflection that strengthens at grazing angles
 * (fresnel), deeper colour towards the middle and a band of foam where the water meets the stones.
 * radius: the pond's radius in its own space, for the depth and shore effects.
 */
function pondMaterial(radius) {
  const m = std({
    color: "#ffffff",
    roughness: 0.06,
    metalness: 0,
    normalMap: waterNormalTexture(),
    envMapIntensity: 0.25,
    transparent: true,
    depthWrite: false,
  })
  const uniforms = {
    uRadius: { value: radius },
    uDeep: { value: new THREE.Color("#0f2a2b") },
    uShallow: { value: new THREE.Color("#3f5a45") },
    uNoise: { value: noiseTexture() },
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uTime: shared.uTime,
      uZenith: shared.uZenith,
      uHorizon: shared.uHorizon,
      uNight: shared.uNight,
    })
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPondWorld;\nvarying vec2 vPondLocal;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvPondWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPondLocal = position.xy;")
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uTime;
uniform float uRadius;
uniform float uNight;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform sampler2D uNoise;
varying vec3 vPondWorld;
varying vec2 vPondLocal;
vec3 pondN;
float pondR;`,
      )
      .replace(
        "#include <map_fragment>",
        `pondR = length(vPondLocal) / uRadius;
float deep = 1.0 - smoothstep(0.25, 0.97, pondR);
diffuseColor.rgb = mix(uShallow, uDeep, deep);
diffuseColor.a = mix(0.62, 0.93, deep);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `{
  vec2 wp = vPondWorld.xz;
  vec3 n1 = texture2D(normalMap, wp * 0.13 + uTime * vec2(0.012, 0.007)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(normalMap, wp * 0.37 + uTime * vec2(-0.018, 0.011)).xyz * 2.0 - 1.0;
  vec3 tn = normalize(vec3((n1.xy + n2.xy) * 0.45, 1.0));
  pondN = normalize(vec3(tn.x, tn.z, tn.y));
  normal = normalize((viewMatrix * vec4(pondN, 0.0)).xyz);
}`,
      )
      .replace(
        "#include <opaque_fragment>",
        `{
  vec3 V = normalize(cameraPosition - vPondWorld);
  float F = 0.02 + 0.98 * pow(1.0 - saturate(dot(pondN, V)), 5.0);
  vec3 R = reflect(-V, pondN);
  vec3 sky = mix(uHorizon, uZenith, pow(saturate(R.y), 0.6));
  outgoingLight = mix(outgoingLight, sky, clamp(F, 0.0, 1.0) * 0.85);
  diffuseColor.a = max(diffuseColor.a, F);
  // foam where ripples meet the shore
  float n = texture2D(uNoise, vPondWorld.xz * 0.45 + uTime * 0.02).r;
  float foam = smoothstep(0.88, 0.985, pondR) * smoothstep(0.42, 0.7, n + (pondR - 0.9) * 2.0);
  vec3 foamCol = mix(vec3(0.82, 0.86, 0.84), vec3(0.07, 0.09, 0.14), uNight);
  outgoingLight = mix(outgoingLight, foamCol, foam * 0.75);
  diffuseColor.a = max(diffuseColor.a, foam * 0.9);
}
#include <opaque_fragment>`,
      )
  }
  m.customProgramCacheKey = () => "pond"
  return m
}

// ---------- distant mountains ----------

// Aerial perspective: distant slopes take on the sky's haze, more so low down where the air is
// thicker, so the ranges read as far away while their peaks keep their shape and colour.
function mountainMaterial() {
  // little sky fill, so the shaded side of each ridge stays dark and the ranges keep their form
  const m = std({ color: "#ffffff", roughness: 1, vertexColors: true, fog: false, envMapIntensity: 0.35 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uHaze = shared.uHaze
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMtnPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvMtnPos = (modelMatrix * vec4(transformed, 1.0)).xyz;")
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uHaze;\nvarying vec3 vMtnPos;")
      .replace(
        "#include <opaque_fragment>",
        `{
  float dist = length(vMtnPos.xz - cameraPosition.xz);
  float low = exp(-max(vMtnPos.y, 0.0) / 55.0);
  float haze = (1.0 - exp(-dist * 0.0017)) * mix(0.5, 1.0, low) + low * 0.06;
  outgoingLight = mix(outgoingLight, uHaze, clamp(haze, 0.0, 0.85));
}
#include <opaque_fragment>`,
      )
  }
  m.customProgramCacheKey = () => "mountain"
  return m
}

// ---------- cloth that moves ----------

const CLOTH_VERTEX = `
{
  // pinned along the top edge (uv.y = 1), swinging more towards the hem
  float hang = 1.0 - uv.y;
  float ph = uTime * 2.1 + (modelMatrix[3].x + modelMatrix[3].z) * 0.9 + position.x * 2.6;
  float wave = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.4;
  // only ever pushed backwards, so text printed on the front stays in front
  transformed.z += (wave * 0.5 + 0.5) * hang * hang * uClothAmp;
}`

function cloth(m, amp = 0.05) {
  const uniforms = { uClothAmp: { value: amp } }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uTime: shared.uTime })
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uClothAmp;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${CLOTH_VERTEX}`)
  }
  m.customProgramCacheKey = () => "cloth"
  return m
}

// ---------- the material set ----------

// Materials that glow at night. [material, day intensity, night intensity]
const glowing = []

function glow(material, day, night) {
  glowing.push([material, day, night])
  return material
}

const WOOD_BOX = [1.6, 3.2]
const woodSurface = (color, roughness, grime = 0.5) =>
  surface(std({ color, map: woodTexture(), ...nrm(woodNormalTexture(), 0.9), roughness }), { box: WOOD_BOX, grime })

export function getMaterials() {
  if (materials) return materials
  materials = buildMaterials()
  lampLitShoji(materials.shoji)
  return materials
}

// paper screens glow brightest where the lamp behind them stands, and fade toward the frame
function lampLitShoji(shoji) {
  shoji.side = THREE.DoubleSide
  const prev = shoji.onBeforeCompile
  shoji.onBeforeCompile = (shader, renderer) => {
    prev && prev(shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vLampX;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLampX = 0.5 + 0.26 * sin(dot(modelMatrix[3].xyz, vec3(0.83, 0.67, 0.37)));")
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLampX;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
  vec2 lampOffset = (vEmissiveMapUv - vec2(vLampX, 0.43)) * vec2(2.8, 2.1);
  totalEmissiveRadiance *= mix(0.32, 2.15, exp(-dot(lampOffset, lampOffset)));
#endif`,
      )
  }
  const key = shoji.customProgramCacheKey?.bind(shoji)
  shoji.customProgramCacheKey = () => (key ? key() : "") + "shoji-lamp"
}

function buildMaterials() {
  if (materials) return materials
  const stoneSurface = (color, opts = {}) =>
    surface(std({ color, map: stoneTexture(), ...nrm(stoneNormalTexture(), 1), roughness: 0.92, ...opts.material }), {
      box: [1.5, 1.5],
      grime: 0.3,
      moss: 0.55,
      ...opts.surface,
    })
  const ashlar = (color, opts = {}) =>
    surface(std({ color, map: ashlarTexture(), ...nrm(ashlarNormalTexture(), 1), roughness: 0.9 }), { box: [2.4, 1.2], grime: 0.45, moss: 0.3, ...opts })
  const plaster = (color) => surface(std({ color, map: plasterTexture(), ...nrm(plasterNormalTexture(), 0.8), roughness: 0.95 }), { box: [2, 2], grime: 0.8 })
  const roof = (map, normal, opts) => std({ map, ...nrm(normal, 0.9), side: THREE.DoubleSide, ...opts })
  const bark = (color) =>
    swaying(std({ color, map: barkTexture([1, 2]), ...nrm(barkNormalTexture([1, 2]), 1.1), roughness: 1 }), { k: 0.004 })
  // lacquered wood: smooth, but the grain still shows through the paint
  const lacquered = (color, roughness) =>
    surface(std({ color, roughness, ...nrm(woodNormalTexture(), 0.3) }), { box: WOOD_BOX })

  materials = {
    grass: groundMaterial(),
    dirt: std({ color: "#c7b391", map: dirtTexture(), ...nrm(dirtNormalTexture(), 1), roughness: 1 }),
    plaza: std({ color: "#ffffff", map: paversTexture([5, 5]), ...nrm(paversNormalTexture([5, 5]), 1.1), roughness: 0.86 }),
    pavers: std({ color: "#ffffff", map: paversTexture([2, 2]), ...nrm(paversNormalTexture([2, 2]), 1.1), roughness: 0.86 }),

    woodDark: woodSurface("#5b3a24", 0.82),
    woodMid: woodSurface("#8a5c3a", 0.78),
    woodLight: woodSurface("#c49a6c", 0.72),
    woodCharred: woodSurface("#2b2420", 0.9, 0.9),
    vermilion: lacquered("#c23d27", 0.42),
    vermilionDark: lacquered("#8e2a1b", 0.6),
    lacquer: std({ color: "#1d1917", roughness: 0.3 }),
    gold: std({ color: "#c9a14a", metalness: 0.85, roughness: 0.32 }),
    bronze: surface(std({ color: "#5c4a33", metalness: 0.7, roughness: 0.5 }), { moss: 0.5 }),
    iron: std({ color: "#3a3a3c", metalness: 0.75, roughness: 0.5 }),

    plaster: plaster("#f1ece2"),
    plasterWarm: plaster("#e8dcc4"),
    stone: stoneSurface("#a29d93"),
    stoneDark: ashlar("#77736b"),
    stoneBase: ashlar("#b3ada2"),
    rock: stoneSurface("#7d7a72", { material: { roughness: 0.96, flatShading: true }, surface: { box: [1.2, 1.2], moss: 1 } }),
    // small loose stones: lighter granite, faceted, with a little moss on top
    pebble: stoneSurface("#b4aea3", { material: { flatShading: true }, surface: { box: [0.6, 0.6], moss: 0.6, grime: 0 } }),
    moss: std({ color: "#4f6b2f", map: leafTexture([3, 3]), roughness: 1 }),

    roofTile: roof(tileTexture(), tileNormalTexture(), { color: "#4a5059", roughness: 0.55 }),
    roofTileDark: roof(tileTexture(), tileNormalTexture(), { color: "#33373d", roughness: 0.55 }),
    roofCopper: roof(tileTexture(), tileNormalTexture(), { color: "#5f9a88", roughness: 0.5, metalness: 0.25 }),
    roofBark: roof(strawTexture([2, 2]), strawNormalTexture([2, 2]), { color: "#6e4a33", roughness: 0.95 }),
    thatch: roof(strawTexture([3, 3]), strawNormalTexture([3, 3]), { color: "#968f7f", roughness: 1 }),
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
    paper: cloth(std({ color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide }), 0.06),
    cloth: std({ color: "#ffffff", roughness: 0.95, side: THREE.DoubleSide }),

    bark: bark("#5a4636"),
    barkSakura: bark("#4a3530"),
    // blossom and maple leaves read as soft clusters, so a larger, gentler pattern than the pines
    sakura: canopy({ roughness: 0.85 }, { leafScale: 0.5 }),
    maple: canopy({ roughness: 0.85 }, { leafScale: 0.6 }),
    bambooCulm: swaying(std({ color: "#8aa24d", roughness: 0.5 }), { k: 0.0028 }),
    bambooLeaf: swaying(std({ color: "#5e8a3a", roughness: 0.8, side: THREE.DoubleSide }), { k: 0.0028, flutter: 0.04 }),
    // white base so per-instance colours show true (pine pads, cedar canopies)
    foliage: canopy({ roughness: 0.95 }, { k: 0.0008, flutter: 0.015, translucency: 0.6 }),
    // leaf cards for trees and shrubs (see leafCards)
    sakuraCards: leafCards("blossom", { flutter: 0.02, bright: 1.15 }),
    mapleCards: leafCards("maple", { flutter: 0.025, bright: 1.2 }),
    leafCards: leafCards("broad", { k: 0.002, flutter: 0.015, bright: 1.35 }),
    needleCards: leafCards("needle", { k: 0.0008, flutter: 0.01, translucency: 0.5, bright: 1.6 }),
    trunk: swaying(std({ color: "#ffffff", map: barkTexture([1, 3]), ...nrm(barkNormalTexture([1, 3]), 1.1), roughness: 1 }), { k: 0.0008 }),
    petal: std({ color: "#f7c4d2", roughness: 0.8, side: THREE.DoubleSide }),
    lily: std({ color: "#3f7a3a", roughness: 0.55, side: THREE.DoubleSide }),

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
    pond: pondMaterial(8),
    koi: std({ color: "#f07a2a", roughness: 0.4 }),
    koiWhite: std({ color: "#f4f1ea", roughness: 0.4 }),
    mountain: mountainMaterial(),
    mountainFar: mountainMaterial(),
    snow: std({ color: "#f3f6f8", roughness: 0.85 }),

    skin: std({ color: "#e2b791", roughness: 0.7 }),
    hair: std({ color: "#161210", roughness: 0.6 }),
    indigo: std({ color: "#2d3c63", roughness: 0.85 }),
    indigoDark: std({ color: "#1d2540", roughness: 0.85 }),
    obi: std({ color: "#b5862d", roughness: 0.7 }),
    pack: std({ color: "#7a3b2e", roughness: 0.75 }),
    straw: std({ color: "#caa86c", map: strawTexture([2, 2]), roughness: 1 }),
  }
  return materials
}

/** Turn lantern, shoji and fire glow up for night and down for day, and switch the sky colours. */
export function applyNight(isNight) {
  getMaterials()
  for (const [material, day, night] of glowing) {
    material.emissiveIntensity = isNight ? night : day
  }
  const sky = isNight ? SKY.night : SKY.day
  shared.uZenith.value.set(sky.zenith)
  shared.uHorizon.value.set(sky.horizon)
  shared.uHaze.value.set(sky.haze)
  shared.uSunColor.value.set(sky.sun)
  shared.uSunDir.value.copy(isNight ? MOON_DIRECTION : SUN_DIRECTION)
  shared.uNight.value = isNight ? 1 : 0
}

// One cached material per colour, for awnings and lanterns in a company's colour.
const tinted = new Map()
export function clothMaterial(color) {
  const key = `cloth:${color}`
  if (!tinted.has(key)) tinted.set(key, std({ color, roughness: 0.95, side: THREE.DoubleSide }))
  return tinted.get(key)
}

/** Hanging cloth (noren, stall flaps) that stirs in the breeze. Give the plane a few rows of segments. */
export function bannerMaterial(color) {
  const key = `banner:${color}`
  if (!tinted.has(key)) tinted.set(key, cloth(std({ color, roughness: 0.95, side: THREE.DoubleSide })))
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

/**
 * Bring in the photo textures (see loadPhotoTextures): photographic grass and earth detail on the
 * ground, and woven indigo cloth on the traveller's kimono. Average colours were measured offline.
 */
const PHOTO_AVG = { grass: [0.09, 0.242, 0.009], dirt: [0.372, 0.221, 0.102] }
// photo textures other modules want (the bandits' sashiko robes): handed over once they arrive
const photos = {}
const photoWaiters = {}
export function whenPhoto(name, fn) {
  if (photos[name]) fn(photos[name])
  else (photoWaiters[name] ||= []).push(fn)
}

let photosLoading = null

/** Swap in the photo textures, once. `fade`: blend the ground photos in, for when they arrive on screen. */
export function applyPhotoTextures({ fade = true } = {}) {
  photosLoading ??= loadPhotos(fade)
  return photosLoading
}

function loadPhotos(fade) {
  const m = getMaterials()
  return loadPhotoTextures((name, tex) => {
    photos[name] = tex
    ;(photoWaiters[name] || []).forEach((fn) => fn(tex))
    delete photoWaiters[name]
    const u = m.grass.userData.uniforms
    if (name === "grass") {
      u.uGrassPhoto.value = tex
      u.uGrassAvg.value.set(...PHOTO_AVG.grass)
    } else if (name === "dirt") {
      u.uDirtPhoto.value = tex
      u.uDirtAvg.value.set(...PHOTO_AVG.dirt)
    } else if (name === "flowers") {
      u.uFlowers.value = tex
      u.uFlowersOn.value = 1
      return
    } else if (name === "hat") {
      tex.repeat.set(3, 3)
      m.straw.map = tex
      m.straw.needsUpdate = true
      return
    } else if (name === "kimono") {
      tex.repeat.set(2, 2)
      m.indigo.map = tex
      m.indigo.color.set("#c9d2ec")
      m.indigo.needsUpdate = true
      return
    } else if (name === "hakama") {
      // striped hakama cloth: a grey detail map, tinted back to the dark indigo
      tex.repeat.set(2, 2)
      m.indigoDark.map = tex
      m.indigoDark.color.set("#2b3459")
      m.indigoDark.needsUpdate = true
      return
    } else if (name === "leather") {
      m.pack.map = tex
      m.pack.color.set("#ffffff")
      m.pack.needsUpdate = true
      return
    } else if (name === "sashiko") {
      return
    }
    // fade in once both ground photos have arrived
    if (u.uGrassAvg.value.x !== 1 && u.uDirtAvg.value.x !== 1) {
      if (!fade) {
        u.uPhoto.value = 1
        return
      }
      const start = performance.now()
      const step = () => {
        u.uPhoto.value = Math.min(1, (performance.now() - start) / 1200)
        if (u.uPhoto.value < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }
  })
}
