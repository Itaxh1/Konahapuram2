"use client"

import { memo, Suspense, useCallback, useEffect, useMemo, useRef } from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import * as THREE from "three"
import Player from "./player"
import { Guide } from "./guide"
import { Villagers } from "./villagers"
import { applyNight, getMaterials } from "./materials"
import { BambooGrove, CedarForest, Collider, NoticeBoard, Rock, Shrubs, Signpost, StoneLanterns, Trees } from "./props"
import { Forge, Machiya, MarketSquare, Pagoda, Shrine, TempleHall, ToriiGate } from "./buildings"
import {
  Atmosphere,
  FallingPetals,
  Fireflies,
  Ground,
  KoiPond,
  LanternLights,
  Mountains,
  Paths,
  RockGarden,
  SteppingStones,
} from "./environment"
import { Effects } from "./effects"
import { Grass } from "./grass"

// ---------- layout ----------
// Building positions match the zones in locations.js.

const PATHS = [
  [[0, -20], [0, -102], 5], // the main approach: gate to hall
  [[0, 20], [0, 38], 4.5],
  [[20, 0], [45.5, 0], 4.5],
  [[-20, 0], [-40, 0], 4.5],
  [[0, -50], [45.5, -50], 4],
  [[0, -50], [-45, -50], 4],
  [[0, 50], [45.5, 50], 4],
  [[0, 50], [-45.5, 50], 4],
  [[14.2, -14.2], [24.6, -24.6], 3.5],
]

const LANTERNS = [
  // gate approach
  ...[-26, -34, -42, -58, -64].flatMap((z) => [
    [-4.3, z],
    [4.3, z],
  ]),
  // hall steps
  [-5.5, -11.5],
  [5.5, -11.5],
  // ring exits
  [23, 4.2],
  [23, -4.2],
  [-23, 4.2],
  [-23, -4.2],
  [4.2, 23],
  [-4.2, 23],
  // building fronts
  [42, 3.9],
  [42, -3.9],
  [42, -46.1],
  [42, -53.9],
  [42, 46.1],
  [42, 53.9],
  [-42, 46.1],
  [-42, 53.9],
  [-42, -46.1],
  [-42, -53.9],
  [26.4, -21.4],
  [21.4, -26.4],
  // market entry
  [-4, 35.5],
  [4, 35.5],
]

const NIGHT_LIGHTS = [
  [0, 6, -72, 30],
  [0, 3.5, -40],
  [0, 4, -12, 26],
  [43, 3.5, 0],
  [43, 3.5, -50],
  [43, 3.5, 50],
  [-43, 3.5, 50],
  [-43, 3.5, -50],
  [-41, 3.5, 0],
  [24, 3.5, -24],
  [0, 5.5, 50, 34],
]

const SAKURA = [
  [-22, -12, 1.1],
  [22, -12, 1],
  [-22, 12, 1],
  [21, 11, 1.05],
  [-9, -30, 0.9],
  [9, -38, 1],
  [-40, -13, 1],
  [-40, 13, 0.9],
  [-37, -38, 1.1],
  [39, -39, 1],
  [40, 39, 1],
  [-40, 40, 1.1],
  [-15, 60, 1],
  [15, 61, 0.9],
  [41, 13, 1],
  [41, -13, 0.9],
  [-15, -86, 1],
  [16, -92, 1.1],
]

const MAPLES = [
  [-58, -8, 1.1],
  [-58, 10, 1],
  [-60, -40, 1.2],
  [-36, -62, 1],
  [60, -62, 1],
  [58, 62, 1.1],
  [-58, 62, 1],
  [31, -9, 0.8],
]

const PINES = [
  [-11, -75, 1.2],
  [11, -77, 1.1],
  [-17, -23, 1],
  [30, 17, 1],
  [-63, 1, 1.5],
  [-62, -61, 1.2],
  [-63, 56, 1],
  [63, -6, 1],
  [-14, -64, 1],
  [34, -44, 0.9],
]

const SHRUBS = [
  [-11, -16, 1.2],
  [11, -16, 1.1],
  [-12, 16, 1],
  [12, 16, 1.1],
  [44, 8, 1],
  [44, -8, 1],
  [44, -42, 1],
  [44, -58, 0.9],
  [44, 42, 1],
  [44, 58, 1],
  [-44, 42, 1],
  [-44, 58, 1],
  [-44, -42, 1.1],
  [-44, -58, 1],
  [-39, 7, 0.9],
  [-39, -7, 0.9],
  [6, -46, 0.8],
  [-7.5, -44, 0.9],
  [-6, -55, 0.8],
  [20, -32, 1],
  [33, -21, 0.9],
  [-3.5, 41, 0.8],
  [3.5, 41, 0.8],
  [-18, 34, 1],
  [-33, 18, 0.9],
  [18, 34, 1],
]

