"use client"

import { useMemo, useRef } from "react"
import { useFrame } from "@react-three/fiber"
import { Text } from "@react-three/drei"
import * as THREE from "three"
import { bannerMaterial, clothMaterial, getMaterials, lanternMaterial } from "./materials"
import { curvedBeamGeometry, eaveTilesGeometry, roofGeometry, sagCurve } from "./geometry"
import { TEX_TIER } from "./textures"
import { Chochin, Collider, Instanced, LanternString, NoticeBoard, StoneLanterns } from "./props"
import { FORGE_URL, HALL_URL, MACHIYA_URL, PAGODA_URL, SHRINE_URL, StallModel, StaticModel, TORII_URL } from "./assets"
import { ModelBoundary } from "./rig"
import { Near } from "./near"

// Every building is drawn facing -z in its own space; `rotation` turns it to face its path.

function Roof({ y = 0, material, castShadow = true, ...opts }) {
  const m = getMaterials()
  const geometry = useMemo(() => roofGeometry(opts), [JSON.stringify(opts)]) // eslint-disable-line react-hooks/exhaustive-deps
  // round end tiles along the eaves of kawara roofs; too small to matter on phones
  const tiled = TEX_TIER > 0 && (material === m.roofTile || material === m.roofTileDark)
  const ends = useMemo(() => (tiled ? eaveTilesGeometry(opts) : null), [tiled, JSON.stringify(opts)]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={geometry} material={material} castShadow={castShadow} receiveShadow />
      {ends && <mesh geometry={ends} material={material} />}
    </group>
  )
}

function Box({ size, position, material, rotation, cast = true, receive = true }) {
  return (
    <mesh position={position} rotation={rotation} material={material} castShadow={cast} receiveShadow={receive}>
      <boxGeometry args={size} />
    </mesh>
  )
}

function Building({ position, rotation = 0, locationId, onSelect, children }) {
  return (
    <group
      position={position}
      rotation={[0, rotation, 0]}
      onClick={
        onSelect
          ? (e) => {
              e.stopPropagation()
              onSelect(locationId)
            }
          : undefined
      }
    >
      {children}
    </group>
  )
}

// ---------- torii gate ----------

// The gate built in code: shown if the Blender model can't load.
function ToriiShell({ plaque }) {
  const m = getMaterials()
  const kasagi = curvedBeamGeometry({ length: 15.5, height: 0.55, depth: 1.15, curve: 0.75 })
  const shimaki = curvedBeamGeometry({ length: 14.4, height: 0.55, depth: 0.95, curve: 0.62 })
  return (
    <group>
      {[-4.6, 4.6].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 5, 0]} material={m.vermilion} castShadow receiveShadow>
            <cylinderGeometry args={[0.42, 0.5, 10, 20]} />
          </mesh>
          <mesh position={[0, 0.5, 0]} material={m.lacquer} castShadow>
            <cylinderGeometry args={[0.58, 0.62, 1, 20]} />
          </mesh>
          <mesh position={[0, 0.05, 0]} material={m.stone} receiveShadow>
            <cylinderGeometry args={[0.85, 0.95, 0.3, 12]} />
          </mesh>
        </group>
      ))}
      {/* nuki: the lower tie beam, passing through the pillars */}
      <Box size={[12.6, 0.62, 0.5]} position={[0, 7.4, 0]} material={m.vermilion} />
      {/* shimaki and kasagi: the curved top beams */}
      <mesh geometry={shimaki} position={[0, 9.45, 0]} material={m.vermilion} castShadow />
      <mesh geometry={kasagi} position={[0, 10.0, 0]} material={m.lacquer} castShadow />
      {/* gakuzuka: the centre strut, with the name plaque */}
      <Box size={[0.5, 1.6, 0.42]} position={[0, 8.45, 0]} material={m.vermilion} />
      {plaque && (
        <group position={[0, 8.45, -0.32]}>
          <Box size={[1.5, 2.1, 0.14]} position={[0, 0, 0]} material={m.lacquer} />
          <Box size={[1.25, 1.85, 0.05]} position={[0, 0, -0.08]} material={m.gold} cast={false} />
          <Box size={[1.1, 1.7, 0.05]} position={[0, 0, -0.1]} material={m.lacquer} cast={false} />
        </group>
      )}
    </group>
  )
}

