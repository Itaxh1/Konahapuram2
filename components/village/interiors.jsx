"use client"

// The inside of every building. Only the room you're in is drawn.
// Each room is a lit set: warm lamps, sunlight (or moonlight) falling through paper windows as
// soft shafts with dust drifting in them, a story board with the building's details, and a few
// things to find.

import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import * as THREE from "three"
import { getMaterials, SUN_DIRECTION } from "./materials"
import { shojiTexture, woodTexture, plasterTexture, plasterNormalTexture } from "./textures"
import { LOCATION_INFO } from "./locations"
import { ROOMS, getRoomSnapshot, subscribeRoom, onSecret } from "./interior-state"
import { ROOM_SPOTS } from "./secrets"
import { ARTS, SCROLLS, getArts, getServerArts, subscribeArts } from "./combat"
import { Collider } from "./props"

const INFO = LOCATION_INFO

// ---------- art from public/village/art, loaded without suspending (a missing file just keeps the fallback) ----------

const artCache = new Map()
function useArt(name, repeat = 1) {
  const key = `${name}:${repeat}`
  const [tex, setTex] = useState(() => artCache.get(key) ?? null)
  useEffect(() => {
    if (!name) return
    if (artCache.has(key)) return setTex(artCache.get(key))
    let alive = true
    new THREE.TextureLoader().load(
      `/village/art/${name}.jpg`,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        const [rx, ry] = Array.isArray(repeat) ? repeat : [repeat, repeat]
        t.repeat.set(rx, ry)
        t.anisotropy = 8
        artCache.set(key, t)
        if (alive) setTex(t)
      },
      undefined,
      () => {},
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return name ? tex : null
}

/** A standard surface with an optional art map; keyed so the shader rebuilds once the art arrives. */
function Surface({ art, repeat, color = "#ffffff", fallback, roughness = 0.85, metalness = 0, map, normalMap, side }) {
  const tex = useArt(art, repeat)
  const useTex = art ? tex : null
  return (
    <meshStandardMaterial
      key={useTex ? "art" : "plain"}
      map={useTex ?? map ?? null}
      normalMap={useTex ? null : normalMap ?? null}
      color={useTex ? color : fallback ?? color}
      roughness={roughness}
      metalness={metalness}
      side={side}
    />
  )
}

const clean = (s) =>
  s
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}️‍]/gu, "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)

// ---------- light: shafts through the windows, the patch they make on the floor, dust ----------

const SHAFT_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const SHAFT_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float along = 1.0 - vUv.y;
  float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
  float fade = smoothstep(0.0, 0.08, along) * (1.0 - along * 0.75) * smoothstep(1.0, 0.82, along);
  float n = noise(vec2(vUv.x * 7.0 + uTime * 0.07, along * 2.5 - uTime * 0.12));
  float streak = noise(vec2(vUv.x * 22.0, 3.0));
  float a = edge * fade * (0.45 + 0.4 * n + 0.25 * streak) * uStrength;
  gl_FragColor = vec4(uColor * a, 1.0);
}`

const PATCH_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec2 d = abs(vUv - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.55, 1.0, d.x)) * (1.0 - smoothstep(0.55, 1.0, d.y));
  gl_FragColor = vec4(uColor * a * uStrength, 1.0);
}`

const shaftUniforms = { uTime: { value: 0 } }

function additive(fragmentShader, color, strength) {
  return new THREE.ShaderMaterial({
    vertexShader: SHAFT_VERTEX,
    fragmentShader,
    uniforms: { uTime: shaftUniforms.uTime, uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

// light comes in the way the outdoor sun shines: from the west, downward
const LIGHT_DIR = new THREE.Vector3(-SUN_DIRECTION.x, -Math.max(0.42, SUN_DIRECTION.y), -SUN_DIRECTION.z).normalize()

/** A soft beam from a window down to the floor, and the bright patch where it lands. */
function Shaft({ from, width = 1.5, height = 1.5, day }) {
  const { length, quat, land } = useMemo(() => {
    const d = LIGHT_DIR.clone()
    const len = from[1] / -d.y
    return {
      length: len,
      quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d),
      land: [from[0] + d.x * len, 0.015, from[2] + d.z * len],
    }
  }, [from])
  const color = day ? "#ffd9a0" : "#7f9cd6"
  const beam = useMemo(() => additive(SHAFT_FRAGMENT, color, day ? 0.5 : 0.16), [color, day])
  const patch = useMemo(() => additive(PATCH_FRAGMENT, day ? "#ffcf8a" : "#6f8cc8", day ? 0.55 : 0.14), [day])
  useEffect(
    () => () => {
      beam.dispose()
      patch.dispose()
    },
    [beam, patch],
  )
  return (
    <group>
      <group position={from} quaternion={quat}>
        {[0, Math.PI / 3, (2 * Math.PI) / 3].map((r) => (
          <mesh key={r} rotation={[0, r, 0]} position={[0, -length / 2, 0]} material={beam} renderOrder={5}>
            <planeGeometry args={[width, length]} />
          </mesh>
        ))}
      </group>
      <mesh position={land} rotation={[-Math.PI / 2, 0, 0]} material={patch} renderOrder={4}>
        <planeGeometry args={[height * 1.3 + 1.0, width * 1.15 + 0.3]} />
      </mesh>
    </group>
  )
}

const DUST_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uSize;
attribute float aSeed;
varying float vA;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.21 + aSeed * 40.0) * 0.35;
  p.y += sin(uTime * 0.17 + aSeed * 23.0) * 0.28 + fract(uTime * 0.012 * (0.4 + aSeed)) * 0.0;
  p.z += cos(uTime * 0.19 + aSeed * 31.0) * 0.35;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = min(uSize * (0.45 + aSeed) / -mv.z, 5.0);
  gl_Position = projectionMatrix * mv;
  vA = 0.35 + 0.65 * fract(aSeed * 7.13);
}`
const DUST_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.05, d) * vA * uOpacity;
  gl_FragColor = vec4(uColor * a, 1.0);
}`

/** Dust drifting in the air, catching the light. */
function Dust({ w, d, h, count = 260, color = "#ffe2b8", opacity = 0.7, size = 34, rise = 0 }) {
  const ref = useRef()
  const { geometry, material } = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const seed = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * (w - 1)
      pos[i * 3 + 1] = 0.3 + Math.random() * (h - 0.6)
      pos[i * 3 + 2] = (Math.random() - 0.5) * (d - 1)
      seed[i] = Math.random()
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3))
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1))
    const mat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERTEX,
      fragmentShader: DUST_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uSize: { value: size }, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    return { geometry: g, material: mat }
  }, [count, w, d, h, color, opacity, size])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  useFrame((_, dt) => {
    material.uniforms.uTime.value += dt
    if (rise && ref.current) {
      // embers: drift upward and wrap around
      const p = geometry.attributes.position
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) + dt * rise * (0.5 + (i % 7) / 7)
        if (y > h - 0.3) y = 0.4
        p.setY(i, y)
      }
      p.needsUpdate = true
    }
  })
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />
}

// ---------- the kit ----------

function Shell({ room, day = true, floorArt, floorRepeat = 4, floorColor = "#b9a57a", wallArt = "plaster", wallColor = "#e9dfcb", ceilingColor = "#5a3d26", border = true }) {
  const m = getMaterials()
  const { w, d, h } = room
  const wood = useMemo(() => woodTexture([w / 3, d / 3]), [w, d])
  const plaster = useMemo(() => plasterTexture([w / 4, h / 4]), [w, h])
  const plasterN = useMemo(() => plasterNormalTexture([w / 4, h / 4]), [w, h])
  const walls = [
    { pos: [0, h / 2, -d / 2], rot: 0, len: w },
    { pos: [0, h / 2, d / 2], rot: Math.PI, len: w },
    { pos: [-w / 2, h / 2, 0], rot: Math.PI / 2, len: d },
    { pos: [w / 2, h / 2, 0], rot: -Math.PI / 2, len: d },
  ]
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <Surface art={floorArt} repeat={floorRepeat} fallback={floorColor} map={floorArt ? null : wood} roughness={0.7} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, h, 0]} castShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color={ceilingColor} roughness={0.9} map={wood} />
      </mesh>
      {walls.map(({ pos, rot, len }, i) => (
        <group key={i} position={pos} rotation={[0, rot, 0]}>
          <mesh castShadow receiveShadow>
            <planeGeometry args={[len, h]} />
            <Surface art={wallArt} repeat={[len / 4, h / 4]} fallback={wallColor} color={wallColor} map={plaster} normalMap={plasterN} roughness={0.95} />
          </mesh>
          {/* the wooden frame: sill, rail and the beam under the ceiling */}
          <mesh position={[0, -h / 2 + 0.12, 0.04]} material={m.woodDark}>
            <boxGeometry args={[len, 0.24, 0.08]} />
          </mesh>
          <mesh position={[0, h * 0.12, 0.05]} material={m.woodMid}>
            <boxGeometry args={[len, 0.16, 0.1]} />
          </mesh>
          <mesh position={[0, h / 2 - 0.2, 0.08]} material={m.woodDark}>
            <boxGeometry args={[len, 0.4, 0.16]} />
          </mesh>
          {i === 0 && <Door h={h} day={day} />}
          {/* posts */}
          {Array.from({ length: Math.max(2, Math.round(len / 3.4)) + 1 }, (_, k) => -len / 2 + (k * len) / Math.max(2, Math.round(len / 3.4)))
            .filter((x) => i !== 0 || Math.abs(x) > 1.4)
            .map((x) => (
            <mesh key={x} position={[x, 0, 0.1]} material={m.woodDark} castShadow>
              <boxGeometry args={[0.26, h, 0.2]} />
            </mesh>
          ))}
          {/* walls you can't walk through */}
          <Collider position={[0, 0, -0.25]} size={[len + 1, h, 0.5]} />
        </group>
      ))}
      {/* ceiling beams */}
      {Array.from({ length: Math.round(d / 2.6) }, (_, k) => -d / 2 + ((k + 0.5) * d) / Math.round(d / 2.6)).map((z) => (
        <mesh key={z} position={[0, h - 0.22, z]} material={m.woodDark}>
          <boxGeometry args={[w, 0.3, 0.22]} />
        </mesh>
      ))}
      {border && (
        <group>
          {[-1, 1].map((s) => (
            <mesh key={`b${s}`} position={[0, 0.006, s * (d / 2 - 0.45)]} rotation={[-Math.PI / 2, 0, 0]} material={m.woodDark} receiveShadow>
              <planeGeometry args={[w, 0.9]} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  )
}

/** The way out: sliding paper doors in the near wall, bright with the day outside. */
function Door({ h, day }) {
  const m = getMaterials()
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ map: shojiTexture() }), [])
  useEffect(() => () => mat.dispose(), [mat])
  const { inside } = useSyncExternalStore(subscribeRoom, getRoomSnapshot, getRoomSnapshot)
  mat.color.setRGB(...(day ? [2.0, 1.85, 1.55] : [0.5, 0.55, 0.75]))
  return (
    <group position={[0, -h / 2, 0.03]}>
      {[-0.52, 0.52].map((x) => (
        <mesh key={x} position={[x, 1.32, 0]} material={mat}>
          <planeGeometry args={[1.0, 2.5]} />
        </mesh>
      ))}
      <mesh position={[0, 2.65, 0.04]} material={m.woodDark}>
        <boxGeometry args={[2.4, 0.16, 0.12]} />
      </mesh>
      {[-1.12, 0, 1.12].map((x) => (
        <mesh key={x} position={[x, 1.32, 0.04]} material={m.woodDark}>
          <boxGeometry args={[0.1, 2.64, 0.1]} />
        </mesh>
      ))}
      <Text position={[0, 2.95, 0.06]} fontSize={0.14} color="#f6ead0" outlineWidth={0.01} outlineColor="#1b120b" anchorX="center">
        {inside ? "Exit  ·  F" : ""}
      </Text>
    </group>
  )
}

