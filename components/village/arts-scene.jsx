"use client"

// The ninja arts in the scene: shuriken that spin through the air, a spiral orb of wind, a palm
// crackling with lightning, and the bursts when they hit. Plus the training ground at the north end
// of the village, with straw dummies to practise on and a rack of weapons.

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { useFrame } from "@react-three/fiber"
import { Billboard, Text } from "@react-three/drei"
import * as THREE from "three"
import { getMaterials } from "./materials"
import { Collider } from "./props"
import { ARTS, actor, getArts, getServerArts, pending, shake, subscribeArts, targets } from "./combat"
import { ROOMS, achieve } from "./interior-state"
import { LOCATIONS } from "./locations"
import { SECRETS } from "./secrets"
import { sfx } from "./sfx"
import { Bonfire } from "./fire"
import { Near } from "./near"

const TMP = new THREE.Vector3()

/** a point relative to the player: x to their side, y up, z ahead */
const SEG = new THREE.Vector3()
const VIEW = new THREE.Vector3()
const SIDE = new THREE.Vector3()

function fromActor(x, y, z, out = new THREE.Vector3()) {
  const s = Math.sin(actor.heading)
  const c = Math.cos(actor.heading)
  return out.set(actor.x + x * c + z * s, actor.y + y, actor.z - x * s + z * c)
}

function hitAround(pos, radius, kind, dir) {
  let any = false
  targets.forEach((t, id) => {
    const dy = Math.abs(pos.y - (t.y ?? 1.1))
    if (dy < 1.4 && Math.hypot(pos.x - t.x, pos.z - t.z) < radius + (t.r ?? 0.6)) {
      t.hit(kind, dir)
      any = true
      if (id.startsWith("v:")) achieve("spar")
    }
  })
  return any
}

// ---------- effects: sparks and glows, lightning, shockwaves ----------

// colours, linear, scaled by an intensity where used (above 1 glows through the bloom)
const WHITE = [1, 1, 1]
const WIND = [0.42, 0.78, 1.6]
const BOLT = [0.55, 0.8, 1.8]
const SPARK = [0.8, 0.95, 1.6]
const EMBER = [1.6, 0.85, 0.35]
const STEEL = [0.75, 0.85, 1.1]

const R = () => Math.random() - 0.5
/** a random direction */
function randomDir(out) {
  do out.set(R(), R(), R())
  while (out.lengthSq() > 0.25 || out.lengthSq() < 1e-4)
  return out.normalize()
}

/** how many to spawn this frame for `rate` a second: the same density at any frame rate */
function due(acc, key, rate, dt) {
  acc[key] = (acc[key] ?? 0) + rate * dt
  const n = Math.floor(acc[key])
  acc[key] -= n
  return n
}

const MAX_PARTS = 640

// Every spark, streak and glow in one draw. A streak is a ribbon facing the camera, from where the
// particle was (stretch) seconds ago to where it is: bright at its head, fading back. Glows (no
// stretch) are soft round sprites.
const PART_VERTEX = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iCol;
attribute vec2 iSize;
varying vec2 vUv;
varying vec4 vCol;
varying float vStreak;
void main() {
  vec3 head = (viewMatrix * vec4(iPos, 1.0)).xyz;
  vec3 axis = (viewMatrix * vec4(iVel, 0.0)).xyz * iSize.y;
  vec3 mid = head - axis * 0.5;
  vec3 side = cross(axis, mid);
  vec3 along = vec3(1.0, 0.0, 0.0);
  if (dot(side, side) > 1e-12) {
    side = normalize(side);
    along = normalize(cross(mid, side));
  } else {
    side = vec3(0.0, 1.0, 0.0);
    axis = vec3(0.0);
  }
  vec3 p = mid + axis * 0.5 * position.x + (along * position.x + side * position.y) * iSize.x;
  vUv = position.xy;
  vCol = iCol;
  vStreak = step(1e-6, length(axis));
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`
const PART_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vCol;
varying float vStreak;
void main() {
  float round = exp(-dot(vUv, vUv) * 4.0) - 0.0183;
  float streak = (exp(-vUv.y * vUv.y * 4.0) - 0.0183) * smoothstep(-1.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
  gl_FragColor = vec4(vCol.rgb * max(mix(round, streak, vStreak), 0.0) * vCol.a, 1.0);
}`

/**
 * A pool of particles, simulated here and drawn in one go. spawn() with life 0 draws one for this
 * frame only (glows that follow something).
 */
function particles() {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  const attr = (name, size) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTS * size), size).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  const out = { iPos: attr("iPos", 3), iVel: attr("iVel", 3), iCol: attr("iCol", 4), iSize: attr("iSize", 2) }
  geometry.instanceCount = 0
  const P = new Float32Array(MAX_PARTS * 3)
  const V = new Float32Array(MAX_PARTS * 3)
  const C = new Float32Array(MAX_PARTS * 3)
  // per particle: life left, life, size at birth, size at death, stretch (s), drag, gravity, fade power
  const F = new Float32Array(MAX_PARTS * 8)
  let n = 0
  const move = (from, to) => {
    for (let k = 0; k < 3; k++) {
      P[to * 3 + k] = P[from * 3 + k]
      V[to * 3 + k] = V[from * 3 + k]
      C[to * 3 + k] = C[from * 3 + k]
    }
    for (let k = 0; k < 8; k++) F[to * 8 + k] = F[from * 8 + k]
  }
  return {
    geometry,
    spawn(pos, vel, color, intensity, size0, size1, life, stretch = 0, drag = 0, gravity = 0, fade = 1) {
      if (n >= MAX_PARTS) return
      const i = n++
      P[i * 3] = pos.x
      P[i * 3 + 1] = pos.y
      P[i * 3 + 2] = pos.z
      V[i * 3] = vel ? vel.x : 0
      V[i * 3 + 1] = vel ? vel.y : 0
      V[i * 3 + 2] = vel ? vel.z : 0
      C[i * 3] = color[0] * intensity
      C[i * 3 + 1] = color[1] * intensity
      C[i * 3 + 2] = color[2] * intensity
      const f = i * 8
      F[f] = F[f + 1] = life
      F[f + 2] = size0
      F[f + 3] = size1
      F[f + 4] = stretch
      F[f + 5] = drag
      F[f + 6] = gravity
      F[f + 7] = fade
    },
    step(dt) {
      for (let i = 0; i < n; ) {
        const f = i * 8
        F[f] -= dt
        if (F[f] <= 0) {
          if (i < --n) move(n, i)
          continue
        }
        const keep = Math.exp(-F[f + 5] * dt)
        V[i * 3] *= keep
        V[i * 3 + 1] = V[i * 3 + 1] * keep - F[f + 6] * dt
        V[i * 3 + 2] *= keep
        for (let k = 0; k < 3; k++) P[i * 3 + k] += V[i * 3 + k] * dt
        i++
      }
    },
    flush() {
      const pos = out.iPos.array
      const vel = out.iVel.array
      const col = out.iCol.array
      const size = out.iSize.array
      for (let i = 0; i < n; i++) {
        const f = i * 8
        const t = F[f + 1] > 0 ? Math.max(0, F[f] / F[f + 1]) : 1
        for (let k = 0; k < 3; k++) {
          pos[i * 3 + k] = P[i * 3 + k]
          vel[i * 3 + k] = V[i * 3 + k]
          col[i * 4 + k] = C[i * 3 + k]
        }
        col[i * 4 + 3] = Math.pow(t, F[f + 7])
        size[i * 2] = F[f + 3] + (F[f + 2] - F[f + 3]) * t
        size[i * 2 + 1] = F[f + 4]
      }
      out.iPos.needsUpdate = out.iVel.needsUpdate = out.iCol.needsUpdate = out.iSize.needsUpdate = true
      geometry.instanceCount = n
      return n
    },
  }
}

