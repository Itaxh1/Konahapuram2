"use client"

import { memo, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { useGLTF } from "@react-three/drei"
import * as THREE from "three"
import Player from "./player"
import { Guide } from "./guide"
import { Villagers } from "./villagers"
import { applyNight, applyPhotoTextures, getMaterials } from "./materials"
import { BambooGrove, CedarForest, Collider, NoticeBoard, Rock, Shrubs, Signpost, StoneLanterns, Trees } from "./props"
import { Forge, Machiya, MarketSquare, Pagoda, Shrine, TempleHall, ToriiGate } from "./buildings"
import {
  Atmosphere,
  FallenPetals,
  FallingPetals,
  Fireflies,
  Ground,
  KoiPond,
  LanternGlows,
  LanternLights,
  Mountains,
  Paths,
  RockGarden,
  SteppingStones,
  WindClock,
} from "./environment"
import { Effects } from "./effects"
import { Grass } from "./grass"
import { startTextureDetail } from "./textures"
import { Interiors } from "./interiors"
import { Combat, TrainingGround, TrueSight } from "./arts-scene"
import { BanditCamp } from "./bandits"
import { getRoomSnapshot, subscribeRoom } from "./interior-state"
import { VillageLife } from "./life"
import { modelsLoading } from "./rig"
import { prepareSound } from "./sfx"
import { MODELS } from "./assets"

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

// the flame of each stone lantern, for the night halos
const LANTERN_FLAMES = LANTERNS.map(([x, z]) => [x, 2.06, z])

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
      <Ground paths={PATHS} />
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

      <FallenPetals trees={SAKURA} />
      <FallingPetals />
      {!isDayMode && <Fireflies areas={FIREFLY_AREAS} />}
      {!isDayMode && <LanternGlows points={LANTERN_FLAMES} />}
      <VillageLife isDayMode={isDayMode} />
      <TrainingGround position={[0, 0, 74]} />
      <BanditCamp />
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

// Holds back the ReadySignal beside it until every model file has loaded. One URL per call: an
// array is cached apart from the single files, so it would load and parse them all again.
function ModelsLoaded() {
  for (const url of MODELS) useGLTF(url)
  return null
}

// The loading screen stays up until the village is finished: models loaded (see ModelsLoaded),
// full-size and photo textures painted, every shader compiled and a couple of frames drawn.
// Nothing is drawn before then (`onCompiled` starts the frame loop): a shader first met while
// drawing freezes the page until it's built, while compileAsync builds them all off the main thread.
// Nobody sees a half-built village. Once the models are in, the village shows within 12 s regardless.
function ReadySignal({ onReady, onCompiled }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const finish = useRef(null)
  const drawn = useRef(-1)
  useEffect(() => {
    let done = false
    finish.current = () => {
      if (done) return
      done = true
      onReady && onReady()
    }
    const limit = setTimeout(finish.current, 12000)
    // both were started earlier, alongside the models; this only waits for them to finish
    Promise.all([startTextureDetail({ urgent: true }), applyPhotoTextures({ fade: false })])
      // and for React to add the last models to the scene
      .then(() => new Promise((resolve) => (function check() { modelsLoading() ? requestAnimationFrame(check) : resolve() })()))
      // every shader, hidden rooms included, so a first look somewhere new doesn't stall either;
      // built for the effects' buffer (linear, not tone-mapped), which is where every frame is drawn
      .then(() => {
        const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
        gl.setRenderTarget(buffer)
        const compiled = gl.compileAsync(scene, camera)
        gl.setRenderTarget(null)
        buffer.dispose()
        return compiled
      })
      .then(() => {
        if (done) return
        // look up each shader's uniforms now, while the GPU is idle: in the first frame each lookup
        // waits behind the texture uploads queued ahead of it
        gl.info.programs.forEach((program) => program.getUniforms())
        // and upload every texture, hidden ones included, rather than mid-walk on first sight
        scene.traverse((o) => {
          for (const material of o.material ? [].concat(o.material) : []) {
            for (const value of Object.values(material)) if (value?.isTexture) gl.initTexture(value)
            for (const uniform of Object.values(material.uniforms ?? {})) if (uniform?.value?.isTexture) gl.initTexture(uniform.value)
          }
        })
        drawn.current = 0
        onCompiled()
      })
    return () => {
      done = true
      clearTimeout(limit)
    }
  }, [onReady, onCompiled, gl, scene, camera])
  // the first frames upload the textures, still behind the loading screen
  useFrame(() => {
    if (drawn.current >= 0 && ++drawn.current === 2) finish.current()
  })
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

// Each small thing far away costs a draw call (and a shadow draw) for a few pixels. A few times a
// second, meshes too small to see at their distance move to a layer the camera doesn't draw, and
// text too far to read goes too. Glowing things stay: at night a far lantern still reads.
// Tiny parts cast no shadow: theirs would be a few blurred texels.
const _center = new THREE.Vector3()
function CullSmall() {
  const ref = useRef()
  const tick = useRef(0)
  useFrame(({ camera }, dt) => {
    tick.current -= dt
    if (tick.current > 0 || !ref.current) return
    tick.current = 0.25
    // indoors the village isn't drawn, so there's nothing to sort
    if (!ref.current.parent.visible) return
    ref.current.parent.traverse((o) => {
      // hidden meshes (colliders) stay put: the player's collision rays only see layer 0
      if (!o.isMesh || !o.visible || o.isInstancedMesh || o.isSkinnedMesh) return
      const mat = Array.isArray(o.material) ? o.material[0] : o.material
      if (mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0) return
      const sphere = o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere)
      const r = sphere.radius * o.matrixWorld.getMaxScaleOnAxis()
      if (r > 1.5) return
      if (r < 0.3) o.castShadow = false
      _center.copy(sphere.center).applyMatrix4(o.matrixWorld)
      o.layers.set(_center.distanceTo(camera.position) > (mat.isTroikaTextMaterial ? 45 : 8 + r * 110) ? 1 : 0)
    })
  })
  return <group ref={ref} />
}

// Three rebuilds every lit shader whenever the number of point lights it draws with changes, a
// stall of up to a second. Near groups and rooms hide and show lights as you walk, so spare lights
// at zero brightness stand in for hidden ones and the count stays the same. Runs after the other
// frame callbacks (which hide things) and before the composer draws.
function SteadyLights() {
  const scene = useThree((s) => s.scene)
  const group = useRef()
  const lights = useRef([])
  const tick = useRef(0)
  useFrame((_, dt) => {
    const spares = group.current.children
    // find the lights now and then; rooms and night add and remove them
    if ((tick.current -= dt) <= 0) {
      tick.current = 1
      lights.current = []
      scene.traverse((o) => o.isPointLight && o.parent !== group.current && lights.current.push(o))
    }
    let all = 0
    let shown = 0
    for (const light of lights.current) {
      let o = light
      let visible = true
      while (o.parent) {
        visible &&= o.visible
        o = o.parent
      }
      if (o !== scene) continue // removed since the last look
      all++
      if (visible) shown++
    }
    while (spares.length < all - shown) group.current.add(new THREE.PointLight(0xffffff, 0, 1))
    spares.forEach((spare, i) => (spare.visible = i < all - shown))
  }, 0.9)
  return <group ref={group} />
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
function VillageScene({
  isDayMode = true,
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
  // behind the loading screen, start the photo textures downloading and the detail maps painting
  // now, alongside the models, rather than after them
  useEffect(() => {
    applyPhotoTextures({ fade: false })
    startTextureDetail({ urgent: true })
    prepareSound()
  }, [])
  // inside a building, the village outside stops drawing
  const { inside } = useSyncExternalStore(subscribeRoom, getRoomSnapshot, getRoomSnapshot)
  const outside = !inside
  const [dpr, setDpr] = useState([1, 1.25])

  // stable callbacks, so re-renders of the page don't rebuild the village
  const latest = useRef({ onSelectLocation, onNear, onInteract, onArrive, onReady })
  latest.current = { onSelectLocation, onNear, onInteract, onArrive, onReady }
  const select = useCallback((id) => latest.current.onSelectLocation && latest.current.onSelectLocation(id), [])
  const near = useCallback((id) => latest.current.onNear && latest.current.onNear(id), [])
  const interact = useCallback((id) => latest.current.onInteract && latest.current.onInteract(id), [])
  const [shown, setShown] = useState(false)
  const [compiled, setCompiled] = useState(false)
  const onCompiled = useCallback(() => setCompiled(true), [])
  const ready = useCallback(() => {
    setShown(true)
    latest.current.onReady && latest.current.onReady()
  }, [])
  const arrive = useCallback((id) => latest.current.onArrive && latest.current.onArrive(id), [])

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        frameloop={active && (compiled || shown) ? "always" : "never"}
        dpr={dpr}
        camera={{ position: [0, 6, -98], fov: 58, near: 0.5, far: 1400 }}
        gl={{ antialias: true, stencil: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.0
        }}
      >
        <NightSwitch isDayMode={isDayMode} />
        <SteadyLights />
        <WindClock />
        <Atmosphere isDayMode={isDayMode} />
        {!isDayMode && <LanternLights points={NIGHT_LIGHTS} />}
        <Effects isDayMode={isDayMode} outside={outside} onDpr={setDpr} monitor={shown} />
        <Suspense fallback={null}>
          <group visible={outside}>
            <Village isDayMode={isDayMode} onSelect={select} />
            <CullSmall />
          </group>
          <Player isDayMode={isDayMode} active={active} controls={controls} onNear={near} onInteract={interact} onArrive={arrive} />
          <group visible={outside}>
            <Guide isDayMode={isDayMode} />
            <Villagers />
            <CullSmall />
          </group>
          <Interiors isDayMode={isDayMode} />
          <Combat />
          {outside && <TrueSight />}
          <Suspense fallback={null}>
            <ModelsLoaded />
            <ReadySignal onReady={ready} onCompiled={onCompiled} />
          </Suspense>
        </Suspense>
      </Canvas>
    </div>
  )
}

// the page re-renders on every HUD change; the village only needs to when its own props change
export default memo(VillageScene)