export function ToriiGate({ position, rotation = 0, scale = 1, plaque = true }) {
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={scale}>
      <ModelBoundary fallback={<ToriiShell plaque={plaque} />}>
        <StaticModel url={TORII_URL} />
      </ModelBoundary>
      {plaque && (
        <Text
          position={[0, 8.45, -0.45]}
          rotation={[0, Math.PI, 0]}
          fontSize={0.42}
          color="#e4c06a"
          anchorX="center"
          anchorY="middle"
          maxWidth={0.6}
          textAlign="center"
          lineHeight={1.05}
        >
          {"A\nS\nH"}
        </Text>
      )}
      <Collider position={[-4.6, 2, 0]} size={[1.3, 4, 1.3]} />
      <Collider position={[4.6, 2, 0]} size={[1.3, 4, 1.3]} />
    </group>
  )
}

// ---------- the Summary Hall: a temple hall with a two-tier roof ----------

// The hall built in code: shown if the Blender model can't load.
function TempleHallShell() {
  const m = getMaterials()
  const pillars = useMemo(() => {
    const items = []
    const xs = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]
    for (const x of xs) {
      items.push({ position: [x, 3.2, -5.25] }, { position: [x, 3.2, 5.25] })
    }
    for (const z of [-1.75, 1.75]) {
      items.push({ position: [-7.5, 3.2, z] }, { position: [7.5, 3.2, z] })
    }
    return items
  }, [])
  const pillarGeo = useMemo(() => new THREE.CylinderGeometry(0.28, 0.32, 3.6, 14), [])
  const shoji = [-4.8, -2.4, 2.4, 4.8]

  return (
    <>
      {/* stone podium and steps */}
      <Box size={[20, 1.2, 15]} position={[0, 0.6, 0]} material={m.stoneBase} />
      {[0, 1, 2].map((k) => {
        const top = 0.9 - k * 0.3
        return <Box key={k} size={[6, top, 0.5]} position={[0, top / 2, -7.75 - k * 0.5]} material={m.stoneBase} />
      })}
      {/* veranda floor */}
      <Box size={[16.6, 0.2, 11.6]} position={[0, 1.3, 0]} material={m.woodMid} />
      <Instanced geometry={pillarGeo} material={m.vermilion} items={pillars} />
      {/* core walls: plaster above, shoji below */}
      <Box size={[12, 5.5, 7.5]} position={[0, 1.4 + 2.75, 0]} material={m.plaster} />
      {shoji.map((x) => (
        <mesh key={x} position={[x, 3.0, -3.77]} material={m.shoji}>
          <planeGeometry args={[2.3, 3.0]} />
        </mesh>
      ))}
      {/* the open doorway, deep and dark */}
      <Box size={[2.4, 3.2, 0.1]} position={[0, 3.0, -3.74]} material={m.lacquer} cast={false} />
      {/* beams */}
      {[1.55, 4.65].map((y) => (
        <Box key={y} size={[12.3, 0.32, 7.8]} position={[0, y, 0]} material={m.vermilionDark} cast={false} />
      ))}
      <Box size={[15.4, 0.36, 10.9]} position={[0, 5.05, 0]} material={m.woodDark} />
      {/* lower roof skirt (mokoshi) and main roof */}
      <Roof y={5.15} material={m.roofTile} width={19} depth={14.5} height={1.5} ridge={0.66} ridgeDepth={0.54} sag={1.25} lift={0.75} fascia={0.28} />
      <Box size={[12.6, 0.4, 8.1]} position={[0, 6.85, 0]} material={m.woodDark} />
      <Roof y={7.0} material={m.roofTile} width={17.5} depth={12.8} height={5.4} ridge={0.5} ridgeDepth={0.04} sag={1.9} lift={0.95} fascia={0.3} />
      {/* ridge with shibi ornaments */}
      <Box size={[8.9, 0.5, 0.62]} position={[0, 12.55, 0]} material={m.ridge} />
      {[-4.45, 4.45].map((x) => (
        <mesh key={x} position={[x, 13.05, 0]} rotation={[0, 0, x > 0 ? -0.25 : 0.25]} material={m.gold} castShadow>
          <boxGeometry args={[0.38, 1.1, 0.7]} />
        </mesh>
      ))}
      {/* offering box, incense burner */}
      <group position={[0, 1.2, -6.3]}>
        <Box size={[2.4, 0.9, 1]} position={[0, 0.45, 0]} material={m.woodDark} />
        <Box size={[2.5, 0.1, 1.1]} position={[0, 0.95, 0]} material={m.woodMid} />
      </group>
      <group position={[0, 0, -14]}>
        <Box size={[1.6, 0.5, 1.6]} position={[0, 0.25, 0]} material={m.stone} />
        <mesh position={[0, 1.0, 0]} material={m.bronze} castShadow>
          <cylinderGeometry args={[0.85, 0.6, 1.0, 16]} />
        </mesh>
        {[-0.6, 0.6].map((x) => (
          <Box key={x} size={[0.12, 1.4, 0.12]} position={[x, 2.1, 0]} material={m.bronze} />
        ))}
        <mesh position={[0, 3.0, 0]} material={m.bronze} castShadow>
          <coneGeometry args={[1.1, 0.7, 6]} />
        </mesh>
      </group>
    </>
  )
}