/** A paper window in a side wall, glowing with the light outside. */
function Window({ position, rotation = 0, width = 1.6, height = 1.5, day }) {
  const m = getMaterials()
  const mat = useMemo(() => {
    const t = shojiTexture()
    return new THREE.MeshBasicMaterial({ map: t, toneMapped: true })
  }, [])
  useEffect(() => () => mat.dispose(), [mat])
  mat.color.setRGB(...(day ? [2.3, 2.05, 1.7] : [0.32, 0.4, 0.62]))
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0, 0.02]} material={mat}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {[
        [0, height / 2 + 0.06, width + 0.2, 0.12],
        [0, -height / 2 - 0.06, width + 0.2, 0.12],
      ].map(([x, y, bw, bh], i) => (
        <mesh key={i} position={[x, y, 0.05]} material={m.woodDark}>
          <boxGeometry args={[bw, bh, 0.1]} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[(s * (width + 0.1)) / 2, 0, 0.05]} material={m.woodDark}>
          <boxGeometry args={[0.1, height + 0.2, 0.1]} />
        </mesh>
      ))}
    </group>
  )
}

/** Windows down both side walls, with light shafts falling in from the west ones. */
function SideWindows({ room, day, count = 2, sill = 1.7 }) {
  const { w, d } = room
  const zs = Array.from({ length: count }, (_, i) => -d / 2 + ((i + 0.5) * d) / count)
  return (
    <group>
      {zs.map((z) => (
        <group key={z}>
          <Window position={[-w / 2 + 0.03, sill + 0.75, z]} rotation={Math.PI / 2} day={day} />
          <Window position={[w / 2 - 0.03, sill + 0.75, z]} rotation={-Math.PI / 2} day={day} />
          <Shaft from={[-w / 2 + 0.1, sill + 0.75, z]} day={day} />
        </group>
      ))}
    </group>
  )
}

/** A paper floor lamp (andon) with a warm light that breathes a little. */
function Andon({ position, light = true, intensity = 9, color = "#ffb766" }) {
  const m = getMaterials()
  const ref = useRef()
  const seed = useMemo(() => Math.random() * 10, [])
  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime + seed
    ref.current.intensity = intensity * (0.92 + Math.sin(t * 7.1) * 0.03 + Math.sin(t * 13.7) * 0.025)
  })
  return (
    <group position={position}>
      {[
        [-0.2, -0.2],
        [0.2, -0.2],
        [-0.2, 0.2],
        [0.2, 0.2],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.55, z]} material={m.woodDark} castShadow>
          <boxGeometry args={[0.05, 1.1, 0.05]} />
        </mesh>
      ))}
      <mesh position={[0, 0.72, 0]} material={m.lanternPaper}>
        <boxGeometry args={[0.36, 0.62, 0.36]} />
      </mesh>
      {light && <pointLight ref={ref} position={[0, 0.8, 0]} intensity={intensity} distance={9} decay={1.6} color={color} />}
    </group>
  )
}

/** A low table with tea things on it. */
function LowTable({ position, rotation = 0, size = [1.6, 1] }) {
  const m = getMaterials()
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.36, 0]} material={m.lacquer} castShadow receiveShadow>
        <boxGeometry args={[size[0], 0.06, size[1]]} />
      </mesh>
      {[
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ].map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[(sx * size[0]) / 2.3, 0.17, (sz * size[1]) / 2.3]} material={m.woodDark}>
          <boxGeometry args={[0.07, 0.34, 0.07]} />
        </mesh>
      ))}
      <mesh position={[0.2, 0.47, 0]} material={m.stoneDark} castShadow>
        <sphereGeometry args={[0.11, 14, 10]} />
      </mesh>
      {[-0.25, -0.05].map((x) => (
        <mesh key={x} position={[x, 0.43, 0.2]} material={m.plaster}>
          <cylinderGeometry args={[0.05, 0.04, 0.08, 12]} />
        </mesh>
      ))}
      <Collider position={[0, 0.4, 0]} size={[size[0], 0.8, size[1]]} />
    </group>
  )
}

function Cushion({ position, color = "#7a2f2a" }) {
  return (
    <mesh position={[position[0], 0.07, position[2]]} castShadow receiveShadow>
      <boxGeometry args={[0.7, 0.12, 0.7]} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  )
}

/** A painting on a wall: a hanging scroll, a screen or a framed picture. */
function Painting({ position, rotation = 0, art, size = [1.2, 1.8], fallback = "#e8dcc0", frame = "scroll", glow = 0 }) {
  const m = getMaterials()
  const tex = useArt(art, 1)
  const [w, h] = size
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[w, h]} />
        {glow ? (
          <meshBasicMaterial key={tex ? "a" : "b"} map={tex} color={tex ? new THREE.Color(glow, glow, glow) : fallback} toneMapped />
        ) : (
          <meshStandardMaterial key={tex ? "a" : "b"} map={tex} color={tex ? "#ffffff" : fallback} roughness={0.8} />
        )}
      </mesh>
      {frame === "scroll" ? (
        [h / 2 + 0.05, -h / 2 - 0.05].map((y) => (
          <mesh key={y} position={[0, y, 0.05]} rotation={[0, 0, Math.PI / 2]} material={m.woodDark}>
            <cylinderGeometry args={[0.035, 0.035, w + 0.18, 8]} />
          </mesh>
        ))
      ) : frame === "frame" ? (
        <mesh position={[0, 0, -0.01]} material={m.woodDark}>
          <boxGeometry args={[w + 0.16, h + 0.16, 0.05]} />
        </mesh>
      ) : null}
    </group>
  )
}

/** A gold folding screen: panels zig-zagging, the painting spread across them. */
function FoldingScreen({ position, rotation = 0, width = 7, height = 2.6, panels = 6 }) {
  const m = getMaterials()
  const tex = useArt("folding-screen", 1)
  const pw = width / panels
  const mats = useMemo(
    () =>
      Array.from({ length: panels }, (_, i) => {
        if (!tex) return null
        const t = tex.clone()
        t.repeat.set(1 / panels, 1)
        t.offset.set(i / panels, 0)
        t.needsUpdate = true
        return new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.25 })
      }),
    [tex, panels],
  )
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {Array.from({ length: panels }, (_, i) => {
        const x = -width / 2 + pw * (i + 0.5)
        const zz = i % 2 ? 0.12 : -0.12
        const ry = i % 2 ? 0.22 : -0.22
        return (
          <group key={i} position={[x, height / 2 + 0.06, zz]} rotation={[0, ry, 0]}>
            <mesh material={mats[i] ?? m.gold} castShadow receiveShadow>
              <boxGeometry args={[pw * 1.02, height, 0.03]} />
            </mesh>
            <mesh position={[0, 0, -0.005]} material={m.lacquer}>
              <boxGeometry args={[pw * 1.06, height + 0.08, 0.025]} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

/** The building's story, on a board you can walk up to and read (E opens the full dialogue). */
function StoryBoard({ room, id, width = 5.6, height = 3.4, stand = false }) {
  const m = getMaterials()
  const info = INFO[id]
  const lines = useMemo(() => clean(info.description).slice(0, 6), [info])
  const z = room.board - room.z
  const y = stand ? 1.9 : 2.2
  return (
    <group position={[room.boardX, 0, z]} rotation={[0, Math.PI + (room.boardX ? Math.sign(room.boardX) * 0.3 : 0), 0]}>
      {stand &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[(s * (width + 0.2)) / 2, 1.6, 0]} material={m.woodDark} castShadow>
            <boxGeometry args={[0.16, 3.2, 0.16]} />
          </mesh>
        ))}
      <mesh position={[0, y, -0.04]} material={m.woodDark} castShadow>
        <boxGeometry args={[width + 0.24, height + 0.24, 0.08]} />
      </mesh>
      <mesh position={[0, y, 0.005]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial color="#efe4cc" roughness={0.9} />
      </mesh>
      <Text position={[0, y + height / 2 - 0.42, 0.02]} fontSize={0.34} color="#2a1a0e" anchorX="center" anchorY="middle" maxWidth={width - 0.4}>
        {info.title}
      </Text>
      <mesh position={[0, y + height / 2 - 0.72, 0.012]}>
        <planeGeometry args={[width * 0.5, 0.012]} />
        <meshBasicMaterial color="#b0442c" />
      </mesh>
      <Text
        position={[-width / 2 + 0.32, y + height / 2 - 0.9, 0.02]}
        fontSize={0.155}
        lineHeight={1.42}
        color="#24160a"
        anchorX="left"
        anchorY="top"
        maxWidth={width - 0.64}
      >
        {lines.join("\n\n")}
      </Text>
      <Text position={[0, y - height / 2 + 0.24, 0.02]} fontSize={0.12} color="#8a3a22" anchorX="center" anchorY="middle" maxWidth={width - 0.4}>
        {info.skills.join("  ·  ")}
      </Text>
      {stand && <Collider position={[0, 1.6, 0]} size={[width + 0.4, 3.2, 0.4]} />}
    </group>
  )
}

/** A sleeping cat: breathes, flicks its tail, and lifts its head when someone pets it. */
export function Cat({ position, rotation = 0, color = "#e8e2d6", patch = "#c47a3a", secret }) {
  const head = useRef()
  const tail = useRef()
  const body = useRef()
  const woke = useRef(0)
  useEffect(() => onSecret((s) => s.id === secret && (woke.current = 4)), [secret])
  const fur = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 1 }), [color])
  const spot = useMemo(() => new THREE.MeshStandardMaterial({ color: patch, roughness: 1 }), [patch])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    woke.current = Math.max(0, woke.current - dt)
    const up = Math.min(1, woke.current)
    if (body.current) body.current.scale.y = 1 + Math.sin(t * 1.6) * 0.03
    if (tail.current) tail.current.rotation.y = Math.sin(t * (0.8 + up * 4)) * (0.35 + up * 0.4)
    if (head.current) {
      head.current.rotation.x += ((up ? -0.5 : 0.25) - head.current.rotation.x) * Math.min(1, dt * 4)
      head.current.rotation.z = up ? Math.sin(t * 3) * 0.15 : 0
    }
  })
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh ref={body} position={[0, 0.16, 0]} scale={[0.26, 0.17, 0.4]} material={fur} castShadow>
        <sphereGeometry args={[1, 18, 12]} />
      </mesh>
      <mesh position={[0.08, 0.27, -0.05]} scale={[0.13, 0.06, 0.18]} material={spot}>
        <sphereGeometry args={[1, 12, 8]} />
      </mesh>
      <group ref={head} position={[0, 0.22, 0.36]}>
        <mesh scale={[0.15, 0.13, 0.14]} material={fur} castShadow>
          <sphereGeometry args={[1, 16, 12]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.08, 0.12, -0.01]} rotation={[0, 0, -s * 0.3]} material={s > 0 ? spot : fur}>
            <coneGeometry args={[0.045, 0.1, 4]} />
          </mesh>
        ))}
        {[-1, 1].map((s) => (
          <mesh key={`e${s}`} position={[s * 0.055, 0.02, 0.125]}>
            <boxGeometry args={[0.04, 0.008, 0.01]} />
            <meshBasicMaterial color="#2a2018" />
          </mesh>
        ))}
      </group>
      <group ref={tail} position={[0, 0.1, -0.36]}>
        <mesh position={[0.12, 0, -0.14]} rotation={[0, 0.9, Math.PI / 2]} material={fur}>
          <capsuleGeometry args={[0.035, 0.34, 4, 8]} />
        </mesh>
      </group>
    </group>
  )
}