const MAX_BOLTS = 128
const BOLT_POINTS = 17
const MAX_SEGS = MAX_BOLTS * (BOLT_POINTS - 1)

// Lightning: ribbons facing the camera, a white-hot core inside a blue glow.
const BOLT_VERTEX = /* glsl */ `
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`
const BOLT_FRAGMENT = /* glsl */ `
varying vec2 vUv;
void main() {
  float x = vUv.x;
  float core = exp(-x * x * 34.0);
  float glow = max(exp(-x * x * 2.2) - 0.08, 0.0);
  gl_FragColor = vec4((vec3(1.7, 2.1, 3.3) * core + vec3(0.22, 0.5, 1.7) * glow) * vUv.y, 1.0);
}`

const BOLT_A = new THREE.Vector3()
const BOLT_B = new THREE.Vector3()
const BOLT_D = new THREE.Vector3()

/** Jagged bolts: each a line split in halves again and again, every midpoint pushed aside at random. */
function lightning() {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(MAX_SEGS * 12), 3).setUsage(THREE.DynamicDrawUsage)
  const uv = new THREE.BufferAttribute(new Float32Array(MAX_SEGS * 8), 2).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute("position", position)
  geometry.setAttribute("aUv", uv)
  const index = []
  for (let k = 0; k < MAX_SEGS; k++) index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 1, k * 4 + 3, k * 4 + 2)
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  const bolts = Array.from({ length: MAX_BOLTS }, () => ({ pts: new Float32Array(BOLT_POINTS * 3), n: 0, life: 0, max: 1, width: 0, bright: 0 }))
  let src = new Float32Array(BOLT_POINTS * 3)
  let dst = new Float32Array(BOLT_POINTS * 3)
  const api = {
    geometry,
    /** a bolt from a to b; `levels` of splitting (4 at most), with `branches` forks off it */
    add(a, b, width = 0.04, life = 0.07, bright = 1, levels = 4, branches = 1, jag = 0.3) {
      const bolt = bolts.find((x) => x.life <= 0)
      if (!bolt) return
      a.toArray(src, 0)
      b.toArray(src, 3)
      let n = 2
      for (let l = 0; l < Math.min(levels, 4); l++) {
        let m = 0
        for (let i = 0; i < n - 1; i++) {
          const ax = src[i * 3]
          const ay = src[i * 3 + 1]
          const az = src[i * 3 + 2]
          const bx = src[i * 3 + 3]
          const by = src[i * 3 + 4]
          const bz = src[i * 3 + 5]
          const push = Math.hypot(bx - ax, by - ay, bz - az) * jag * 2
          const d = m * 3
          dst[d] = ax
          dst[d + 1] = ay
          dst[d + 2] = az
          dst[d + 3] = (ax + bx) / 2 + R() * push
          dst[d + 4] = (ay + by) / 2 + R() * push
          dst[d + 5] = (az + bz) / 2 + R() * push
          m += 2
        }
        for (let k = 0; k < 3; k++) dst[m * 3 + k] = src[(n - 1) * 3 + k]
        n = m + 1
        const swap = src
        src = dst
        dst = swap
      }
      bolt.pts.set(src.subarray(0, n * 3))
      Object.assign(bolt, { n, life, max: life, width, bright })
      const length = a.distanceTo(b)
      for (let k = 0; k < branches && n > 2; k++) {
        const i = 1 + Math.floor(Math.random() * (n - 2))
        BOLT_A.fromArray(bolt.pts, i * 3)
        BOLT_D.fromArray(bolt.pts, i * 3 - 3)
        BOLT_D.subVectors(BOLT_A, BOLT_D).normalize()
        BOLT_D.add(randomDir(BOLT_B).multiplyScalar(0.9)).normalize()
        BOLT_B.copy(BOLT_A).addScaledVector(BOLT_D, length * (0.25 + Math.random() * 0.25))
        // safe to pass the shared vectors: a branch makes no branches of its own
        api.add(BOLT_A, BOLT_B, width * 0.55, life, bright * 0.7, levels - 1, 0, jag)
      }
    },
    step(dt) {
      for (const bolt of bolts) bolt.life -= dt
    },
    flush(camera) {
      const p = position.array
      const u = uv.array
      let q = 0
      for (const bolt of bolts) {
        if (bolt.life <= 0) continue
        // flickers frame to frame as it fades
        const bright = bolt.bright * Math.sqrt(bolt.life / bolt.max) * (0.55 + Math.random() * 0.45)
        const last = bolt.n - 1
        for (let i = 0; i < last && q < MAX_SEGS; i++, q++) {
          const pts = bolt.pts
          SEG.set(pts[i * 3 + 3] - pts[i * 3], pts[i * 3 + 4] - pts[i * 3 + 1], pts[i * 3 + 5] - pts[i * 3 + 2])
          VIEW.set(camera.position.x - pts[i * 3], camera.position.y - pts[i * 3 + 1], camera.position.z - pts[i * 3 + 2])
          SIDE.crossVectors(SEG, VIEW).normalize().multiplyScalar(bolt.width)
          // thinner and dimmer toward the tip
          const t0 = 1 - (i / last) * 0.6
          const t1 = 1 - ((i + 1) / last) * 0.6
          for (let v = 0; v < 4; v++) {
            const end = v >> 1
            const sign = v & 1 ? -1 : 1
            const taper = end ? t1 : t0
            for (let k = 0; k < 3; k++) p[q * 12 + v * 3 + k] = pts[(i + end) * 3 + k] + SIDE.getComponent(k) * sign * taper
            u[q * 8 + v * 2] = sign
            u[q * 8 + v * 2 + 1] = bright * taper
          }
        }
      }
      position.needsUpdate = true
      uv.needsUpdate = true
      geometry.setDrawRange(0, q * 6)
      return q
    },
  }
  return api
}