export function TempleHall({ position, rotation = 0, onSelect }) {
  return (
    <Building position={position} rotation={rotation} locationId="konohaVillage" onSelect={onSelect}>
      {/* the hall, offering box and incense burner: the Blender model, or the code-built version */}
      <ModelBoundary fallback={<TempleHallShell />}>
        <StaticModel url={HALL_URL} />
      </ModelBoundary>
      {/* big entrance lantern */}
      <Chochin position={[0, 3.9, -5.0]} scale={2.1} hang={0.6} />
      <Collider position={[0, 2, 0]} size={[20.4, 4, 15.4]} />
      <Collider position={[0, 2, -14]} size={[1.8, 4, 1.8]} />
    </Building>
  )
}

// ---------- the Education Pagoda: five storeys ----------

// The pagoda built in code: shown if the Blender model can't load.
function PagodaShell() {
  const m = getMaterials()
  const tiers = useMemo(() => {
    const list = []
    let y = 1.0
    for (let i = 0; i < 5; i++) {
      const body = 6.2 - i * 0.78
      const h = i === 0 ? 3.0 : 2.3
      const next = 6.2 - (i + 1) * 0.78
      const span = body + 4.4 - i * 0.3
      const roofH = i === 4 ? 2.4 : 1.35
      list.push({ y, body, h, span, roofH, ridge: i === 4 ? 0.03 : Math.max(0.05, (next - 0.2) / span), top: i === 4 })
      y += h + roofH - 0.45
    }
    return { list, topY: y }
  }, [])

  return (
    <>
      <Box size={[10, 1, 10]} position={[0, 0.5, 0]} material={m.stoneBase} />
      {[0, 1].map((k) => {
        const top = 0.66 - k * 0.33
        return <Box key={k} size={[3.6, top, 0.5]} position={[0, top / 2, -5.25 - k * 0.5]} material={m.stoneBase} />
      })}
      {tiers.list.map((t, i) => (
        <group key={i}>
          <Box size={[t.body, t.h, t.body]} position={[0, t.y + t.h / 2, 0]} material={m.plaster} />
          {/* corner posts and a band of vermilion under each roof */}
          {[
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([sx, sz], k) => (
            <Box
              key={k}
              size={[0.32, t.h, 0.32]}
              position={[(sx * t.body) / 2, t.y + t.h / 2, (sz * t.body) / 2]}
              material={m.vermilion}
              cast={false}
            />
          ))}
          <Box size={[t.body + 0.2, 0.32, t.body + 0.2]} position={[0, t.y + t.h - 0.16, 0]} material={m.vermilion} cast={false} />
          <mesh position={[0, t.y + t.h * 0.45, -t.body / 2 - 0.02]} material={m.shoji}>
            <planeGeometry args={[t.body * 0.38, t.h * 0.6]} />
          </mesh>
          <Roof
            y={t.y + t.h}
            material={m.roofTileDark}
            width={t.span}
            depth={t.span}
            height={t.roofH}
            ridge={t.ridge}
            ridgeDepth={t.ridge}
            sag={t.top ? 1.6 : 1.35}
            lift={0.85}
            fascia={0.22}
          />
        </group>
      ))}
      {/* sorin: the bronze spire with nine rings */}
      <group position={[0, tiers.topY - 0.2, 0]}>
        <mesh position={[0, 2.8, 0]} material={m.gold} castShadow>
          <cylinderGeometry args={[0.08, 0.12, 5.6, 8]} />
        </mesh>
        {Array.from({ length: 9 }).map((_, k) => (
          <mesh key={k} position={[0, 1.2 + k * 0.42, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.gold}>
            <torusGeometry args={[0.32 - k * 0.012, 0.06, 6, 16]} />
          </mesh>
        ))}
        <mesh position={[0, 5.8, 0]} material={m.gold}>
          <sphereGeometry args={[0.24, 12, 10]} />
        </mesh>
      </group>
    </>
  )
}

export function Pagoda({ position, rotation = 0, onSelect }) {
  return (
    <Building position={position} rotation={rotation} locationId="education" onSelect={onSelect}>
      <ModelBoundary fallback={<PagodaShell />}>
        <StaticModel url={PAGODA_URL} />
      </ModelBoundary>
      <Collider position={[0, 2, 0]} size={[10.4, 4, 10.4]} />
    </Building>
  )
}

// ---------- merchant houses (machiya) for each company ----------

// The walls and roofs, built in code: shown if the Blender model can't load.
function MachiyaShell({ W, D, front }) {
  const m = getMaterials()
  const bars = useMemo(() => {
    const items = []
    for (const x of [-3.5, 3.5]) {
      for (let k = 0; k < 6; k++) items.push({ position: [x - 0.75 + k * 0.3, 5.0, front + 0.27] })
    }
    return items
  }, [front])
  const barGeo = useMemo(() => new THREE.BoxGeometry(0.09, 0.75, 0.09), [])
  return (
    <>
      <Box size={[W + 0.4, 0.35, D + 0.4]} position={[0, 0.175, 0]} material={m.stoneDark} />
      {/* ground floor: dark timber, lattice street front */}
      <Box size={[W, 3.4, D]} position={[0, 0.35 + 1.7, 0]} material={m.woodDark} />
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (W / 4 + 0.75), 1.95, front - 0.03]} material={m.lattice}>
          <planeGeometry args={[W / 2 - 1.7, 2.9]} />
        </mesh>
      ))}
      <Box size={[2.8, 2.9, 0.1]} position={[0, 1.8, front - 0.02]} material={m.lacquer} cast={false} />
      {/* pent roof over the street front */}
      <mesh position={[0, 3.62, front - 0.62]} rotation={[-0.3, 0, 0]} material={m.roofTile} castShadow receiveShadow>
        <boxGeometry args={[W + 0.9, 0.12, 1.7]} />
      </mesh>
      {/* upper floor: plaster with mushiko slot windows */}
      <Box size={[W - 0.2, 2.5, D - 0.6]} position={[0, 3.75 + 1.25, 0]} material={m.plasterWarm} />
      {[-3.5, 3.5].map((x) => (
        <Box key={x} size={[1.9, 0.85, 0.06]} position={[x, 5.0, front + 0.3]} material={m.windowSlot} cast={false} />
      ))}
      <Instanced geometry={barGeo} material={m.plasterWarm} items={bars} castShadow={false} />
      {/* blank signboard (the name is written on it by Machiya) */}
      <group position={[0, 5.0, front + 0.24]}>
        <Box size={[3.9, 1.1, 0.12]} position={[0, 0, 0]} material={m.woodDark} cast={false} />
        <Box size={[3.6, 0.85, 0.06]} position={[0, 0, -0.07]} material={m.woodLight} cast={false} />
      </group>
      <Box size={[W + 0.1, 0.3, D - 0.4]} position={[0, 6.2, 0]} material={m.woodDark} />
      <Roof y={6.3} material={m.roofTile} width={W + 2.2} depth={D + 1.6} height={2.5} ridge={0.8} ridgeDepth={0.03} sag={1.45} lift={0.32} fascia={0.24} />
      <Box size={[(W + 2.2) * 0.8, 0.34, 0.5]} position={[0, 8.9, 0]} material={m.ridge} />
    </>
  )
}