/** A wall of wooden plaques, each with a short line. */
function PlaqueWall({ position, rotation = 0, items, cols = 4, w = 0.62, h = 0.42, color = "#c8a46a" }) {
  const m = getMaterials()
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {items.map((label, i) => {
        const x = ((i % cols) - (cols - 1) / 2) * (w + 0.12)
        const y = -Math.floor(i / cols) * (h + 0.14)
        const tilt = Math.sin(i * 12.9) * 0.06
        return (
          <group key={i} position={[x, y, 0.03]} rotation={[0, 0, tilt]}>
            <mesh>
              <boxGeometry args={[w, h, 0.03]} />
              <meshStandardMaterial color={color} roughness={0.8} />
            </mesh>
            <Text position={[0, 0, 0.02]} fontSize={0.075} color="#3a2412" maxWidth={w - 0.08} textAlign="center" anchorX="center" anchorY="middle">
              {label}
            </Text>
          </group>
        )
      })}
      <mesh position={[((cols - 1) / 2) * 0, 0.36, 0.02]} material={m.woodDark}>
        <boxGeometry args={[cols * (w + 0.12) + 0.2, 0.06, 0.06]} />
      </mesh>
    </group>
  )
}

/** A candle with a flame that flickers. */
function Candle({ position, light = false }) {
  const flame = useRef()
  const lamp = useRef()
  const seed = useMemo(() => Math.random() * 20, [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed
    const f = 0.85 + Math.sin(t * 17) * 0.08 + Math.sin(t * 29) * 0.07
    if (flame.current) flame.current.scale.set(1, f * 1.2, 1)
    if (lamp.current) lamp.current.intensity = 3.2 * f
  })
  return (
    <group position={position}>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.035, 0.04, 0.24, 10]} />
        <meshStandardMaterial color="#f3ead6" roughness={0.6} />
      </mesh>
      <mesh ref={flame} position={[0, 0.28, 0]}>
        <sphereGeometry args={[0.025, 8, 6]} />
        <meshBasicMaterial color={new THREE.Color(4, 2.4, 0.9)} toneMapped />
      </mesh>
      {light && <pointLight ref={lamp} position={[0, 0.4, 0]} distance={5} decay={2} color="#ffb05a" />}
    </group>
  )
}

/** A screen that types out lines, one after another. */
function Terminal({ position, rotation = 0, lines, color = "#9cf0b0", width = 1.3, height = 0.8, accent = "#6a45c4" }) {
  const [shown, setShown] = useState(1)
  useEffect(() => {
    const id = setInterval(() => setShown((n) => (n >= lines.length + 3 ? 1 : n + 1)), 900)
    return () => clearInterval(id)
  }, [lines.length])
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0, -0.03]}>
        <boxGeometry args={[width + 0.08, height + 0.08, 0.05]} />
        <meshStandardMaterial color="#1a1a1e" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial color={new THREE.Color("#0c1016").multiplyScalar(1)} />
      </mesh>
      <mesh position={[0, height / 2 - 0.035, 0.002]}>
        <planeGeometry args={[width, 0.07]} />
        <meshBasicMaterial color={new THREE.Color(accent).multiplyScalar(1.6)} />
      </mesh>
      <Text position={[-width / 2 + 0.06, height / 2 - 0.11, 0.005]} fontSize={0.055} lineHeight={1.5} color={color} anchorX="left" anchorY="top" maxWidth={width - 0.12}>
        {lines.slice(0, Math.min(shown, lines.length)).join("\n") + (shown <= lines.length ? " _" : "")}
      </Text>
      <pointLight position={[0, 0, 0.5]} intensity={1.6} distance={3} decay={2} color={color} />
    </group>
  )
}

/** A desk with a screen on it. */
function Desk({ position, rotation = 0, lines, accent }) {
  const m = getMaterials()
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.74, 0]} material={m.woodLight} castShadow receiveShadow>
        <boxGeometry args={[1.8, 0.06, 0.8]} />
      </mesh>
      {[-0.82, 0.82].map((x) => (
        <mesh key={x} position={[x, 0.37, 0]} material={m.woodDark}>
          <boxGeometry args={[0.06, 0.74, 0.7]} />
        </mesh>
      ))}
      <Terminal position={[0, 1.22, -0.22]} lines={lines} accent={accent} width={1.0} height={0.6} />
      <mesh position={[0, 0.79, 0.12]}>
        <boxGeometry args={[0.6, 0.02, 0.2]} />
        <meshStandardMaterial color="#2a2a2e" roughness={0.6} />
      </mesh>
      <mesh position={[0.5, 0.82, 0.1]} material={m.plaster}>
        <cylinderGeometry args={[0.05, 0.045, 0.11, 12]} />
      </mesh>
      <Collider position={[0, 0.5, 0]} size={[1.8, 1, 0.8]} />
    </group>
  )
}

function Plant({ position, scale = 1 }) {
  const m = getMaterials()
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.22, 0]} material={m.stoneDark} castShadow>
        <cylinderGeometry args={[0.22, 0.17, 0.44, 12]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position={[Math.cos(i * 1.3) * 0.12, 0.62 + (i % 2) * 0.12, Math.sin(i * 1.3) * 0.12]} material={m.foliage} castShadow>
          <icosahedronGeometry args={[0.22, 1]} />
        </mesh>
      ))}
    </group>
  )
}

function Bookshelf({ position, rotation = 0, width = 2.4, height = 3 }) {
  const m = getMaterials()
  const spines = useArt("book-spines", [width / 1.2, 1])
  const shelves = 5
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, height / 2, -0.02]} material={m.woodDark} castShadow>
        <boxGeometry args={[width, height, 0.5]} />
      </mesh>
      {Array.from({ length: shelves }, (_, i) => (
        <mesh key={i} position={[0, 0.35 + (i * (height - 0.5)) / shelves + 0.22, 0.24]}>
          <planeGeometry args={[width - 0.16, (height - 0.5) / shelves - 0.08]} />
          <meshStandardMaterial key={spines ? "a" : "b"} map={spines} color={spines ? "#ffffff" : ["#7a2f2a", "#2f4a6a", "#8a6a2a"][i % 3]} roughness={0.85} />
        </mesh>
      ))}
      <Collider position={[0, height / 2, 0]} size={[width, height, 0.6]} />
    </group>
  )
}

/** A paper lantern hanging from the beams, swaying a little in a draught. Glows, without a light of its own. */
export function Chochin({ position, drop = 1.6, color = "#c8321e", mark = "祭", phase = 0, day }) {
  const ref = useRef()
  const paper = useMemo(
    () => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: day ? 0.55 : 1.5, roughness: 0.9 }),
    [color, day],
  )
  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime + phase
    ref.current.rotation.z = Math.sin(t * 0.8) * 0.035
    ref.current.rotation.x = Math.sin(t * 0.6 + 1.3) * 0.025
  })
  return (
    <group position={position}>
      <group ref={ref}>
        <mesh position={[0, -drop / 2, 0]}>
          <cylinderGeometry args={[0.008, 0.008, drop, 4]} />
          <meshStandardMaterial color="#1b1410" />
        </mesh>
        <group position={[0, -drop - 0.42, 0]}>
          <mesh material={paper} scale={[1, 1.3, 1]}>
            <sphereGeometry args={[0.32, 20, 14]} />
          </mesh>
          {[-0.4, 0.4].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <cylinderGeometry args={[0.17, 0.17, 0.07, 16]} />
              <meshStandardMaterial color="#141110" roughness={0.6} />
            </mesh>
          ))}
          <Text position={[0, 0, 0.325]} fontSize={0.22} color="#1a0f0a" anchorX="center" anchorY="middle">
            {mark}
          </Text>
        </group>
      </group>
    </group>
  )
}

// ---------- things to find (each reacts when you find it) ----------