const FOREST_GAPS = [
  [0, -96, 18],
  [0, -118, 16],
]

const FIREFLY_AREAS = [
  [-27, -27, 14],
  [-26, 26, 14],
  [0, -45, 20],
  [45, 0, 16],
  [0, 50, 18],
]

// ---------- the village ----------

// memo: the parent re-renders as the player moves; the village itself never needs to
const Village = memo(function Village({ isDayMode, onSelect }) {
  return (
    <group>
      <Ground />
      <Grass paths={PATHS} />
      <Paths segments={PATHS} />
      <Mountains />
      <CedarForest avoid={FOREST_GAPS} />

      <ToriiGate position={[0, 0, -70]} />
      <NoticeBoard
        position={[7.5, 0, -74]}
        rotation={Math.PI + 0.35}
        title="Welcome to Konahapuram"
        lines={["Follow the signposts to each building.", "Walk up to one and press E to read", "about my work there."]}
      />
      <Collider position={[7.5, 1, -74]} size={[3.6, 2, 0.6]} rotation={0.35} />
      <group position={[-7.5, 0, -73]} rotation={[0, -0.3, 0]}>
        <Rock position={[0, 1.1, 0]} scale={[1.1, 1.6, 0.6]} seed={88} />
        <Collider position={[0, 1, 0]} size={[2, 2, 1.2]} />
      </group>

      <Signposts />

      <TempleHall position={[0, 0, 0]} onSelect={onSelect} />
      <Pagoda position={[-50, 0, -50]} rotation={-Math.PI / 2} onSelect={onSelect} />
      <Forge position={[12, 0, -61]} rotation={Math.PI / 2} onSelect={onSelect} isDayMode={isDayMode} />
      <Shrine position={[-50, 0, 0]} rotation={-Math.PI / 2} onSelect={onSelect} />
      <MarketSquare position={[0, 0, 50]} onSelect={onSelect} />

      <Machiya
        position={[50, 0, 0]}
        rotation={Math.PI / 2}
        locationId="hiringbae"
        onSelect={onSelect}
        name="HiringBae"
        role="Co-Founder & Product Engineer"
        color="#5b3aa8"
      />
      <Machiya
        position={[50, 0, -50]}
        rotation={Math.PI / 2}
        locationId="oregonState"
        onSelect={onSelect}
        name="Oregon State"
        role="Web Developer · M.Eng"
        color="#c4430f"
      />
      <Machiya
        position={[50, 0, 50]}
        rotation={Math.PI / 2}
        locationId="agrosperity"
        onSelect={onSelect}
        name="Agrosperity"
        role="Founding Engineer"
        color="#3f6f34"
      />
      <Machiya
        position={[-50, 0, 50]}
        rotation={-Math.PI / 2}
        locationId="omi"
        onSelect={onSelect}
        name="Omi"
        role="Product AI Engineer Intern"
        color="#1d1d1f"
      />
      <Machiya
        position={[28, 0, -28]}
        rotation={(3 * Math.PI) / 4}
        locationId="atigercub"
        onSelect={onSelect}
        name="A Tiger Cub"
        role="Backend Developer · Kintact"
        color="#d9822b"
      />

      <KoiPond position={[26, 0, 26]} isDayMode={isDayMode} />
      <RockGarden position={[-26, 0, 26]} />
      <BambooGrove center={[-27, -27]} />
      <SteppingStones from={[14.6, 14.6]} to={[19.8, 19.8]} count={4} seed={4} />
      <SteppingStones from={[-14.6, 14.6]} to={[-19, 19.5]} count={4} seed={9} />

      <Trees sakura={SAKURA} maples={MAPLES} pines={PINES} />
      <Shrubs items={SHRUBS} />
      <StoneLanterns items={LANTERNS} />

      <FallingPetals />
      {!isDayMode && <Fireflies areas={FIREFLY_AREAS} />}
      <BoundaryWalls />
    </group>
  )
})

// Directions at every junction, so the map isn't needed.
function Signposts() {
  return (
    <group>
      <Signpost
        position={[-3.6, -79]}
        arrows={[
          { label: "Summary Hall", to: [0, 0] },
          { label: "Skill Forge", to: [12, -61] },
        ]}
      />
      <Signpost
        position={[-3.6, -45.5]}
        arrows={[
          { label: "Education", to: [-50, -50] },
          { label: "Oregon State", to: [50, -50] },
          { label: "Summary Hall", to: [0, 0] },
          { label: "Torii Gate", to: [0, -70] },
        ]}
      />
      <Signpost
        position={[-15.6, -15.6]}
        arrows={[
          { label: "HiringBae", to: [50, 0] },
          { label: "A Tiger Cub", to: [28, -28] },
          { label: "Certifications", to: [-50, 0] },
          { label: "Projects Market", to: [0, 50] },
        ]}
      />
      <Signpost
        position={[-3.4, 31]}
        arrows={[
          { label: "Agrosperity", to: [50, 50] },
          { label: "Omi", to: [-50, 50] },
          { label: "Summary Hall", to: [0, 0] },
        ]}
      />
      <Signpost
        position={[27.5, -3.8]}
        arrows={[
          { label: "HiringBae", to: [50, 0] },
          { label: "Koi Pond", to: [26, 26] },
        ]}
      />
    </group>
  )
}