export function Machiya({ position, rotation = 0, locationId, onSelect, name, role, color, textColor = "#ffffff" }) {
  const m = getMaterials()
  const W = 11
  const D = 8.5
  const noren = bannerMaterial(color)
  const lantern = lanternMaterial(color)
  const front = -D / 2
  const shell = <MachiyaShell W={W} D={D} front={front} />

  return (
    <Building position={position} rotation={rotation} locationId={locationId} onSelect={onSelect}>
      {/* walls and roofs: the Blender model, or the code-built shell if it can't load */}
      <ModelBoundary fallback={shell}>
        <StaticModel url={MACHIYA_URL} />
      </ModelBoundary>
      {/* noren: the split entrance curtain in the company's colour */}
      {[-0.92, 0, 0.92].map((x) => (
        <mesh key={x} position={[x, 2.72, front - 0.22]} material={noren}>
          <planeGeometry args={[0.86, 1.15, 2, 8]} />
        </mesh>
      ))}
      <Box size={[3.0, 0.08, 0.08]} position={[0, 3.32, front - 0.22]} material={m.woodLight} cast={false} />
      <Text position={[0, 2.62, front - 0.24]} rotation={[0, Math.PI, 0]} fontSize={0.36} color={textColor} anchorX="center" anchorY="middle" maxWidth={2.6} textAlign="center">
        {name}
      </Text>
      <Chochin position={[-1.95, 2.75, front - 0.45]} material={lantern} scale={0.85} />
      <Chochin position={[1.95, 2.75, front - 0.45]} material={lantern} scale={0.85} />
      {/* the shop's name on the signboard (the model's board, or the shell's) */}
      <Text position={[0, 5.0, front + 0.13]} rotation={[0, Math.PI, 0]} fontSize={0.42} color="#2a1a0e" anchorX="center" anchorY="middle" maxWidth={3.4} textAlign="center">
        {name}
      </Text>
      {/* bench with a red cloth, for passers-by */}
      <group position={[3.7, 0, front - 1.5]}>
        <Box size={[2.2, 0.1, 0.75]} position={[0, 0.5, 0]} material={m.woodLight} />
        <Box size={[2.25, 0.03, 0.8]} position={[0, 0.57, 0]} material={m.vermilion} cast={false} />
        {[-0.95, 0.95].map((x) => (
          <Box key={x} size={[0.1, 0.5, 0.65]} position={[x, 0.25, 0]} material={m.woodDark} cast={false} />
        ))}
      </group>
      <Collider position={[0, 2, 0]} size={[W + 0.4, 4, D + 0.4]} />
    </Building>
  )
}