/** A bronze gong on a wooden frame. Strike it (E): it swings and shivers for a while. */
function Gong({ position, rotation = 0 }) {
  const m = getMaterials()
  const disc = useRef()
  const hit = useRef(-1)
  useEffect(() => onSecret((s) => s.id === "gong" && (hit.current = 0)), [])
  useFrame((_, dt) => {
    if (!disc.current || hit.current < 0) return
    hit.current += dt
    const k = hit.current
    const amp = Math.exp(-k * 0.8)
    disc.current.rotation.x = Math.sin(k * 6.5) * 0.2 * amp
    disc.current.children[2].scale.setScalar(1 + Math.sin(k * 95) * 0.015 * amp)
    if (k > 7) hit.current = -1
  })
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 1.25, 0]} material={m.woodDark} castShadow>
          <boxGeometry args={[0.13, 2.5, 0.13]} />
        </mesh>
      ))}
      <mesh position={[0, 2.5, 0]} material={m.vermilion} castShadow>
        <boxGeometry args={[2.4, 0.15, 0.18]} />
      </mesh>
      <mesh position={[0, 0.06, 0]} material={m.woodDark} receiveShadow>
        <boxGeometry args={[2.3, 0.12, 0.55]} />
      </mesh>
      <group ref={disc} position={[0, 2.42, 0]}>
        {[-0.32, 0.32].map((x) => (
          <mesh key={x} position={[x * 0.5, -0.17, 0]} rotation={[0, 0, x > 0 ? -0.55 : 0.55]}>
            <cylinderGeometry args={[0.008, 0.008, 0.4, 4]} />
            <meshStandardMaterial color="#2a2018" />
          </mesh>
        ))}
        <mesh position={[0, -0.32, 0]}>
          <torusGeometry args={[0.04, 0.008, 4, 10]} />
          <meshStandardMaterial color="#2a2018" />
        </mesh>
        <group position={[0, -1.05, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.bronze} castShadow>
            <cylinderGeometry args={[0.72, 0.72, 0.05, 48]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.03]}>
            <cylinderGeometry args={[0.22, 0.24, 0.04, 32]} />
            <meshStandardMaterial color="#d8a640" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.026]}>
            <torusGeometry args={[0.55, 0.012, 6, 48]} />
            <meshStandardMaterial color="#6b4a1c" metalness={0.7} roughness={0.4} />
          </mesh>
        </group>
      </group>
      {/* the mallet, leaning on a post */}
      <group position={[1.15, 0, 0.2]} rotation={[0.25, 0, -0.2]}>
        <mesh position={[0, 0.5, 0]} material={m.woodLight}>
          <cylinderGeometry args={[0.025, 0.025, 1, 6]} />
        </mesh>
        <mesh position={[0, 1.02, 0]}>
          <sphereGeometry args={[0.1, 12, 10]} />
          <meshStandardMaterial color="#e9dfc8" roughness={1} />
        </mesh>
      </group>
      <Collider position={[0, 1.2, 0]} size={[2.4, 2.4, 0.55]} />
    </group>
  )
}

const steamTex = (() => {
  let tex = null
  return () => {
    if (tex || typeof document === "undefined") return tex
    const c = document.createElement("canvas")
    c.width = c.height = 64
    const g = c.getContext("2d")
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, "rgba(255,255,255,0.9)")
    grad.addColorStop(0.5, "rgba(255,255,255,0.25)")
    grad.addColorStop(1, "rgba(255,255,255,0)")
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    tex = new THREE.CanvasTexture(c)
    return tex
  }
})()

/** Steam curling up from a teapot or a cup. */
export function Steam({ position, count = 5, height = 0.7, size = 0.16 }) {
  const ref = useRef()
  const mats = useMemo(
    () => Array.from({ length: count }, () => new THREE.SpriteMaterial({ map: steamTex(), transparent: true, depthWrite: false, opacity: 0 })),
    [count],
  )
  useFrame(({ clock }) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    ref.current.children.forEach((sp, i) => {
      const k = (t * 0.32 + i / count) % 1
      sp.position.set(Math.sin(t * 1.3 + i * 2.1) * 0.05 * k * 3, k * height, Math.cos(t * 1.1 + i) * 0.04 * k * 3)
      const sc = size * (0.5 + k * 1.6)
      sp.scale.set(sc, sc, sc)
      mats[i].opacity = Math.sin(k * Math.PI) * 0.32
    })
  })
  return (
    <group ref={ref} position={position}>
      {mats.map((mat, i) => (
        <sprite key={i} material={mat} />
      ))}
    </group>
  )
}

/** A whiteboard on wheels, with someone's debugging order on it. */
function Whiteboard({ position, rotation = 0 }) {
  const m = getMaterials()
  const steps = ["1. reproduce it", "2. read the source", "3. fix it", "4. tell the customer first"]
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-0.85, 0.85].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.95, 0]} material={m.bronze}>
            <cylinderGeometry args={[0.025, 0.025, 1.9, 8]} />
          </mesh>
          <mesh position={[x, 0.04, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.bronze}>
            <cylinderGeometry args={[0.02, 0.02, 0.6, 6]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 1.38, 0]} castShadow>
        <boxGeometry args={[1.86, 1.12, 0.035]} />
        <meshStandardMaterial color="#f3f3ef" roughness={0.22} metalness={0.05} />
      </mesh>
      <mesh position={[0, 1.38, -0.001]}>
        <boxGeometry args={[1.92, 1.18, 0.03]} />
        <meshStandardMaterial color="#9aa0a6" metalness={0.8} roughness={0.35} />
      </mesh>
      <Text position={[-0.8, 1.8, 0.02]} fontSize={0.085} color="#1d3f8f" anchorX="left" anchorY="middle">
        debugging, in order:
      </Text>
      {steps.map((line, i) => (
        <Text key={line} position={[-0.74, 1.6 - i * 0.17, 0.02]} fontSize={0.075} color={i === 3 ? "#b3261e" : "#1f2937"} anchorX="left" anchorY="middle">
          {line}
        </Text>
      ))}
      {[0, 1].map((k) => (
        <mesh key={k} position={[-0.14, 1.02 - k * 0.03, 0.02]} rotation={[0, 0, 0.01 * (k ? -1 : 1)]}>
          <planeGeometry args={[1.12, 0.008]} />
          <meshBasicMaterial color="#b3261e" />
        </mesh>
      ))}
      {/* a tray of markers */}
      <mesh position={[0, 0.8, 0.05]} material={m.bronze}>
        <boxGeometry args={[0.8, 0.02, 0.08]} />
      </mesh>
      {["#b3261e", "#1d3f8f", "#1f2937"].map((c, i) => (
        <mesh key={c} position={[-0.2 + i * 0.16, 0.83, 0.05]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.014, 0.014, 0.13, 6]} />
          <meshStandardMaterial color={c} roughness={0.5} />
        </mesh>
      ))}
      <Collider position={[0, 0.9, 0]} size={[2, 1.8, 0.5]} />
    </group>
  )
}

/** One book sticking out of the shelf. Pull it (E): it slides out and glows. */
function PulledBook({ position, rotation = 0 }) {
  const ref = useRef()
  const glow = useRef()
  const out = useRef(0)
  const want = useRef(0)
  useEffect(() => onSecret((s) => s.id === "book" && (want.current = 1)), [])
  useFrame((_, dt) => {
    out.current += (want.current - out.current) * Math.min(1, dt * 3)
    if (ref.current) ref.current.position.z = 0.06 + out.current * 0.16
    if (glow.current) glow.current.intensity = out.current * 2.2
  })
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <group ref={ref}>
        <mesh castShadow>
          <boxGeometry args={[0.07, 0.34, 0.26]} />
          <meshStandardMaterial color="#6e1f1a" roughness={0.6} />
        </mesh>
        {[-0.11, 0.11].map((y) => (
          <mesh key={y} position={[0, y, 0.131]}>
            <planeGeometry args={[0.072, 0.012]} />
            <meshStandardMaterial color="#d6aa45" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
      </group>
      <pointLight ref={glow} position={[0, 0, 0.5]} distance={2.2} color="#ffd38a" intensity={0} />
    </group>
  )
}

/** A shrine bell with a red-and-white rope. Ring it (E) and it swings. */
function BellStand({ position, rotation = 0 }) {
  const m = getMaterials()
  const swing = useRef()
  const hit = useRef(-1)
  useEffect(() => onSecret((s) => s.id === "bell" && (hit.current = 0)), [])
  useFrame((_, dt) => {
    if (!swing.current) return
    if (hit.current >= 0) {
      hit.current += dt
      swing.current.rotation.x = Math.sin(hit.current * 5) * 0.32 * Math.exp(-hit.current * 0.9)
      if (hit.current > 6) hit.current = -1
    }
  })
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, 1.35, 0]} material={m.vermilion} castShadow>
          <boxGeometry args={[0.1, 2.7, 0.1]} />
        </mesh>
      ))}
      <mesh position={[0, 2.72, 0]} material={m.lacquer}>
        <boxGeometry args={[1.5, 0.12, 0.2]} />
      </mesh>
      <group ref={swing} position={[0, 2.66, 0]}>
        <mesh position={[0, -0.3, 0]} material={m.bronze} castShadow>
          <sphereGeometry args={[0.2, 20, 14]} />
        </mesh>
        <mesh position={[0, -0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.07, 0.012, 6, 16]} />
          <meshStandardMaterial color="#2b2014" />
        </mesh>
        {/* the twisted rope: alternating red and white bands */}
        {Array.from({ length: 12 }, (_, i) => (
          <mesh key={i} position={[0, -0.6 - i * 0.12, 0]}>
            <cylinderGeometry args={[0.035, 0.035, 0.12, 8]} />
            <meshStandardMaterial color={i % 2 ? "#f2ece0" : "#b8241c"} roughness={0.9} />
          </mesh>
        ))}
      </group>
      {/* the offering box below */}
      <mesh position={[0, 0.3, 0.25]} material={m.woodDark} castShadow>
        <boxGeometry args={[1, 0.6, 0.5]} />
      </mesh>
      <Text position={[0, 0.36, 0.505]} fontSize={0.13} color="#e9d9a8" anchorX="center" anchorY="middle">
        奉納
      </Text>
      <Collider position={[0, 0.8, 0.1]} size={[1.3, 1.6, 0.8]} />
    </group>
  )
}

// ---------- the rooms ----------

const spot = (key) => {
  const [, x, z] = ROOM_SPOTS[key]
  return [x, 0, z]
}