function ReadySignal({ onReady }) {
  useEffect(() => {
    onReady && onReady()
  }, [onReady])
  return null
}

function BoundaryWalls() {
  return (
    <group>
      <Collider position={[0, 5, -150]} size={[300, 10, 1]} />
      <Collider position={[0, 5, 150]} size={[300, 10, 1]} />
      <Collider position={[150, 5, 0]} size={[1, 10, 300]} />
      <Collider position={[-150, 5, 0]} size={[1, 10, 300]} />
    </group>
  )
}

// A slow aerial orbit for the homepage preview: no controls, just the village.
function CinematicCamera() {
  const target = useMemo(() => new THREE.Vector3(0, 4, 0), [])
  useFrame((state) => {
    const t = state.clock.elapsedTime * 0.045 + 2.2
    const r = 78 + Math.sin(t * 2.3) * 8
    state.camera.position.set(Math.cos(t) * r, 30 + Math.sin(t * 1.7) * 5, Math.sin(t) * r)
    state.camera.lookAt(target)
  })
  return null
}

function NightSwitch({ isDayMode }) {
  useEffect(() => {
    applyNight(!isDayMode)
  }, [isDayMode])
  return null
}

/**
 * @param {{
 *   isDayMode?: boolean,
 *   preview?: boolean,
 *   active?: boolean,
 *   controls?: boolean,
 *   onSelectLocation?: (id: string) => void,
 *   onNear?: (id: string | null) => void,
 *   onInteract?: (id: string | null) => void,
 *   onArrive?: (id: string) => void,
 *   onReady?: () => void,
 *   onError?: (error: unknown) => void,
 * }} props
 */
export default function VillageScene({
  isDayMode = true,
  preview = false,
  active = true,
  controls = true,
  onSelectLocation,
  onNear,
  onInteract,
  onArrive,
  onReady,
  onError,
}) {
  useEffect(() => {
    if (!onError) return
    const handle = (event) => {
      if (String(event?.message || "").toLowerCase().includes("webgl")) onError(event)
    }
    window.addEventListener("error", handle)
    return () => window.removeEventListener("error", handle)
  }, [onError])

  // make sure materials exist before the first frame
  getMaterials()

  // stable callbacks, so re-renders of the page don't rebuild the village
  const latest = useRef({ onSelectLocation, onNear, onInteract, onArrive, onReady })
  latest.current = { onSelectLocation, onNear, onInteract, onArrive, onReady }
  const select = useCallback((id) => latest.current.onSelectLocation && latest.current.onSelectLocation(id), [])
  const near = useCallback((id) => latest.current.onNear && latest.current.onNear(id), [])
  const interact = useCallback((id) => latest.current.onInteract && latest.current.onInteract(id), [])
  const ready = useCallback(() => latest.current.onReady && latest.current.onReady(), [])
  const arrive = useCallback((id) => latest.current.onArrive && latest.current.onArrive(id), [])

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        frameloop={active ? "always" : "never"}
        dpr={preview ? [1, 1.25] : [1, 1.5]}
        camera={{ position: [0, 6, -98], fov: preview ? 50 : 58, near: 0.5, far: 1400 }}
        gl={{ antialias: true, stencil: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.0
        }}
      >
        <NightSwitch isDayMode={isDayMode} />
        <Atmosphere isDayMode={isDayMode} shadowSize={preview ? 1024 : 2048} />
        {!isDayMode && <LanternLights points={NIGHT_LIGHTS} />}
        <Effects isDayMode={isDayMode} preview={preview} />
        <Suspense fallback={null}>
          <Village isDayMode={isDayMode} onSelect={preview ? undefined : select} />
          {preview ? (
            <CinematicCamera />
          ) : (
            <>
              <Player isDayMode={isDayMode} active={active} controls={controls} onNear={near} onInteract={interact} onArrive={arrive} />
              <Guide isDayMode={isDayMode} />
              <Villagers />
            </>
          )}
          <ReadySignal onReady={ready} />
        </Suspense>
      </Canvas>
    </div>
  )
}