// A shockwave: a bright band racing outward and fading.
const RING_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const RING_FRAGMENT = /* glsl */ `
uniform float uR;
uniform float uFade;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float r = length(vUv * 2.0 - 1.0);
  float w = 0.05 + uR * 0.09;
  float band = exp(-pow((r - uR) / w, 2.0));
  float fill = smoothstep(uR, 0.0, r) * 0.12;
  gl_FragColor = vec4(uColor * (band + fill) * uFade, 1.0);
}`
const N_RINGS = 4

// The spiral orb's shell: thin bright arms wound round the ball, two layers at different speeds.
const ORB_VERTEX = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
varying vec3 vView;
void main() {
  vN = normalize(normalMatrix * normal);
  vP = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`
const ORB_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGain;
uniform vec2 uArms;
varying vec3 vN;
varying vec3 vP;
varying vec3 vView;
void main() {
  float facing = abs(dot(vN, vView));
  float rim = pow(1.0 - facing, 2.5);
  vec3 p = normalize(vP);
  float lat = asin(clamp(p.y, -1.0, 1.0));
  float a = atan(p.z, p.x);
  float s1 = pow(0.5 + 0.5 * sin(a * uArms.x + lat * 7.0 - uTime * 26.0), 6.0);
  float s2 = pow(0.5 + 0.5 * sin(a * uArms.y - lat * 11.0 - uTime * 38.0 + 1.7), 10.0);
  float arms = (s1 + s2 * 0.8) * (0.35 + 0.65 * (1.0 - facing * facing));
  vec3 col = vec3(0.25, 0.65, 1.6) * (rim * 2.2 + arms * 1.7) + vec3(1.4, 1.8, 2.4) * pow(facing, 5.0);
  gl_FragColor = vec4(col * uGain, 1.0);
}`
// a comet of light running round each of the orb's rings
const COMET_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uGain;
varying vec2 vUv;
void main() {
  float f = pow(fract(vUv.x + uTime * uSpeed), 5.0);
  gl_FragColor = vec4((vec3(0.9, 1.9, 3.6) * f * 2.0 + vec3(0.12, 0.3, 0.8) * 0.3) * uGain, 1.0);
}`

const ORB_LIGHT = new THREE.Color("#8fd0ff")
const PALM_LIGHT = new THREE.Color("#bfe0ff")

const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }

// ---------- the arts ----------

const shurikenGeo = (() => {
  const s = new THREE.Shape()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const r = i % 2 ? 0.05 : 0.2
    const x = Math.cos(a) * r
    const y = Math.sin(a) * r
    i ? s.lineTo(x, y) : s.moveTo(x, y)
  }
  s.closePath()
  const hole = new THREE.Path()
  hole.absarc(0, 0, 0.025, 0, Math.PI * 2, true)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.006,
    bevelSegments: 1,
  })
  g.center()
  g.rotateX(Math.PI / 2)
  return g
})()

const N_STARS = 10
const RING_TILTS = [
  [0.4, 0, 6.5],
  [1.9, 1.1, -8],
  [-0.9, 2.2, 10],
]

const V1 = new THREE.Vector3()
const V2 = new THREE.Vector3()
const V3 = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

export function Combat() {
  const stars = useRef([])
  const starMeshes = useRef([])
  const orb = useRef({ state: "idle", t: 0, pos: new THREE.Vector3(), dir: new THREE.Vector3(), ground: 0 })
  const orbGroup = useRef()
  const orbShell = useRef()
  const orbOuter = useRef()
  const orbRings = useRef([])
  const palm = useRef({ t: -1, hit: false, clock: 0, ground: 0, last: new THREE.Vector3() })
  const slashFx = useRef({ t: -1, hit: false })
  const arcRef = useRef()
  const partsMesh = useRef()
  const boltsMesh = useRef()
  const ringMeshes = useRef([])
  const light = useRef()
  const rates = useRef({})
  const fx = useRef({ flash: 0, flashColor: new THREE.Color(), flashPos: new THREE.Vector3(), rings: Array.from({ length: N_RINGS }, () => ({ t: 1, life: 1, ground: false })) })

  const parts = useMemo(particles, [])
  const bolts = useMemo(lightning, [])
  const partsMat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: PART_VERTEX, fragmentShader: PART_FRAGMENT, ...additive }), [])
  const boltMat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: BOLT_VERTEX, fragmentShader: BOLT_FRAGMENT, side: THREE.DoubleSide, ...additive }), [])
  const ringMats = useMemo(
    () =>
      Array.from(
        { length: N_RINGS },
        () =>
          new THREE.ShaderMaterial({
            vertexShader: RING_VERTEX,
            fragmentShader: RING_FRAGMENT,
            uniforms: { uR: { value: 0 }, uFade: { value: 0 }, uColor: { value: new THREE.Color() } },
            side: THREE.DoubleSide,
            ...additive,
          }),
      ),
    [],
  )
  const orbMats = useMemo(
    () =>
      [
        [3, 5, 1],
        [2, 4, 0.4],
      ].map(
        ([a, b, gain]) =>
          new THREE.ShaderMaterial({
            vertexShader: ORB_VERTEX,
            fragmentShader: ORB_FRAGMENT,
            uniforms: { uTime: { value: 0 }, uGain: { value: gain }, uArms: { value: new THREE.Vector2(a, b) } },
            ...additive,
          }),
      ),
    [],
  )
  const cometMats = useMemo(
    () =>
      RING_TILTS.map(
        ([, , speed]) =>
          new THREE.ShaderMaterial({
            vertexShader: RING_VERTEX,
            fragmentShader: COMET_FRAGMENT,
            uniforms: { uTime: { value: 0 }, uSpeed: { value: speed * 0.18 }, uGain: { value: 1 } },
            ...additive,
          }),
      ),
    [],
  )
  const arcMat2 = useMemo(
    () =>
      // a blade trail: a thin bright edge on the outside of the arc, fading inward and toward its tail
      new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 1 } },
        vertexShader: /* glsl */ `
          varying vec2 vP;
          void main() {
            vP = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying vec2 vP;
          void main() {
            float r = length(vP);
            float a = atan(vP.y, vP.x) / 2.35619;
            float edge = pow(smoothstep(0.9, 1.22, r), 3.0) * smoothstep(1.25, 1.21, r);
            float along = smoothstep(0.0, 0.55, a) * smoothstep(1.0, 0.86, a);
            vec3 col = mix(vec3(0.55, 0.7, 1.0), vec3(1.0), edge) * 2.4;
            gl_FragColor = vec4(col * edge * along * uOpacity, 1.0);
          }`,
        side: THREE.DoubleSide,
        ...additive,
      }),
    [],
  )
  const metal = useMemo(() => new THREE.MeshStandardMaterial({ color: "#9aa3ad", metalness: 0.9, roughness: 0.28 }), [])

  useEffect(() => {
    stars.current = Array.from({ length: N_STARS }, () => ({ live: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3() }))
  }, [])

  // the hero's right hand, or near enough when the model isn't there
  const hand = (out, x, y, z) => {
    if (!actor.hand) return fromActor(x, y, z, out)
    actor.hand.updateWorldMatrix(true, false)
    return out.setFromMatrixPosition(actor.hand.matrixWorld)
  }

  const ring = (pos, radius, life, color, intensity, ground) => {
    const i = fx.current.rings.findIndex((r) => r.t >= 1)
    const mesh = ringMeshes.current[i]
    if (i < 0 || !mesh) return
    Object.assign(fx.current.rings[i], { t: 0, life, ground })
    mesh.position.copy(pos)
    mesh.scale.setScalar(radius)
    ringMats[i].uniforms.uColor.value.setRGB(color[0] * intensity, color[1] * intensity, color[2] * intensity)
  }

  const flash = (pos, intensity, color) => {
    const f = fx.current
    if (intensity >= f.flash) {
      f.flashColor.set(color)
      f.flashPos.copy(pos)
      f.flash = intensity
    }
  }

  // what a hit looks like, by what made it
  const impact = (pos, kind, dir) => {
    if (kind === "orb") {
      parts.spawn(pos, null, [1.4, 2.2, 3.6], 1.5, 0.6, 4.5, 0.24, 0, 0, 0, 2)
      parts.spawn(pos, null, WIND, 0.35, 1, 6, 0.5, 0, 0, 0, 1.5)
      V1.set(pos.x, orb.current.ground + 0.06, pos.z)
      ring(V1, 5.5, 0.6, WIND, 1.8, true)
      ring(pos, 3.2, 0.35, WIND, 1.4, false)
      for (let k = 0; k < 48; k++) {
        randomDir(V2)
        V2.y *= 0.45
        parts.spawn(pos, V2.normalize().multiplyScalar(9 + Math.random() * 10), WIND, 2.6, 0.03, 0.01, 0.45 + Math.random() * 0.25, 0.07, 3.5)
      }
      for (let k = 0; k < 18; k++) parts.spawn(pos, randomDir(V2).multiplyScalar(1.5 + Math.random() * 2.5), WIND, 0.25, 0.25, 0.9, 0.7 + Math.random() * 0.3, 0, 1.5)
      shake(0.4)
      flash(pos, 140, "#8fd0ff")
    } else if (kind === "palm") {
      for (let k = 0; k < 8; k++) bolts.add(pos, V1.copy(pos).addScaledVector(randomDir(V2), 1.2 + Math.random() * 1.2), 0.06, 0.18, 1.3, 4, 2)
      parts.spawn(pos, null, [1.3, 1.8, 3.2], 1.6, 0.3, 2.4, 0.16, 0, 0, 0, 2)
      ring(pos, 1.8, 0.25, BOLT, 1.6, false)
      for (let k = 0; k < 26; k++) parts.spawn(pos, randomDir(V2).multiplyScalar(4 + Math.random() * 5), SPARK, 3, 0.014, 0.006, 0.2 + Math.random() * 0.25, 0.05, 1.5, 9)
      shake(0.22)
      flash(pos, 90, "#cfe6ff")
    } else {
      // steel striking: a spray of hot sparks thrown back off the target
      const back = dir ? V3.copy(dir).normalize().multiplyScalar(-0.5) : V3.set(0, 0, 0)
      for (let k = 0; k < 16; k++) {
        randomDir(V2).add(back)
        V2.y += 0.5
        parts.spawn(pos, V2.normalize().multiplyScalar(3 + Math.random() * 5), EMBER, 3.5, 0.014, 0.006, 0.25 + Math.random() * 0.3, 0.05, 1, 9.8)
      }
      parts.spawn(pos, null, [1.6, 1.4, 1.1], 1.4, 0.05, kind === "sword" ? 0.7 : 0.5, 0.11, 0, 0, 0, 2)
      shake(0.04)
      flash(pos, 25, "#ffd9a8")
    }
  }

  // after the player and the hero model have moved this frame, so effects sit on the hand
  useFrame(({ clock, camera }, delta) => {
    const dt = Math.min(delta, 0.05)
    const time = clock.elapsedTime
    parts.step(dt)
    bolts.step(dt)
    let glow = 0
    let glowColor = ORB_LIGHT

    // new casts
    while (pending.length) {
      const c = pending.shift()
      if (c.id === "shuriken") {
        const s = stars.current.find((x) => x.live <= 0)
        if (s) {
          hand(s.pos, 0.3, 1.45, 0.5)
          s.vel.set(Math.sin(actor.heading), 0.02, Math.cos(actor.heading)).multiplyScalar(30)
          s.live = 1.1
          parts.spawn(s.pos, null, STEEL, 2.4, 0.08, 0.4, 0.1)
          sfx.throwStar()
        }
      } else if (c.id === "orb" && orb.current.state === "idle") {
        Object.assign(orb.current, { state: "charge", t: 0, ground: actor.y })
        sfx.orbCharge()
      } else if (c.id === "sword") {
        slashFx.current = { t: 0, hit: false }
      } else if (c.id === "palm") {
        Object.assign(palm.current, { t: 0, hit: false, clock: 0, ground: actor.y })
        hand(palm.current.last, 0.36, 1.05, 0.1)
        sfx.zap()
      }
    }

    // shuriken: fly, spin, hit
    stars.current.forEach((s, i) => {
      const mesh = starMeshes.current[i]
      if (s.live > 0) {
        s.live -= dt
        s.pos.addScaledVector(s.vel, dt)
        s.vel.y -= 1.5 * dt
        if (hitAround(s.pos, 0.25, "shuriken", s.vel)) {
          impact(s.pos, "shuriken", s.vel)
          sfx.hit()
          s.live = 0
        } else if (s.live > 0) {
          // a streak of air behind it, and a glint each time a point catches the light
          parts.spawn(s.pos, s.vel, STEEL, 2, 0.035, 0.035, 0, 0.06)
          parts.spawn(s.pos, null, WHITE, 2.8, 0.08 + 0.3 * Math.pow(Math.abs(Math.sin(time * 19 + i * 1.7)), 16), 0, 0)
        }
      }
      if (mesh) {
        mesh.visible = s.live > 0
        mesh.position.copy(s.pos)
        mesh.rotation.y = time * 38 + i
      }
    })

    // the spiral orb: wind spirals into your palms, then it flies until it hits something
    const o = orb.current
    if (o.state === "charge") {
      o.t += dt
      fromActor(0, 1.25, 0.62, o.pos)
      for (let k = due(rates.current, "charge", 220, dt); k > 0; k--) {
        const r = 0.5 + Math.random() * 0.6
        randomDir(V2)
        V1.copy(o.pos).addScaledVector(V2, r)
        V3.crossVectors(V2, UP).sub(V2).multiplyScalar(r / 0.28)
        parts.spawn(V1, V3, WIND, 1.5, 0.01, 0.005, 0.26, 0.07)
      }
      if (o.t > 0.5) {
        Object.assign(o, { state: "fly", t: 0 })
        o.dir.set(Math.sin(actor.heading), 0, Math.cos(actor.heading))
        sfx.whoosh()
      }
    } else if (o.state === "fly") {
      o.t += dt
      o.pos.addScaledVector(o.dir, 17 * dt)
      // wisps torn off behind it, and streaks whirling round it
      for (let k = due(rates.current, "wisp", 180, dt); k > 0; k--) {
        V1.copy(o.pos).addScaledVector(randomDir(V2), 0.15)
        parts.spawn(V1, V3.copy(o.dir).multiplyScalar(-3).addScaledVector(randomDir(V2), 1.6), WIND, 0.6, 0.08, 0.22, 0.4, 0, 2, 0, 1.5)
      }
      for (let k = due(rates.current, "whirl", 120, dt); k > 0; k--) {
        const a = time * 30 + k * Math.PI
        V2.set(Math.cos(a), Math.sin(a), 0)
        V3.crossVectors(o.dir, UP)
        V1.copy(o.pos).addScaledVector(V3, V2.x * 0.45).addScaledVector(UP, V2.y * 0.45)
        V3.multiplyScalar(-V2.y * 6).addScaledVector(UP, V2.x * 6).addScaledVector(o.dir, -2)
        parts.spawn(V1, V3, WIND, 2, 0.02, 0.01, 0.15, 0.04)
      }
      if (hitAround(o.pos, 0.7, "orb", o.dir) || o.t > 1.4) {
        hitAround(o.pos, 2.4, "orb", o.dir)
        impact(o.pos, "orb")
        sfx.orbBoom()
        o.state = "idle"
      }
    }
    if (orbGroup.current) {
      const on = o.state !== "idle"
      orbGroup.current.visible = on
      if (on) {
        const grow = o.state === "charge" ? Math.min(1, o.t / 0.45) : 1
        const size = 0.05 + grow * 0.34 + Math.sin(time * 40) * 0.012
        orbGroup.current.position.copy(o.pos)
        orbGroup.current.scale.setScalar(size)
        orbShell.current.rotation.y = time * 6
        orbOuter.current.rotation.set(time * 1.3, -time * 4, 0)
        orbMats.forEach((m) => (m.uniforms.uTime.value = time))
        orbRings.current.forEach((mesh, i) => {
          const [x, y, speed] = RING_TILTS[i]
          mesh.rotation.set(x + time * speed * 0.15, y + time * speed * 0.4, 0)
          cometMats[i].uniforms.uTime.value = time
        })
        // a white-hot heart and a soft blue halo
        parts.spawn(o.pos, null, WHITE, 2.2, size * 0.8, 0, 0)
        parts.spawn(o.pos, null, WIND, 0.55, size * 2.8, 0, 0)
        glow = (o.state === "charge" ? 6 + grow * 20 : 26) + Math.sin(time * 30) * 4
      }
    }

    // the thunder palm: lightning crackling round your hand, then a dash that hits what's in front
    const p = palm.current
    if (p.t >= 0) {
      p.t += dt
      if (p.t > 0.22 && !p.hit) {
        fromActor(0, 1.2, 1.1, TMP)
        if (hitAround(TMP, 1.0, "palm", TMP.clone().sub(fromActor(0, 1.2, 0)))) {
          p.hit = true
          impact(TMP, "palm")
          sfx.hit()
        }
      }
      if (p.t > 0.75) p.t = -1
    }
    if (p.t >= 0) {
      const charging = p.t < 0.22
      const h = charging ? hand(V1, 0.36, 1.05, 0.1) : hand(V1, 0.12, 1.25, 0.75)
      // new strands every few hundredths of a second: short ones round the hand, and while it
      // gathers, one now and then down to the ground
      p.clock -= dt
      if (p.clock <= 0) {
        p.clock = 0.035
        // a ball of forked strands round the hand, and an arc leaping out into the air
        for (let k = 0; k < 3; k++) bolts.add(h, V2.copy(h).addScaledVector(randomDir(V3), 0.35 + Math.random() * 0.5), 0.05, 0.07, 1.1, 4, 2)
        bolts.add(h, V2.copy(h).addScaledVector(randomDir(V3), 1.2 + Math.random()), 0.055, 0.09, 1.1, 4, 2)
        if (charging && Math.random() < 0.7) {
          V2.set(actor.x + R() * 3.6, p.ground + 0.02, actor.z + R() * 3.6)
          bolts.add(h, V2, 0.06, 0.09, 1.1, 4, 3)
        }
      }
      parts.spawn(h, null, WHITE, 2.2, 0.13 + Math.random() * 0.05, 0, 0)
      parts.spawn(h, null, BOLT, 0.6, 0.75 + Math.random() * 0.25, 0, 0)
      for (let k = due(rates.current, "spark", 160, dt); k > 0; k--) {
        randomDir(V2).multiplyScalar(2 + Math.random() * 3)
        V2.y += 1.5
        parts.spawn(h, V2, SPARK, 2.2, 0.012, 0.006, 0.18 + Math.random() * 0.17, 0.05, 1.5, 9)
      }
      // the dash leaves a crackling trail
      if (!charging && h.distanceToSquared(p.last) > 0.09) {
        bolts.add(p.last, h, 0.05, 0.2, 1, 3, 1)
        // a glow stretched over the gap since the last one, so the trail reads as one streak
        parts.spawn(h, V3.subVectors(h, p.last).multiplyScalar(10), BOLT, 1, 0.2, 0.04, 0.3, 0.1, 20)
        p.last.copy(h)
      } else if (charging) p.last.copy(h)
      if (8 + Math.random() * 14 > glow) {
        glow = 8 + Math.random() * 14
        glowColor = PALM_LIGHT
      }
    }

    // the katana: a pale arc sweeping across in front of you, and whatever it meets is struck
    const sl = slashFx.current
    if (sl.t >= 0) {
      sl.t += dt
      if (!sl.hit && sl.t > 0.1) {
        sl.hit = true
        fromActor(0, 1.1, 1.05, TMP)
        const fwd = new THREE.Vector3(Math.sin(actor.heading), 0, Math.cos(actor.heading))
        if (hitAround(TMP, 0.95, "sword", fwd)) impact(TMP, "sword", fwd)
        sfx.throwStar()
      }
      if (sl.t > 0.3) sl.t = -1
    }
    if (arcRef.current) {
      arcRef.current.visible = sl.t >= 0.04 && sl.t < 0.26
      if (arcRef.current.visible) {
        fromActor(0, 1.2, 0.2, arcRef.current.position)
        arcRef.current.rotation.set(0.25, actor.heading + Math.PI / 2 - (sl.t - 0.04) * 9, 0.35, "YXZ")
        arcMat2.uniforms.uOpacity.value = 1 - (sl.t - 0.04) / 0.22
      }
    }

    // shockwaves
    fx.current.rings.forEach((r, i) => {
      const mesh = ringMeshes.current[i]
      if (r.t < 1) r.t = Math.min(1, r.t + dt / r.life)
      if (!mesh) return
      mesh.visible = r.t < 1
      if (r.t >= 1) return
      if (r.ground) mesh.rotation.set(-Math.PI / 2, 0, 0)
      else mesh.quaternion.copy(camera.quaternion)
      ringMats[i].uniforms.uR.value = 1 - Math.pow(1 - r.t, 3)
      ringMats[i].uniforms.uFade.value = Math.pow(1 - r.t, 1.5)
    })

    // one light for all of it: it follows whatever is glowing, and flashes on a big hit
    const f = fx.current
    f.flash *= Math.exp(-dt * 9)
    if (light.current) {
      const lit = light.current
      if (o.state !== "idle") lit.position.copy(o.pos)
      else if (p.t >= 0) lit.position.copy(V1)
      if (f.flash > glow) {
        lit.position.copy(f.flashPos)
        lit.intensity = f.flash
        lit.color.copy(f.flashColor)
      } else {
        lit.intensity = glow
        lit.color.copy(glowColor)
      }
    }
    if (partsMesh.current) partsMesh.current.visible = parts.flush() > 0
    if (boltsMesh.current) boltsMesh.current.visible = bolts.flush(camera) > 0
  }, 0.5)

  return (
    <group>
      {Array.from({ length: N_STARS }, (_, i) => (
        <mesh key={i} ref={(m) => (starMeshes.current[i] = m)} geometry={shurikenGeo} material={metal} visible={false} castShadow />
      ))}
      <group ref={orbGroup} visible={false}>
        <mesh ref={orbShell} material={orbMats[0]}>
          <sphereGeometry args={[1, 32, 24]} />
        </mesh>
        <mesh ref={orbOuter} material={orbMats[1]} scale={1.32}>
          <sphereGeometry args={[1, 24, 16]} />
        </mesh>
        {cometMats.map((mat, i) => (
          <mesh key={i} ref={(m) => (orbRings.current[i] = m)} material={mat}>
            <torusGeometry args={[1.25, 0.022, 6, 64]} />
          </mesh>
        ))}
      </group>
      <mesh ref={arcRef} material={arcMat2} visible={false}>
        <ringGeometry args={[0.9, 1.25, 28, 1, 0, Math.PI * 0.75]} />
      </mesh>
      {ringMats.map((mat, i) => (
        <mesh key={i} ref={(m) => (ringMeshes.current[i] = m)} material={mat} visible={false}>
          <planeGeometry args={[2, 2]} />
        </mesh>
      ))}
      <mesh ref={partsMesh} geometry={parts.geometry} material={partsMat} visible={false} frustumCulled={false} />
      <mesh ref={boltsMesh} geometry={bolts.geometry} material={boltMat} visible={false} frustumCulled={false} />
      {/* always attached and "visible" at zero intensity, so the number of lights (and every shader) never changes */}
      <pointLight ref={light} intensity={0} distance={9} decay={2} castShadow={false} />
    </group>
  )
}

// ---------- the training ground ----------

/** A straw dummy on a post. It rocks when hit, and spins for an orb. */
function Dummy({ id, position, onHit }) {
  const m = getMaterials()
  const ref = useRef()
  const st = useRef({ hit: -1, kind: null, dir: 0 })
  useEffect(() => {
    const [x, , z] = position
    targets.set(id, {
      x,
      z,
      y: 1.2,
      r: 0.45,
      hit: (kind, dir) => {
        st.current = { hit: 0, kind, dir: dir ? Math.atan2(dir.x, dir.z) : 0 }
        onHit()
      },
    })
    return () => targets.delete(id)
  }, [id, position, onHit])
  useFrame((_, dt) => {
    const s = st.current
    if (!ref.current) return
    if (s.hit >= 0) {
      s.hit += dt
      const k = s.hit
      const amp = (s.kind === "orb" ? 0.6 : s.kind === "palm" ? 0.45 : 0.22) * Math.exp(-k * 2.2)
      ref.current.rotation.x = Math.sin(k * 11) * amp * Math.cos(s.dir)
      ref.current.rotation.z = -Math.sin(k * 11) * amp * Math.sin(s.dir)
      ref.current.rotation.y = s.kind === "orb" ? Math.min(1, k / 0.8) * Math.PI * 4 : ref.current.rotation.y
      if (k > 3) s.hit = -1
    }
  })
  const straw = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c9a85e", roughness: 1 }), [])
  const rope = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6b4e2e", roughness: 1 }), [])
  return (
    <group position={position}>
      <mesh position={[0, 0.06, 0]} material={m.woodDark} receiveShadow>
        <cylinderGeometry args={[0.35, 0.4, 0.12, 12]} />
      </mesh>
      <group ref={ref}>
        <mesh position={[0, 0.7, 0]} material={m.woodDark} castShadow>
          <cylinderGeometry args={[0.06, 0.07, 1.4, 8]} />
        </mesh>
        <mesh position={[0, 1.2, 0]} material={straw} castShadow>
          <cylinderGeometry args={[0.26, 0.3, 0.8, 12]} />
        </mesh>
        {[0.95, 1.2, 1.45].map((y) => (
          <mesh key={y} position={[0, y, 0]} material={rope} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.29, 0.02, 5, 18]} />
          </mesh>
        ))}
        <mesh position={[0, 1.4, 0]} rotation={[0, 0, Math.PI / 2]} material={m.woodDark} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 1.2, 6]} />
        </mesh>
        <mesh position={[0, 1.82, 0]} material={straw} castShadow>
          <sphereGeometry args={[0.2, 14, 10]} />
        </mesh>
        <mesh position={[0, 1.82, 0.19]} rotation={[0, 0, 0]}>
          <circleGeometry args={[0.07, 16]} />
          <meshStandardMaterial color="#b3261e" />
        </mesh>
      </group>
      <Collider position={[0, 0.9, 0]} size={[0.6, 1.8, 0.6]} />
    </group>
  )
}

function WeaponRack({ position, rotation = 0 }) {
  const m = getMaterials()
  const steel = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#c7ced6",
        metalness: 0.95,
        roughness: 0.2,
      }),
    [],
  )
  const wrap = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1b1b22", roughness: 0.8 }), [])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-1.3, 1.3].map((x) => (
        <mesh key={x} position={[x, 1, 0]} material={m.woodDark} castShadow>
          <boxGeometry args={[0.12, 2, 0.12]} />
        </mesh>
      ))}
      {[0.7, 1.5].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={m.woodDark} castShadow>
          <boxGeometry args={[2.8, 0.08, 0.14]} />
        </mesh>
      ))}
      {/* spears and staffs leaning on the rack */}
      {[-0.9, -0.55, -0.2].map((x, i) => (
        <group key={x} position={[x, 0, 0.12]} rotation={[-0.12, 0, 0.04 * i]}>
          <mesh position={[0, 1.15, 0]} material={m.woodLight} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 2.3, 6]} />
          </mesh>
          {i < 2 && (
            <mesh position={[0, 2.38, 0]} material={steel} castShadow>
              <coneGeometry args={[0.04, 0.22, 4]} />
            </mesh>
          )}
        </group>
      ))}
      {/* two swords resting across the arms */}
      {[1.12, 1.62].map((y, i) => (
        <group key={y} position={[0.6, y, 0.1]} rotation={[0, 0, 0.02]}>
          <mesh position={[0.2, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={steel} castShadow>
            <boxGeometry args={[0.035, 1.0, 0.008]} />
          </mesh>
          <mesh position={[-0.42, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={wrap}>
            <cylinderGeometry args={[0.025, 0.025, 0.3, 6]} />
          </mesh>
          <mesh position={[-0.27, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={i ? m.bronze : wrap}>
            <cylinderGeometry args={[0.06, 0.06, 0.02, 12]} />
          </mesh>
        </group>
      ))}
      {/* a row of shuriken on the board */}
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} geometry={shurikenGeo} position={[-1.0 + k * 0.32, 0.4, 0.09]} rotation={[Math.PI / 2, 0, k]} scale={0.9}>
          <meshStandardMaterial color="#8d959e" metalness={0.9} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, 0.4, 0.02]} material={m.woodMid}>
        <boxGeometry args={[2.6, 0.5, 0.06]} />
      </mesh>
      <Collider position={[0, 1, 0]} size={[2.9, 2, 0.5]} />
    </group>
  )
}

/** The training ground: north of the market, a ring of posts, three dummies and the weapon rack. */
export function TrainingGround({ position = [0, 0, 74] }) {
  const m = getMaterials()
  const hits = useRef(0)
  const onHit = useMemo(
    () => () => {
      hits.current += 1
      if (hits.current === 12) achieve("trained")
    },
    [],
  )
  const [cx, , cz] = position
  const dummies = useMemo(
    () => [
      [`dummy:0`, [cx - 4, 0, cz + 3]],
      [`dummy:1`, [cx, 0, cz + 4.5]],
      [`dummy:2`, [cx + 4, 0, cz + 3]],
    ],
    [cx, cz],
  )
  const sand = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b9a27a", roughness: 1 }), [])
  return (
    <Near at={[cx, cz]} within={70}>
      {/* packed sand floor */}
      <mesh position={[cx, 0.015, cz + 2]} rotation={[-Math.PI / 2, 0, 0]} material={sand} receiveShadow>
        <circleGeometry args={[9, 48]} />
      </mesh>
      {/* the ring of posts with a rope between them */}
      {Array.from({ length: 14 }, (_, i) => {
        const a = Math.PI * 0.15 + (i / 13) * Math.PI * 1.7 + Math.PI / 2
        return (
          <mesh key={i} position={[cx + Math.cos(a) * 9, 0.5, cz + 2 + Math.sin(a) * 9]} material={m.woodDark} castShadow>
            <cylinderGeometry args={[0.09, 0.1, 1, 6]} />
          </mesh>
        )
      })}
      {dummies.map(([id, p]) => (
        <Dummy key={id} id={id} position={p} onHit={onHit} />
      ))}
      <WeaponRack position={[cx - 6.4, 0, cz + 5.5]} rotation={0.6} />
      <Bonfire position={[cx - 5.6, 0, cz - 1.2]} />
      {/* banner */}
      <group position={[cx + 6.4, 0, cz + 5.5]} rotation={[0, -0.6, 0]}>
        <mesh position={[0, 1.6, 0]} material={m.woodDark} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 3.2, 6]} />
        </mesh>
        <mesh position={[0.45, 2.2, 0]}>
          <planeGeometry args={[0.8, 1.8]} />
          <meshStandardMaterial color="#efe6cf" side={THREE.DoubleSide} roughness={0.9} />
        </mesh>
        <Text
          position={[0.45, 2.2, 0.01]}
          fontSize={0.34}
          color="#1a120c"
          anchorX="center"
          anchorY="middle"
          maxWidth={0.4}
          lineHeight={1.05}
        >
          修練場
        </Text>
        <Text position={[0.45, 1.25, 0.01]} fontSize={0.09} color="#5a3a22" anchorX="center" anchorY="middle">
          TRAINING GROUND
        </Text>
      </group>
    </Near>
  )
}

// ---------- True Sight: walls turn to glass, and every building says what's inside ----------

const GLASS = [
  "woodDark",
  "woodMid",
  "woodLight",
  "woodCharred",
  "vermilion",
  "vermilionDark",
  "lacquer",
  "plaster",
  "plasterWarm",
  "roofTile",
  "roofTileDark",
  "roofCopper",
  "roofBark",
  "thatch",
  "ridge",
  "shoji",
  "lattice",
  "windowSlot",
  "stoneBase",
]

function insideOf(id) {
  const art = Object.entries(ARTS).find(([, a]) => a.room === id)
  const secrets = SECRETS.filter((s) => s.room === id).length
  return { art: art ? art[0] : null, secrets }
}

export function TrueSight() {
  const { sight, learned } = useSyncExternalStore(subscribeArts, getArts, getServerArts)
  const marks = useRef()
  useEffect(() => {
    if (!sight) return
    const m = getMaterials()
    const list = GLASS.map((k) => m[k]).filter(Boolean)
    const saved = list.map((mat) => [mat.transparent, mat.opacity, mat.depthWrite])
    list.forEach((mat) => {
      mat.transparent = true
      mat.opacity = 0.16
      mat.depthWrite = false
      mat.needsUpdate = true
    })
    return () =>
      list.forEach((mat, i) => {
        ;[mat.transparent, mat.opacity, mat.depthWrite] = saved[i]
        mat.needsUpdate = true
      })
  }, [sight])
  const labelMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ffe2d6",
        depthTest: false,
        toneMapped: false,
      }),
    [],
  )
  const markMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(3, 0.6, 0.4),
        transparent: true,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  )
  // hidden things out in the village glow through everything
  const spots = useMemo(() => SECRETS.filter((s) => !s.room && !s.achievement), [])
  useFrame(({ clock }) => {
    if (!marks.current) return
    const t = clock.elapsedTime
    marks.current.children.forEach((c, i) => c.scale.setScalar(0.22 + Math.sin(t * 3 + i) * 0.06))
  })
  if (!sight) return null
  return (
    <group>
      {LOCATIONS.map((loc) => {
        const room = ROOMS[loc.id]
        if (!room) return null
        const { art, secrets } = insideOf(loc.id)
        const line = [
          art ? `Scroll: ${ARTS[art].name}${learned.includes(art) ? " (learned)" : ""}` : null,
          secrets ? `${secrets} secret${secrets > 1 ? "s" : ""}` : null,
        ]
          .filter(Boolean)
          .join(" · ")
        return (
          <Billboard key={loc.id} position={[loc.x, 10.5, loc.z]}>
            <Text
              fontSize={1.1}
              anchorX="center"
              anchorY="bottom"
              material={labelMat}
              renderOrder={20}
              outlineWidth={0.05}
              outlineColor="#3a0505"
            >
              {room.title}
            </Text>
            <Text
              position={[0, -0.25, 0]}
              fontSize={0.6}
              anchorX="center"
              anchorY="top"
              material={labelMat}
              renderOrder={20}
              outlineWidth={0.04}
              outlineColor="#3a0505"
            >
              {line || "Nothing hidden here"}
            </Text>
          </Billboard>
        )
      })}
      <group ref={marks}>
        {spots.map((s) => (
          <mesh key={s.id} position={[s.x, 1.3, s.z]} material={markMat} renderOrder={21}>
            <sphereGeometry args={[1, 12, 8]} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