// ---------- Skill Forge: a smithy with a glowing hearth and smoke ----------

function Smoke({ position }) {
  const puffs = useRef([])
  const mats = useMemo(
    () => Array.from({ length: 6 }, () => new THREE.MeshStandardMaterial({ color: "#d9d6d0", transparent: true, opacity: 0.35, depthWrite: false })),
    [],
  )
  useFrame((state) => {
    const t = state.clock.elapsedTime
    puffs.current.forEach((p, i) => {
      if (!p) return
      const life = (t * 0.22 + i / 6) % 1
      p.position.set(Math.sin(life * 4 + i) * 0.4 + life * 1.5, life * 7, Math.cos(life * 3 + i) * 0.3)
      const s = 0.5 + life * 2.2
      p.scale.set(s, s, s)
      mats[i].opacity = 0.32 * (1 - life)
    })
  })
  return (
    <group position={position}>
      {mats.map((mat, i) => (
        <mesh key={i} ref={(el) => (puffs.current[i] = el)} material={mat}>
          <icosahedronGeometry args={[1, 1]} />
        </mesh>
      ))}
    </group>
  )
}

// The smithy built in code: shown if the Blender model can't load.
function ForgeShell() {
  const m = getMaterials()
  const logs = useMemo(() => {
    const items = []
    for (let row = 0; row < 3; row++) {
      for (let k = 0; k < 5 - row; k++) {
        items.push({ position: [k * 0.36 + row * 0.18 - 0.75, 0.18 + row * 0.32, 0], rotation: [Math.PI / 2, 0, 0], scale: [1, 1.4, 1] })
      }
    }
    return items
  }, [])
  const logGeo = useMemo(() => new THREE.CylinderGeometry(0.17, 0.17, 1, 8), [])
  return (
    <>
      <Box size={[9, 0.25, 7.6]} position={[0, 0.125, 0]} material={m.stoneDark} />
      {/* back and side walls, open front */}
      <Box size={[8.4, 3.4, 0.3]} position={[0, 1.95, 3.5]} material={m.woodCharred} />
      {[-4.05, 4.05].map((x) => (
        <Box key={x} size={[0.3, 3.4, 7.2]} position={[x, 1.95, 0]} material={m.woodCharred} />
      ))}
      {[-4.05, 4.05].map((x) => (
        <Box key={x} size={[0.36, 3.6, 0.36]} position={[x, 1.95, -3.5]} material={m.woodDark} />
      ))}
      <Box size={[8.6, 0.4, 0.4]} position={[0, 3.75, -3.5]} material={m.woodDark} />
      <Roof y={3.8} material={m.thatch} width={10.6} depth={9.6} height={3.4} ridge={0.55} ridgeDepth={0.04} sag={1.2} lift={0.12} fascia={0.45} />
      {/* hearth and chimney */}
      <Box size={[2.6, 1.1, 1.8]} position={[-2.2, 0.8, 2.2]} material={m.stone} />
      <Box size={[1.1, 7.5, 1.1]} position={[-2.2, 4.4, 2.7]} material={m.stone} />
      {/* anvil on a stump, quench trough, firewood */}
      <group position={[1.4, 0, -1.6]}>
        <mesh position={[0, 0.4, 0]} material={m.woodMid} castShadow>
          <cylinderGeometry args={[0.45, 0.5, 0.8, 12]} />
        </mesh>
        <Box size={[0.9, 0.35, 0.4]} position={[0, 0.98, 0]} material={m.iron} />
        <mesh position={[0.6, 1.02, 0]} rotation={[0, 0, -Math.PI / 2]} material={m.iron} castShadow>
          <coneGeometry args={[0.16, 0.45, 8]} />
        </mesh>
      </group>
      <Box size={[1.8, 0.7, 0.9]} position={[2.4, 0.35, 2.2]} material={m.woodDark} />
      <group position={[-5.4, 0, -1]} rotation={[0, Math.PI / 2, 0]}>
        <Instanced geometry={logGeo} material={m.bark} items={logs} />
      </group>
      <Box size={[3.4, 0.8, 0.1]} position={[0, 3.3, -3.75]} material={m.woodLight} cast={false} />
    </>
  )
}