function HallRoom({ room, id, day }) {
  const m = getMaterials()
  const { w, d, h } = room
  return (
    <group>
      <Shell room={room} day={day} floorArt="tatami" floorRepeat={[w / 1.8, d / 3.6]} floorColor="#b8ac78" wallArt="plaster" />
      {/* two rows of lacquered pillars */}
      {[-1, 1].map((s) =>
        [-5, -1, 3].map((z) => (
          <group key={`${s}${z}`} position={[s * (w / 2 - 3.2), 0, z]}>
            <mesh position={[0, h / 2, 0]} material={m.vermilion} castShadow receiveShadow>
              <cylinderGeometry args={[0.32, 0.36, h, 16]} />
            </mesh>
            <mesh position={[0, 0.12, 0]} material={m.stone}>
              <cylinderGeometry args={[0.5, 0.56, 0.24, 16]} />
            </mesh>
            <Collider position={[0, 1, 0]} size={[0.8, 2, 0.8]} />
          </group>
        )),
      )}
      {/* the dais and the gold screen behind it */}
      <mesh position={[0, 0.2, d / 2 - 2]} material={m.woodDark} castShadow receiveShadow>
        <boxGeometry args={[9, 0.4, 3.4]} />
      </mesh>
      <Collider position={[0, 0.5, d / 2 - 2]} size={[9, 1, 3.4]} />
      <FoldingScreen position={[0, 0.4, d / 2 - 0.9]} rotation={Math.PI} width={8.4} height={3.2} />
      <Cushion position={[0, 0.4, d / 2 - 2.2]} color="#7a1f1f" />
      {[-3.6, 3.6].map((x) => (
        <Candle key={x} position={[x, 0.4, d / 2 - 1.4]} light={x > 0} />
      ))}
      <StoryBoard room={room} id={id} stand width={4.6} height={3.1} />
      {/* scrolls down the side walls, wave paintings by the door */}
      <Painting position={[-w / 2 + 0.06, 3.3, 3]} rotation={Math.PI / 2} art="scroll-mountains" size={[1.4, 2.1]} />
      <Painting position={[w / 2 - 0.06, 3.3, 3]} rotation={-Math.PI / 2} art="scroll-crane" size={[1.4, 2.1]} />
      {[-1, 1].map((s) => (
        <Painting key={s} position={[s * (w / 4 + 1), 2.1, -d / 2 + 0.07]} art="wave-panel" size={[4.2, 2.8]} frame="frame" fallback="#d8cfb8" />
      ))}
      <SideWindows room={room} day={day} count={3} sill={2.4} />
      <LowTable position={[4.2, 0, 3.2]} rotation={-0.2} />
      <Steam position={[4.4, 0.6, 3.16]} />
      <Gong position={spot("gong")} rotation={Math.PI / 2} />
      <Cushion position={[4.2, 0, 2.2]} />
      <Cushion position={[5.2, 0, 3.4]} color="#2f4a6a" />
      <Cat position={[...spot("cat")].map((v, i) => (i === 1 ? 0.12 : v))} rotation={2.2} secret="cat" />
      <Cushion position={spot("cat")} color="#c9a24a" />
      {[
        [-w / 2 + 1.4, -d / 2 + 1.4],
        [w / 2 - 1.4, -d / 2 + 1.4],
        [-w / 2 + 1.4, d / 2 - 1.4],
        [w / 2 - 1.4, d / 2 - 1.4],
      ].map(([x, z], i) => (
        <Andon key={i} position={[x, 0, z]} light={i < 2 || !day} intensity={day ? 6 : 12} />
      ))}
      {/* paper lanterns down the aisle */}
      {[-2.4, 2.4].map((x) =>
        [-3.4, 0.8].map((z, k) => <Chochin key={`${x}${z}`} position={[x, h - 0.25, z]} drop={1.5 + k * 0.25} phase={x + z} day={day} />),
      )}
      <pointLight position={[0, h - 1.4, 0]} intensity={day ? 18 : 30} distance={26} decay={1.4} color="#ffcf96" />
      <Dust w={w} d={d} h={h} count={340} opacity={day ? 0.75 : 0.4} />
    </group>
  )
}

const STUDIO = {
  hiringbae: {
    lines: [
      ["$ oz debug --live", "reading stripe-node 14.2 docs...", "found it: idempotency key reused", "? apply the fix (y/n)"],
      ["$ oz sdk generate --langs 7", "go  python  ts  java  ruby  php  c#", "running tests... 412 passed", "published ✓"],
      ["$ oz retrieve 'webhook retries'", "10,000+ doc sources", "200 parallel requests", "p95 < 10 s"],
    ],
    plants: true,
  },
  omi: {
    lines: [
      ["recording... ●", "audio kept on device", "transcript saved ✓", "safe to upload"],
      ["posthog: exits by screen", "tasks        25%", "conversations 14%", "ask omi      9%"],
      ["app store rating", "3.9 → 4.5 ★", "", "thank you, beta testers"],
    ],
  },
  atigercub: {
    lines: [
      ["kintact-api (go, grpc)", "signal protocol: ok", "2fa: ok", "media: encrypted ✓"],
      ["stripe: paid storage", "redis sync: healthy", "rate limits: on", ""],
      ["ios build 1.0 (react native)", "app store ready ✓", "", ""],
    ],
  },
  oregonState: {
    lines: [
      ["angular 14 + drupal 10", "page load   -40%", "session     +50%", "bounce      -25%"],
      ["scarr: lra on 300 GB traces", "numba jit... ok", "c++ path... ok", "faster ✓"],
      ["$ ng build --prod", "✓ done", "", "go beavs"],
    ],
  },
  agrosperity: {
    lines: [
      ["kivi credit score", "ndvi: 0.71 healthy", "farmer: approved ✓", ""],
      ["kafka: 5,000+ tx today", "spring boot: 16 services", "postgres: ok", ""],
      ["integrations", "equifax ✓  razorpay ✓", "docusign ✓  sso ✓", ""],
    ],
  },
}

function Pendant({ position }) {
  const ring = useRef()
  const bars = useRef([])
  const hot = useRef(0)
  useEffect(() => onSecret((s) => s.id === "pendant" && (hot.current = 4)), [])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    hot.current = Math.max(0, hot.current - dt)
    const k = 1 + Math.min(1, hot.current) * 2
    if (ring.current) ring.current.material.color.setRGB(0.6 * k + Math.sin(t * 2) * 0.2, 1.1 * k, 1.6 * k)
    bars.current.forEach((b, i) => b && (b.scale.y = 0.3 + Math.abs(Math.sin(t * (3 + i) + i)) * (0.6 + hot.current * 0.3)))
  })
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.42, 1, 24]} />
        <meshStandardMaterial color="#f2f0ec" roughness={0.35} />
      </mesh>
      <group position={[0, 1.32, 0]} rotation={[0, 0, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.2, 0.2, 0.08, 32]} />
          <meshStandardMaterial color="#f8f8f6" roughness={0.25} metalness={0.1} />
        </mesh>
        <mesh ref={ring} position={[0, 0, 0.045]}>
          <ringGeometry args={[0.07, 0.09, 32]} />
          <meshBasicMaterial color="#9fdcff" />
        </mesh>
        {Array.from({ length: 7 }, (_, i) => (
          <mesh key={i} ref={(el) => (bars.current[i] = el)} position={[(i - 3) * 0.07, 0.42, 0]}>
            <boxGeometry args={[0.035, 0.22, 0.01]} />
            <meshBasicMaterial color={new THREE.Color(0.6, 1.4, 2.0)} />
          </mesh>
        ))}
      </group>
      <Collider position={[0, 0.6, 0]} size={[0.9, 1.2, 0.9]} />
    </group>
  )
}

function Pennant({ position, rotation = 0, color = "#d73f09" }) {
  const ref = useRef()
  useFrame(({ clock }) => ref.current && (ref.current.rotation.y = Math.sin(clock.elapsedTime * 1.3) * 0.12))
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <group ref={ref}>
        <mesh position={[0.6, 0, 0]} rotation={[0, 0, 0]}>
          <shapeGeometry args={[new THREE.Shape([new THREE.Vector2(-0.6, 0.25), new THREE.Vector2(0.75, 0), new THREE.Vector2(-0.6, -0.25)])]} />
          <meshStandardMaterial color={color} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <Text position={[0.45, 0, 0.01]} fontSize={0.13} color="#111" anchorX="center" anchorY="middle">
          BEAVS
        </Text>
      </group>
    </group>
  )
}

function Plush({ position }) {
  const ref = useRef()
  const hug = useRef(0)
  useEffect(() => onSecret((s) => s.id === "plush" && (hug.current = 1.5)), [])
  useFrame((_, dt) => {
    hug.current = Math.max(0, hug.current - dt)
    if (ref.current) ref.current.scale.setScalar(1 + Math.sin(hug.current * 12) * 0.08 * hug.current)
  })
  const orange = "#e0892f"
  return (
    <group ref={ref} position={position}>
      <mesh position={[0, 0.25, 0]} scale={[0.26, 0.24, 0.22]}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color={orange} roughness={1} />
      </mesh>
      <mesh position={[0, 0.58, 0.02]} scale={[0.2, 0.18, 0.18]}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial color={orange} roughness={1} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.13, 0.74, 0]}>
          <sphereGeometry args={[0.06, 8, 6]} />
          <meshStandardMaterial color="#2a1a10" roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 0.55, 0.17]} scale={[0.09, 0.07, 0.05]}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshStandardMaterial color="#fff3e0" roughness={1} />
      </mesh>
      {[-0.1, 0, 0.1].map((x) => (
        <mesh key={x} position={[x, 0.36, 0.21]}>
          <boxGeometry args={[0.025, 0.12, 0.01]} />
          <meshBasicMaterial color="#2a1a10" />
        </mesh>
      ))}
    </group>
  )
}

/** One studio per company: desks with screens, the company's colour, and its own thing to find. */
function StudioRoom({ room, id, day }) {
  const m = getMaterials()
  const { w, d, h } = room
  const cfg = STUDIO[id]
  const accent = room.accent
  const accentMat = useMemo(() => new THREE.MeshStandardMaterial({ color: accent, roughness: 0.7 }), [accent])
  return (
    <group>
      <Shell room={room} day={day} floorArt="wood-floor" floorRepeat={[w / 3, d / 3]} floorColor="#6b4a30" wallArt="plaster" border={false} />
      {/* the company's colour: a long banner and a rug */}
      <mesh position={[0, 0.01, 0.4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w * 0.55, d * 0.42]} />
        <meshStandardMaterial color={accent} roughness={1} />
      </mesh>
      <mesh position={[0, 0.012, 0.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w * 0.5, d * 0.37]} />
        <meshStandardMaterial color="#8c7a5e" roughness={1} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (w / 2 - 1.5), h - 1.4, d / 2 - 0.08]} rotation={[0, Math.PI, 0]} material={accentMat}>
          <planeGeometry args={[0.9, 2.2]} />
        </mesh>
      ))}
      <StoryBoard room={room} id={id} width={5.2} height={3.1} />
      {cfg.lines.map((lines, i) => (
        <Desk key={i} position={[[-3.6, 3.8, -4.7][i], 0, [1.8, 1.8, -2.6][i]]} rotation={i === 2 ? Math.PI / 2 : 0} lines={lines} accent={accent} />
      ))}
      {[-1, 1].map((s) => (
        <Plant key={s} position={[s * (w / 2 - 0.8), 0, -d / 2 + 0.9]} scale={1.3} />
      ))}
      {id === "omi" && (
        <>
          <Pendant position={spot("pendant")} />
          <Painting position={[w / 2 - 0.06, 2.3, -0.6]} rotation={-Math.PI / 2} art="night-city" size={[3.2, 2.1]} frame="frame" glow={day ? 1.25 : 0.9} fallback="#26324a" />
        </>
      )}
      {id === "hiringbae" && (
        <group position={spot("note")}>
          <mesh position={[0.36, 1.42, -0.2]} rotation={[0, 0, 0.08]}>
            <planeGeometry args={[0.16, 0.16]} />
            <meshStandardMaterial color="#ffe36b" roughness={0.9} />
          </mesh>
          {/* the team's hoodie on a stand */}
          <group position={[-1.6, 0, 0.6]}>
            <mesh position={[0, 0.8, 0]} material={m.woodDark}>
              <cylinderGeometry args={[0.03, 0.03, 1.6, 6]} />
            </mesh>
            <mesh position={[0, 1.35, 0]} scale={[0.32, 0.36, 0.14]}>
              <sphereGeometry args={[1, 14, 10]} />
              <meshStandardMaterial color="#1c1c20" roughness={1} />
            </mesh>
          </group>
        </group>
      )}
      {id === "hiringbae" && <Whiteboard position={spot("whiteboard")} rotation={-Math.PI / 2} />}
      {id === "atigercub" && <Plush position={spot("plush")} />}
      {id === "oregonState" && (
        <>
          <Pennant position={[-w / 2 + 0.1, 2.7, 2.4]} rotation={Math.PI / 2} />
          <Pennant position={[-w / 2 + 0.1, 2.1, 3.6]} rotation={Math.PI / 2} color="#111111" />
          <Painting position={[-w / 2 + 0.06, 2.3, -1.6]} rotation={Math.PI / 2} art="scroll-mountains" size={[1.2, 1.8]} />
        </>
      )}
      {id === "agrosperity" && (
        <FieldMap position={[-w / 2 + 0.06, 2.3, 0.6]} rotation={Math.PI / 2} />
      )}
      <SideWindows room={room} day={day} count={2} />
      <Andon position={[w / 2 - 1, 0, d / 2 - 1]} intensity={day ? 5 : 10} />
      <Andon position={[-w / 2 + 1, 0, d / 2 - 1]} light={!day} intensity={10} />
      <pointLight position={[0, h - 1, 0.5]} intensity={day ? 7 : 16} distance={16} decay={1.6} color="#ffd9ad" />
      <Dust w={w} d={d} h={h} count={200} opacity={day ? 0.65 : 0.35} />
    </group>
  )
}