export function Forge({ position, rotation = 0, onSelect, isDayMode }) {
  const m = getMaterials()
  const fireLight = useRef()
  useFrame((state) => {
    if (fireLight.current) {
      const t = state.clock.elapsedTime
      fireLight.current.intensity = (isDayMode ? 6 : 26) * (0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.07)
    }
  })

  return (
    <Building position={position} rotation={rotation} locationId="skills" onSelect={onSelect}>
      {/* the smithy: the Blender model, or the code-built version */}
      <ModelBoundary fallback={<ForgeShell />}>
        <StaticModel url={FORGE_URL} />
      </ModelBoundary>
      {/* glowing coals, firelight and smoke, and the water in the trough */}
      <Box size={[1.8, 0.2, 1.2]} position={[-2.2, 1.42, 2.2]} material={m.forgeFire} cast={false} />
      <pointLight ref={fireLight} position={[-2.2, 2.2, 1.6]} color="#ff7a2a" distance={14} decay={2} />
      <Smoke position={[-2.2, 8.4, 2.7]} />
      <mesh position={[2.4, 0.68, 2.2]} rotation={[-Math.PI / 2, 0, 0]} material={m.water}>
        <planeGeometry args={[1.6, 0.7]} />
      </mesh>
      <Text position={[0, 3.3, -3.82]} rotation={[0, Math.PI, 0]} fontSize={0.36} color="#2a1a0e" anchorX="center" anchorY="middle">
        Skill Forge
      </Text>
      <Collider position={[0, 2, 0.4]} size={[8.8, 4, 7]} />
      <Collider position={[-5.4, 1, -1]} size={[1.6, 2, 2]} />
    </Building>
  )
}

// ---------- Projects Market: food-stall yatai under strings of lanterns ----------