/** Agrosperity's wall map: farms seen from space, with the greenest fields pulsing. */
function FieldMap({ position, rotation }) {
  const ref = useRef()
  useFrame(({ clock }) => ref.current && (ref.current.material.opacity = 0.18 + Math.sin(clock.elapsedTime * 1.7) * 0.12))
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Painting position={[0, 0, 0]} art="farm-satellite" size={[3.6, 2.4]} frame="frame" fallback="#5f7d3a" />
      <mesh ref={ref} position={[0, 0, 0.03]}>
        <planeGeometry args={[3.6, 2.4]} />
        <meshBasicMaterial color={new THREE.Color(0.2, 1.4, 0.4)} transparent opacity={0.2} blending={THREE.AdditiveBlending} depthWrite={false} />
      </mesh>
      <Text position={[0, -1.42, 0.03]} fontSize={0.12} color="#2a3a1a" anchorX="center">
        NDVI · vegetation health → Kivi credit score
      </Text>
    </group>
  )
}

function LibraryRoom({ room, id, day }) {
  const m = getMaterials()
  const { w, d, h } = room
  const globe = useRef()
  const spin = useRef(0.2)
  const globeMap = useMemo(() => globeTexture(), [])
  const cap = useRef()
  const toss = useRef(-1)
  useEffect(
    () =>
      onSecret((s) => {
        if (s.id === "globe") spin.current = 9
        if (s.id === "cap") toss.current = 0
      }),
    [],
  )
  useFrame((_, dt) => {
    spin.current += (0.2 - spin.current) * Math.min(1, dt * 0.8)
    if (globe.current) globe.current.rotation.y += spin.current * dt
    // graduation: the cap goes up, spins, and lands back on the table
    if (cap.current && toss.current >= 0) {
      toss.current += dt
      const k = Math.min(1, toss.current / 1.3)
      cap.current.position.y = 0.84 + Math.sin(k * Math.PI) * 1.9
      cap.current.rotation.y = 0.5 + k * Math.PI * 4
      cap.current.rotation.x = Math.sin(k * Math.PI) * 0.5
      if (k >= 1) toss.current = -1
    }
  })
  return (
    <group>
      <Shell room={room} day={day} floorArt="wood-floor" floorRepeat={[w / 3, d / 3]} floorColor="#5a3d26" />
      {[-1, 1].map((s) =>
        [-3.2, 0, 3.2].map((z) => <Bookshelf key={`${s}${z}`} position={[s * (w / 2 - 0.3), 0, z]} rotation={-s * (Math.PI / 2)} width={2.6} height={3.4} />),
      )}
      <StoryBoard room={room} id={id} width={5.4} height={3.2} />
      <PulledBook position={[-w / 2 + 0.55, 1.62, 0.3]} rotation={Math.PI / 2} />
      {/* the reading table, an open book, and a graduation cap */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, 0.78, 0]} material={m.woodMid} castShadow receiveShadow>
          <boxGeometry args={[3.4, 0.08, 1.4]} />
        </mesh>
        {[-1.5, 1.5].map((x) => (
          <mesh key={x} position={[x, 0.38, 0]} material={m.woodDark}>
            <boxGeometry args={[0.1, 0.76, 1.2]} />
          </mesh>
        ))}
        <mesh position={[-0.6, 0.84, 0]} rotation={[-Math.PI / 2, 0, 0.1]}>
          <planeGeometry args={[0.7, 0.48]} />
          <meshStandardMaterial color="#f4ecd8" roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
        <group ref={cap} position={[0.7, 0.84, 0.1]} rotation={[0, 0.5, 0]}>
          <mesh position={[0, 0.06, 0]}>
            <cylinderGeometry args={[0.16, 0.18, 0.12, 16]} />
            <meshStandardMaterial color="#121212" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.13, 0]}>
            <boxGeometry args={[0.5, 0.02, 0.5]} />
            <meshStandardMaterial color="#121212" roughness={0.7} />
          </mesh>
          <mesh position={[0.2, 0.06, 0.2]}>
            <cylinderGeometry args={[0.01, 0.01, 0.14, 4]} />
            <meshStandardMaterial color="#d79a2a" metalness={0.6} roughness={0.3} />
          </mesh>
        </group>
        <Candle position={[1.3, 0.82, -0.3]} light />
        <Collider position={[0, 0.5, 0]} size={[3.4, 1, 1.4]} />
      </group>
      <group position={spot("globe")}>
        <mesh position={[0, 0.5, 0]} material={m.woodDark}>
          <cylinderGeometry args={[0.06, 0.2, 1, 10]} />
        </mesh>
        <mesh ref={globe} position={[0, 1.25, 0]} rotation={[0, 0, 0.4]}>
          <sphereGeometry args={[0.4, 32, 20]} />
          <meshStandardMaterial color="#3b6f8f" roughness={0.6} map={globeMap} />
        </mesh>
        <mesh position={[0, 1.25, 0]} rotation={[Math.PI / 2, 0.4, 0]} material={m.bronze}>
          <torusGeometry args={[0.46, 0.015, 6, 40]} />
        </mesh>
        <Collider position={[0, 0.8, 0]} size={[0.9, 1.6, 0.9]} />
      </group>
      <Painting position={[0, 3.2, -d / 2 + 0.07]} art="scroll-crane" size={[1.3, 2]} />
      <Andon position={[-w / 2 + 1.6, 0, -d / 2 + 1]} intensity={day ? 6 : 12} />
      <Andon position={[w / 2 - 1.6, 0, -d / 2 + 1]} light={!day} intensity={12} />
      <pointLight position={[0, h - 1.2, 0]} intensity={day ? 14 : 22} distance={20} decay={1.5} color="#ffd6a0" />
      {/* light from high windows over the shelves */}
      <Window position={[-w / 2 + 0.03, h - 1.1, 0]} rotation={Math.PI / 2} width={2.2} height={0.9} day={day} />
      <Shaft from={[-w / 2 + 0.1, h - 1.1, 0]} width={2.2} height={0.9} day={day} />
      <Dust w={w} d={d} h={h} count={300} opacity={day ? 0.8 : 0.4} />
    </group>
  )
}