// A stall built in code: shown if the Blender model can't load.
function YataiShell({ color, goods }) {
  const m = getMaterials()
  const awning = clothMaterial(color)
  const flap = bannerMaterial(color)
  return (
    <group>
      <Box size={[3.2, 1.0, 1.3]} position={[0, 0.5, 0]} material={m.woodLight} />
      <Box size={[3.3, 0.08, 1.4]} position={[0, 1.04, 0]} material={m.woodMid} cast={false} />
      {[
        [-1.5, -0.6],
        [1.5, -0.6],
        [-1.5, 0.6],
        [1.5, 0.6],
      ].map(([x, z]) => (
        <Box key={`${x}${z}`} size={[0.1, 2.6, 0.1]} position={[x, 1.3, z]} material={m.woodDark} cast={false} />
      ))}
      <mesh position={[0, 2.75, -0.15]} rotation={[-0.22, 0, 0]} material={awning} castShadow>
        <boxGeometry args={[3.6, 0.06, 1.9]} />
      </mesh>
      {[-1.15, 0, 1.15].map((x) => (
        <mesh key={x} position={[x, 2.25, -1.05]} material={flap}>
          <planeGeometry args={[1.05, 0.7, 2, 5]} />
        </mesh>
      ))}
      {goods.map(([x, c], i) => (
        <mesh key={i} position={[x, 1.25, 0]} castShadow>
          <sphereGeometry args={[0.2, 10, 8]} />
          <meshStandardMaterial color={c} roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}

function Yatai({ position, rotation, color, goods, kind }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <ModelBoundary fallback={<YataiShell color={color} goods={goods} />}>
        <StallModel color={color} goods={kind} />
      </ModelBoundary>
      <Chochin position={[1.25, 1.9, -0.95]} scale={0.6} hang={0.15} />
      <Collider position={[0, 1, 0]} size={[3.4, 2, 1.5]} />
    </group>
  )
}

export function MarketSquare({ position, onSelect }) {
  const m = getMaterials()
  const poles = [
    [-11, -10],
    [11, -10],
    [11, 10],
    [-11, 10],
  ]
  const lanternMats = [m.lanternRed, m.lanternPaper, lanternMaterial("#e8a33a")]
  return (
    <Building position={position} rotation={0} locationId="projects" onSelect={onSelect}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={m.plaza} receiveShadow>
        <circleGeometry args={[12.5, 48]} />
      </mesh>
      {/* the stalls and lanterns: hidden from afar, where the hall stands in front of them anyway */}
      <Near at={[position[0], position[2]]} within={90}>
      <Yatai position={[-7.5, 0, -6.5]} rotation={Math.PI * 0.25 + Math.PI} color="#2f5a8a" kind="produce" goods={[[-0.8, "#e85d3a"], [0, "#f2c14e"], [0.8, "#e85d3a"]]} />
      <Yatai position={[7.5, 0, -6.5]} rotation={-Math.PI * 0.25 + Math.PI} color="#8a2f3a" kind="pottery" goods={[[-0.8, "#7fb069"], [0.1, "#f7f3e3"], [0.9, "#7fb069"]]} />
      <Yatai position={[-7.5, 0, 6.5]} rotation={-Math.PI * 0.25} color="#3d6b4a" kind="fish" goods={[[-0.9, "#f4a259"], [0, "#f4a259"], [0.9, "#bc4b51"]]} />
      <Yatai position={[7.5, 0, 6.5]} rotation={Math.PI * 0.25} color="#6b4a8a" kind="crafts" goods={[[-0.8, "#f7f3e3"], [0, "#e5989b"], [0.8, "#f7f3e3"]]} />
      {poles.map(([x, z]) => (
        <group key={`${x}${z}`} position={[x, 0, z]}>
          <mesh position={[0, 3, 0]} material={m.woodDark} castShadow>
            <cylinderGeometry args={[0.12, 0.15, 6, 8]} />
          </mesh>
          <Collider position={[0, 1, 0]} size={[0.5, 2, 0.5]} />
        </group>
      ))}
      {poles.map(([x, z], i) => {
        const [nx, nz] = poles[(i + 1) % poles.length]
        return <LanternString key={i} from={[x, 5.8, z]} to={[nx, 5.8, nz]} sag={1.1} count={6} materials={lanternMats} />
      })}
      </Near>
      <NoticeBoard
        position={[0, 0, 5]}
        rotation={Math.PI}
        title="Projects Market"
        lines={["Dewby (contributor)", "CLAW Code · Rexy · HivePay", "HVAC Calling Solutions · SCARR"]}
      />
      <Collider position={[0, 1, 5]} size={[3.6, 2, 0.6]} />
    </Building>
  )
}

// ---------- Certification Shrine: a small Shinto shrine with its own torii ----------

// The shrine built in code: shown if the Blender model can't load.
function ShrineShell() {
  const m = getMaterials()
  const rope = useMemo(() => {
    const curve = sagCurve(new THREE.Vector3(-2.7, 4.35, -2.75), new THREE.Vector3(2.7, 4.35, -2.75), 0.45)
    return { geo: new THREE.TubeGeometry(curve, 24, 0.15, 8, false), curve }
  }, [])
  const shide = useMemo(() => [0.2, 0.4, 0.6, 0.8].map((t) => rope.curve.getPoint(t)), [rope])
  const posts = useMemo(() => {
    const items = []
    for (const x of [-3.6, 0, 3.6]) for (const z of [-3.2, 0, 3.2]) items.push({ position: [x, 0.85, z] })
    return items
  }, [])
  const postGeo = useMemo(() => new THREE.CylinderGeometry(0.16, 0.18, 1.1, 8), [])
  const ridgeHalf = (9.2 * 0.82) / 2

  return (
    <>
      <Box size={[9.4, 0.6, 8.4]} position={[0, 0.3, 0]} material={m.stoneBase} />
      <Instanced geometry={postGeo} material={m.woodDark} items={posts} />
      <Box size={[8.2, 0.25, 7.4]} position={[0, 1.5, 0]} material={m.woodLight} />
      {[0, 1, 2].map((k) => (
        <Box key={k} size={[2.2, 0.12, 0.4]} position={[0, 1.25 - k * 0.38, -3.9 - k * 0.38]} material={m.woodLight} />
      ))}
      {/* honden: cypress walls and a lattice door */}
      <Box size={[6, 3.0, 5]} position={[0, 1.62 + 1.5, 0.4]} material={m.woodLight} />
      <mesh position={[0, 2.9, -2.12]} material={m.lattice}>
        <planeGeometry args={[3.2, 2.4]} />
      </mesh>
      <Box size={[6.4, 0.25, 5.4]} position={[0, 4.6, 0.4]} material={m.woodDark} />
      <Roof y={4.7} material={m.roofCopper} width={9.2} depth={8.4} height={2.6} ridge={0.82} ridgeDepth={0.03} sag={1.4} lift={0.4} fascia={0.22} />
      <Box size={[ridgeHalf * 2, 0.3, 0.42]} position={[0, 7.35, 0]} material={m.roofCopper} />
      {/* chigi (crossed finials) and katsuogi (ridge logs) */}
      {[-ridgeHalf, ridgeHalf].map((x) => (
        <group key={x} position={[x, 7.6, 0]}>
          {[-0.45, 0.45].map((r) => (
            <mesh key={r} rotation={[r, 0, 0]} material={m.woodLight} castShadow>
              <boxGeometry args={[0.14, 2.2, 0.45]} />
            </mesh>
          ))}
        </group>
      ))}
      {[-2.2, -0.75, 0.75, 2.2].map((x) => (
        <mesh key={x} position={[x, 7.65, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.gold} castShadow>
          <cylinderGeometry args={[0.18, 0.18, 0.9, 10]} />
        </mesh>
      ))}
      {/* front posts carrying the rope */}
      {[-2.9, 2.9].map((x) => (
        <Box key={x} size={[0.26, 3.1, 0.26]} position={[x, 1.62 + 1.55, -2.75]} material={m.woodLight} />
      ))}
      {/* shimenawa rope with zigzag shide papers, bell and offering box */}
      <mesh geometry={rope.geo} material={m.rope} castShadow />
      {shide.map((p, i) => (
        <mesh key={i} position={[p.x, p.y - 0.45, p.z - 0.05]} material={m.paper}>
          <planeGeometry args={[0.22, 0.65, 1, 4]} />
        </mesh>
      ))}
      <mesh position={[0, 3.85, -2.8]} material={m.gold}>
        <sphereGeometry args={[0.24, 14, 10]} />
      </mesh>
      <mesh position={[0, 3.05, -2.8]} material={m.vermilion}>
        <cylinderGeometry args={[0.045, 0.045, 1.4, 6]} />
      </mesh>
      <Box size={[1.6, 0.7, 0.7]} position={[0, 2.0, -2.9]} material={m.woodDark} />
    </>
  )
}

export function Shrine({ position, rotation = 0, onSelect }) {
  return (
    <Building position={position} rotation={rotation} locationId="certifications" onSelect={onSelect}>
      <ToriiGate position={[0, 0, -12]} scale={0.5} plaque={false} />
      <StoneLanterns items={[[-2.6, -7.5], [2.6, -7.5]]} />
      <ModelBoundary fallback={<ShrineShell />}>
        <StaticModel url={SHRINE_URL} />
      </ModelBoundary>
      <Collider position={[0, 2, 0]} size={[9.6, 4, 8.6]} />
    </Building>
  )
}