/** A painted globe: blue sea, rough green land, and a red dot on Chennai and on Oregon. */
function globeTexture() {
  const c = document.createElement("canvas")
  c.width = 512
  c.height = 256
  const g = c.getContext("2d")
  g.fillStyle = "#2f6788"
  g.fillRect(0, 0, 512, 256)
  g.fillStyle = "#6f9a52"
  const blobs = [
    [120, 80, 50, 35], [95, 150, 30, 50], [270, 75, 70, 30], [285, 145, 30, 45], [355, 95, 50, 40], [420, 175, 28, 18], [140, 40, 40, 14],
  ]
  for (const [x, y, rx, ry] of blobs) {
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = "#e33"
  for (const [x, y] of [[370, 118], [80, 64]]) {
    g.beginPath()
    g.arc(x, y, 5, 0, Math.PI * 2)
    g.fill()
  }
  g.strokeStyle = "rgba(255,240,200,0.9)"
  g.setLineDash([6, 5])
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(370, 118)
  g.quadraticCurveTo(470, 20, 512, 50)
  g.moveTo(0, 50)
  g.quadraticCurveTo(40, 40, 80, 64)
  g.stroke()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function ForgeRoom({ room, id, day }) {
  const m = getMaterials()
  const { w, d, h } = room
  const fire = useRef()
  const glow = useRef()
  const ingot = useRef()
  const sparks = useRef(0)
  const sparkRef = useRef()
  const flare = useRef(0)
  const bellows = useRef()
  useEffect(
    () =>
      onSecret((s) => {
        if (s.id === "anvil") sparks.current = 1.4
        if (s.id === "bellows") flare.current = 2.4
      }),
    [],
  )
  const skills = INFO.skills.skills.concat(["Swift", "C++", "Docker", "Redis", "Qdrant", "AWS"])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    flare.current = Math.max(0, flare.current - dt)
    // the bellows: three quick pumps, and the fire roars while they last
    if (bellows.current) bellows.current.scale.y = flare.current > 0 ? 0.55 + Math.abs(Math.cos(flare.current * 4)) * 0.45 : 1
    const f = (0.8 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.06 + Math.sin(t * 3.1) * 0.06) * (1 + Math.min(1, flare.current) * 1.3)
    if (fire.current) fire.current.intensity = 40 * f
    if (glow.current) glow.current.material.color.setRGB(4 * f, 1.5 * f, 0.35 * f)
    if (ingot.current) ingot.current.material.color.setRGB(3.2 * f, 1.0 * f, 0.2)
    sparks.current = Math.max(0, sparks.current - dt)
    if (sparkRef.current) {
      sparkRef.current.visible = sparks.current > 0
      sparkRef.current.children.forEach((c, i) => {
        const k = 1.4 - sparks.current
        const a = i * 2.39
        c.position.set(Math.cos(a) * k * (1 + (i % 3)), 0.9 + k * 2.2 - k * k * 2.4, Math.sin(a) * k * (1 + (i % 2)))
      })
    }
  })
  return (
    <group>
      <Shell room={room} day={day} floorArt="stone-floor" floorRepeat={[w / 3, d / 3]} floorColor="#55524c" wallArt="brick-soot" wallColor="#c9b8a8" border={false} />
      {/* the furnace against the back wall */}
      <group position={[-4.4, 0, d / 2 - 1.3]}>
        <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[3, 2.8, 2]} />
          <meshStandardMaterial color="#5a3a2c" roughness={1} />
        </mesh>
        <mesh ref={glow} position={[0, 1.1, -1.01]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.6, 1]} />
          <meshBasicMaterial color={new THREE.Color(4, 1.5, 0.3)} />
        </mesh>
        <mesh position={[0, 3.6, 0.3]} castShadow>
          <cylinderGeometry args={[0.5, 0.8, 1.8, 12]} />
          <meshStandardMaterial color="#3b2a22" roughness={1} />
        </mesh>
        <pointLight ref={fire} position={[0, 1.1, -1.6]} distance={14} decay={1.6} color="#ff7a2a" />
        <Collider position={[0, 1.4, 0]} size={[3, 2.8, 2]} />
        {/* the bellows beside it */}
        <group position={[1.95, 0, -0.6]} rotation={[0, -0.5, 0]}>
          <mesh position={[0, 0.2, 0]} material={m.woodDark} castShadow>
            <boxGeometry args={[0.55, 0.06, 0.9]} />
          </mesh>
          <group ref={bellows} position={[0, 0.23, 0]}>
            <mesh position={[0, 0.14, 0]} castShadow>
              <boxGeometry args={[0.5, 0.26, 0.82]} />
              <meshStandardMaterial color="#5b3a22" roughness={0.95} />
            </mesh>
            <mesh position={[0, 0.3, 0]} material={m.woodDark}>
              <boxGeometry args={[0.55, 0.06, 0.9]} />
            </mesh>
          </group>
          <mesh position={[0, 0.25, 0.55]} rotation={[Math.PI / 2, 0, 0]} material={m.bronze}>
            <cylinderGeometry args={[0.03, 0.05, 0.3, 8]} />
          </mesh>
        </group>
      </group>
      <StoryBoard room={room} id={id} width={4.6} height={3.2} />
      {/* the anvil, with a glowing ingot */}
      <group position={spot("anvil")}>
        <mesh position={[0, 0.35, 0]} material={m.woodDark} castShadow>
          <cylinderGeometry args={[0.35, 0.4, 0.7, 12]} />
        </mesh>
        <mesh position={[0, 0.85, 0]} material={m.iron} castShadow>
          <boxGeometry args={[1, 0.3, 0.42]} />
        </mesh>
        <mesh position={[0.62, 0.92, 0]} rotation={[0, 0, Math.PI / 2]} material={m.iron}>
          <coneGeometry args={[0.14, 0.4, 10]} />
        </mesh>
        <mesh ref={ingot} position={[-0.1, 1.04, 0]}>
          <boxGeometry args={[0.42, 0.07, 0.14]} />
          <meshBasicMaterial color={new THREE.Color(3, 1, 0.2)} />
        </mesh>
        <group ref={sparkRef}>
          {Array.from({ length: 18 }, (_, i) => (
            <mesh key={i}>
              <sphereGeometry args={[0.025, 4, 3]} />
              <meshBasicMaterial color={new THREE.Color(5, 2.6, 0.6)} />
            </mesh>
          ))}
        </group>
        <Collider position={[0, 0.6, 0]} size={[1.2, 1.2, 0.8]} />
      </group>
      {/* a rack of tools, each with a skill on its tag */}
      <PlaqueWall position={[w / 2 - 0.08, 3.7, 0]} rotation={-Math.PI / 2} items={skills} cols={4} color="#9a7a52" />
      {[-1.6, -0.5, 0.6, 1.7].map((z, i) => (
        <group key={z} position={[w / 2 - 0.2, 1.4, z]} rotation={[0, 0, (i % 2 ? 0.1 : -0.08)]}>
          <mesh material={m.woodMid}>
            <cylinderGeometry args={[0.035, 0.035, 1.3, 6]} />
          </mesh>
          <mesh position={[0, 0.62, 0]} material={m.iron}>
            <boxGeometry args={[0.28, 0.14, 0.12]} />
          </mesh>
        </group>
      ))}
      {/* a water barrel and a sack of charcoal */}
      <mesh position={[-w / 2 + 1, 0.5, -1]} material={m.woodMid} castShadow>
        <cylinderGeometry args={[0.45, 0.4, 1, 14]} />
      </mesh>
      <mesh position={[-w / 2 + 1.1, 0.35, 1]} scale={[0.5, 0.35, 0.4]} castShadow>
        <sphereGeometry args={[1, 12, 8]} />
        <meshStandardMaterial color="#6b5a40" roughness={1} />
      </mesh>
      <Window position={[w / 2 - 0.03, 2.6, -d / 2 + 2.4]} rotation={-Math.PI / 2} day={day} />
      <Window position={[-w / 2 + 0.03, 2.6, -d / 2 + 2.4]} rotation={Math.PI / 2} day={day} />
      <Shaft from={[-w / 2 + 0.1, 2.6, -d / 2 + 2.4]} day={day} />
      <pointLight position={[0, h - 1, -1]} intensity={day ? 6 : 8} distance={16} decay={1.5} color="#ffd2a0" />
      <group position={[-4.4, 0, d / 2 - 2.6]}>
        <Dust w={4} d={3} h={h} count={90} color="#ff9a3a" opacity={1} size={26} rise={0.6} />
      </group>
      <Dust w={w} d={d} h={h} count={160} opacity={0.5} />
    </group>
  )
}

function ShrineRoom({ room, id, day }) {
  const m = getMaterials()
  const { w, d, h } = room
  const certs = ["Cyber Security & Forensics", "Wireshark", "QRadar", "SolarWinds", "Google Cloud Essentials", "Kubernetes", "Cloud WAF", "Monitoring"]
  return (
    <group>
      <Shell room={room} day={day} floorArt="wood-floor" floorRepeat={[w / 3, d / 3]} floorColor="#5a3d26" />
      {/* a small vermilion torii before the altar */}
      <group position={[0, 0, d / 2 - 0.9]}>
        {[-3.1, 3.1].map((x) => (
          <mesh key={x} position={[x, 2.2, 0]} material={m.vermilion} castShadow>
            <cylinderGeometry args={[0.15, 0.18, 4.4, 12]} />
          </mesh>
        ))}
        <mesh position={[0, 4.5, 0]} material={m.vermilion} castShadow>
          <boxGeometry args={[7.4, 0.24, 0.34]} />
        </mesh>
        <mesh position={[0, 4.76, 0]} material={m.lacquer}>
          <boxGeometry args={[8, 0.2, 0.42]} />
        </mesh>
        <mesh position={[0, 4.05, 0]} material={m.vermilion}>
          <boxGeometry args={[6.6, 0.14, 0.2]} />
        </mesh>
        {[-3.1, 3.1].map((x) => (
          <Collider key={x} position={[x, 1, 0]} size={[0.45, 2, 0.45]} />
        ))}
      </group>
      <StoryBoard room={room} id={id} width={4.8} height={3} />
      {/* the altar: candles and an offering box */}
      <group position={[0, 0, d / 2 - 1.6]}>
        <mesh position={[0, 0.3, 0]} material={m.lacquer} castShadow>
          <boxGeometry args={[3.4, 0.6, 0.9]} />
        </mesh>
        {[-1.3, -0.8, 0.8, 1.3].map((x, i) => (
          <Candle key={x} position={[x, 0.6, 0]} light={i === 0 || i === 3} />
        ))}
        <Collider position={[0, 0.5, 0]} size={[3.4, 1, 0.9]} />
      </group>
      <PlaqueWall position={[w / 2 - 0.08, 3.3, 0]} rotation={-Math.PI / 2} items={certs} cols={4} />
      <BellStand position={[spot("bell")[0], 0, spot("bell")[2] + 0.6]} rotation={Math.PI} />
      {/* the omikuji box */}
      <group position={spot("omikuji")}>
        <mesh position={[0, 0.5, 0]} material={m.woodLight} castShadow>
          <boxGeometry args={[0.6, 1, 0.6]} />
        </mesh>
        <mesh position={[0, 1.02, 0]} material={m.vermilion}>
          <boxGeometry args={[0.62, 0.06, 0.62]} />
        </mesh>
        <Text position={[0, 0.62, 0.31]} fontSize={0.16} color="#7a1f12" anchorX="center" anchorY="middle">
          御神籤
        </Text>
        <Collider position={[0, 0.5, 0]} size={[0.7, 1, 0.7]} />
      </group>
      {/* tied fortunes on a line */}
      <group position={[-w / 2 + 0.6, 1.6, -1]}>
        {Array.from({ length: 14 }, (_, i) => (
          <mesh key={i} position={[0, Math.sin(i * 2.1) * 0.06, i * 0.22 - 1.4]} rotation={[0.2 * Math.sin(i), 0, 0]}>
            <boxGeometry args={[0.02, 0.18, 0.05]} />
            <meshStandardMaterial color="#f6f1e4" roughness={0.9} />
          </mesh>
        ))}
      </group>
      <Painting position={[-w / 2 + 0.06, 3.4, 2.4]} rotation={Math.PI / 2} art="scroll-mountains" size={[1.1, 1.7]} />
      <Window position={[-w / 2 + 0.03, 2.5, -d / 2 + 2.2]} rotation={Math.PI / 2} day={day} />
      <Shaft from={[-w / 2 + 0.1, 2.5, -d / 2 + 2.2]} day={day} />
      <Window position={[w / 2 - 0.03, 2.5, -d / 2 + 2.2]} rotation={-Math.PI / 2} day={day} />
      <pointLight position={[0, h - 1.2, 0]} intensity={day ? 8 : 12} distance={16} decay={1.5} color="#ffcf96" />
      <Dust w={w} d={d} h={h} count={220} opacity={day ? 0.7 : 0.45} />
    </group>
  )
}

/** A tiny model of the village itself, on the workshop's centre table. */
function Miniature({ position }) {
  const m = getMaterials()
  const traveller = useRef()
  useFrame(({ clock }) => {
    if (!traveller.current) return
    const t = clock.elapsedTime * 0.4
    traveller.current.position.set(Math.sin(t) * 0.35, 0.93, Math.cos(t * 0.7) * 0.25)
  })
  return (
    <group position={position}>
      <mesh position={[0, 0.45, 0]} material={m.woodDark} castShadow receiveShadow>
        <boxGeometry args={[2.2, 0.9, 1.6]} />
      </mesh>
      <mesh position={[0, 0.91, 0]} receiveShadow>
        <boxGeometry args={[2, 0.03, 1.4]} />
        <meshStandardMaterial color="#6f8f4a" roughness={1} />
      </mesh>
      <mesh position={[0, 0.925, 0]}>
        <boxGeometry args={[0.12, 0.005, 1.3]} />
        <meshStandardMaterial color="#cbb894" roughness={1} />
      </mesh>
      {/* the hall, the pagoda, a gate and houses */}
      <mesh position={[0, 1.0, 0]} material={m.woodMid} castShadow>
        <boxGeometry args={[0.3, 0.14, 0.24]} />
      </mesh>
      <mesh position={[0, 1.12, 0]} material={m.roofTileDark} castShadow>
        <coneGeometry args={[0.26, 0.12, 4]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-0.7, 0.98 + i * 0.1, -0.4]} material={m.roofTileDark} castShadow>
          <coneGeometry args={[0.12 - i * 0.02, 0.06, 4]} />
        </mesh>
      ))}
      {[
        [0.7, 0],
        [0.7, -0.45],
        [0.7, 0.45],
        [-0.7, 0.45],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.98, z]} material={m.plaster} castShadow>
          <boxGeometry args={[0.18, 0.1, 0.12]} />
        </mesh>
      ))}
      <mesh position={[0, 1.0, -0.62]} material={m.vermilion}>
        <boxGeometry args={[0.18, 0.015, 0.015]} />
      </mesh>
      <mesh ref={traveller} material={m.indigo}>
        <capsuleGeometry args={[0.012, 0.03, 2, 6]} />
      </mesh>
      <Collider position={[0, 0.5, 0]} size={[2.2, 1, 1.6]} />
    </group>
  )
}

function DewbyBand({ position }) {
  const ring = useRef()
  const hot = useRef(0)
  useEffect(() => onSecret((s) => s.id === "dewby" && (hot.current = 4)), [])
  useFrame(({ clock }, dt) => {
    hot.current = Math.max(0, hot.current - dt)
    const k = 0.8 + Math.sin(clock.elapsedTime * 2.2) * 0.3 + Math.min(1, hot.current) * 2.5
    if (ring.current) ring.current.material.color.setRGB(1.4 * k, 1.1 * k, 0.6 * k)
  })
  return (
    <group position={position}>
      <mesh position={[0, 0.5, 0]} castShadow>
        <boxGeometry args={[0.6, 1, 0.6]} />
        <meshStandardMaterial color="#efe9df" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.15, 0]} rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[0.16, 0.05, 10, 32]} />
        <meshStandardMaterial color="#1b1b1d" roughness={0.9} />
      </mesh>
      <mesh ref={ring} position={[0, 1.15, 0]} rotation={[Math.PI / 2.4, 0, 0]}>
        <torusGeometry args={[0.16, 0.012, 6, 40]} />
        <meshBasicMaterial color="#ffd27a" />
      </mesh>
      <Collider position={[0, 0.5, 0]} size={[0.7, 1, 0.7]} />
    </group>
  )
}

/** An old phone that rings now and then: the HVAC voice agent. */
function RingingPhone({ position }) {
  const ref = useRef()
  const handset = useRef()
  const answered = useRef(0)
  useEffect(() => onSecret((s) => s.id === "phone" && (answered.current = 7)), [])
  useFrame(({ clock }, dt) => {
    if (!ref.current) return
    answered.current = Math.max(0, answered.current - dt)
    const t = clock.elapsedTime % 9
    ref.current.rotation.z = t < 1.2 && !answered.current ? Math.sin(t * 60) * 0.06 : 0
    if (handset.current) {
      const up = Math.min(1, answered.current * 2)
      handset.current.position.set(0.1 * up, 0.16 + up * 0.32, 0)
      handset.current.rotation.set(0, 0, Math.PI / 2 - up * 1.1)
    }
  })
  return (
    <group position={position}>
      <group ref={ref}>
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.3, 0.12, 0.24]} />
          <meshStandardMaterial color="#1c1c1c" roughness={0.4} />
        </mesh>
        <mesh ref={handset} position={[0, 0.16, 0]} rotation={[0, 0, Math.PI / 2]}>
          <capsuleGeometry args={[0.035, 0.24, 4, 8]} />
          <meshStandardMaterial color="#1c1c1c" roughness={0.4} />
        </mesh>
      </group>
    </group>
  )
}

function WorkshopRoom({ room, id, day }) {
  const m = getMaterials()
  const { w, d, h } = room
  const projects = ["Dewby", "CLAW Code", "Rexy", "HivePay", "HVAC voice agent", "Konahapuram"]
  return (
    <group>
      <Shell room={room} day={day} floorArt="wood-floor" floorRepeat={[w / 3, d / 3]} floorColor="#6b4a30" />
      <StoryBoard room={room} id={id} width={5.6} height={3.2} />
      <Miniature position={spot("miniature")} />
      <DewbyBand position={spot("dewby")} />
      {/* crates with each project's name stencilled on */}
      {projects.map((p, i) => {
        const x = (i % 2 ? 1 : -1) * (w / 2 - 1.2)
        const z = -2.2 + Math.floor(i / 2) * 2.2
        return (
          <group key={p} position={[x, 0, z]} rotation={[0, (i % 2 ? -1 : 1) * 0.15, 0]}>
            <mesh position={[0, 0.45, 0]} material={m.woodLight} castShadow receiveShadow>
              <boxGeometry args={[1.1, 0.9, 0.9]} />
            </mesh>
            <Text position={[(i % 2 ? -1 : 1) * 0.56, 0.5, 0]} rotation={[0, (i % 2 ? -1 : 1) * (Math.PI / 2), 0]} fontSize={0.1} color="#3a2412" anchorX="center" maxWidth={0.8}>
              {p}
            </Text>
            <Collider position={[0, 0.45, 0]} size={[1.1, 0.9, 0.9]} />
          </group>
        )
      })}
      <group position={[w / 2 - 1.2, 0.9, 2.2]}>
        <RingingPhone position={[0, 0, 0]} />
      </group>
      <Desk position={[3.2, 0, 2.4]} rotation={Math.PI} lines={["$ claw new --3d", "prompt: 'a village'", "building...", "playable ✓"]} accent="#c4430f" />
      <SideWindows room={room} day={day} count={2} />
      <Andon position={[-w / 2 + 1, 0, d / 2 - 1]} intensity={day ? 6 : 12} />
      <Andon position={[w / 2 - 1, 0, d / 2 - 1]} light={!day} intensity={12} />
      <pointLight position={[0, h - 1, 0]} intensity={day ? 12 : 20} distance={20} decay={1.5} color="#ffdcb0" />
      <Dust w={w} d={d} h={h} count={240} opacity={day ? 0.7 : 0.4} />
    </group>
  )
}

const THEMES = { hall: HallRoom, studio: StudioRoom, library: LibraryRoom, forge: ForgeRoom, shrine: ShrineRoom, workshop: WorkshopRoom }

const Room = memo(function Room({ id, isDayMode }) {
  const room = ROOMS[id]
  const Theme = THEMES[room.theme]
  return (
    <group position={[room.x, 0, room.z]}>
      <Theme room={room} id={id} day={isDayMode} />
    </group>
  )
})

/** Indoors, the sky's fill light mostly can't reach you: dim it, and restore it on the way out. */
function Mood({ isDayMode }) {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const saved = []
    scene.traverse((o) => {
      if (o.isHemisphereLight || o.isAmbientLight) {
        saved.push([o, o.intensity])
        o.intensity *= isDayMode ? 0.28 : 0.35
      }
    })
    const env = scene.environmentIntensity
    scene.environmentIntensity = (env ?? 1) * 0.3
    return () => {
      saved.forEach(([o, i]) => (o.intensity = i))
      scene.environmentIntensity = env
    }
  }, [scene, isDayMode])
  return null
}

/**
 * A ninja art's scroll on a lacquered stand, floating a little above it and glowing gold until you
 * read it (E). Afterwards it rests, rolled up.
 */
function ArtScroll({ id, x, z }) {
  const m = getMaterials()
  const { learned } = useSyncExternalStore(subscribeArts, getArts, getServerArts)
  const known = learned.includes(id)
  const ref = useRef()
  const glow = useRef()
  const paper = useMemo(() => new THREE.MeshStandardMaterial({ color: "#f3e6c4", emissive: "#ffcf6a", emissiveIntensity: 0.6, roughness: 0.8, side: THREE.DoubleSide }), [])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (ref.current) {
      ref.current.position.y = known ? 1.08 : 1.3 + Math.sin(t * 1.6) * 0.06
      ref.current.rotation.y = known ? 0 : Math.sin(t * 0.7) * 0.3
    }
    paper.emissiveIntensity = known ? 0.05 : 0.5 + Math.sin(t * 3) * 0.2
    if (glow.current) glow.current.intensity = known ? 0 : 2.4 + Math.sin(t * 3) * 0.6
  })
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.5, 0]} material={m.lacquer} castShadow>
        <cylinderGeometry args={[0.18, 0.26, 1.0, 8]} />
      </mesh>
      <mesh position={[0, 1.02, 0]} material={m.gold}>
        <cylinderGeometry args={[0.3, 0.3, 0.04, 16]} />
      </mesh>
      <group ref={ref}>
        {known ? (
          <mesh rotation={[0, 0, Math.PI / 2]} material={paper} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 0.5, 12]} />
          </mesh>
        ) : (
          <>
            {/* unrolled: a sheet between two rods, with the art's name */}
            <mesh material={paper} rotation={[-0.35, 0, 0]}>
              <planeGeometry args={[0.55, 0.42]} />
            </mesh>
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 0.3, 0, 0]} material={m.woodDark}>
                <cylinderGeometry args={[0.03, 0.03, 0.48, 8]} />
              </mesh>
            ))}
            <Text position={[0, 0.02, 0.04]} rotation={[-0.35, 0, 0]} fontSize={0.065} color="#5a1a0c" anchorX="center" anchorY="middle" maxWidth={0.5} textAlign="center">
              {ARTS[id].name}
            </Text>
          </>
        )}
      </group>
      <pointLight ref={glow} position={[0, 1.5, 0.3]} distance={4} color="#ffcf6a" />
      <Collider position={[0, 0.5, 0]} size={[0.5, 1, 0.5]} />
    </group>
  )
}

/** Draws the room you're in, if you're in one. */
export function Interiors({ isDayMode }) {
  const { inside } = useSyncExternalStore(subscribeRoom, getRoomSnapshot, getRoomSnapshot)
  useFrame((_, dt) => (shaftUniforms.uTime.value += dt))
  if (!inside) return null
  return (
    <>
      <Mood key={`${inside}-${isDayMode}`} isDayMode={isDayMode} />
      <Room key={inside} id={inside} isDayMode={isDayMode} />
      {SCROLLS.filter((sc) => sc.room === inside).map((sc) => (
        <ArtScroll key={sc.id} id={sc.id} x={sc.x} z={sc.z} />
      ))}
    </>
  )
}
