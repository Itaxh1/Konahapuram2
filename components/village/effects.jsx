"use client"

import { forwardRef, memo, useEffect, useMemo, useRef, useState } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { PerformanceMonitor } from "@react-three/drei"
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing"
import { BlendFunction, Effect, GodRaysEffect, ToneMappingMode } from "postprocessing"
import * as THREE from "three"
import { IS_PHONE } from "./textures"
import { agentMode } from "./agent"
import { SUN_DIRECTION } from "./materials"

// Quality levels, chosen at run time from the frame rate once the village is showing. It steps down
// below about 57 fps, or below the screen's own rate if that's lower (a browser capping pages at
// 30 fps on a low battery gains nothing from less detail); on a 60 Hz screen it never steps back
// up, since vsync hides any headroom and flipping between levels stutters.
//   2: ambient occlusion + sun shafts + bloom + grading + SMAA, pixel ratio up to 1.25
//   1: bloom + grading + SMAA, pixel ratio 1 (phones start here; after level 2 the sun shafts stay)
//   0: grading only (one cheap pass), pixel ratio 1
// Every level draws through the composer, so the scene's shaders are the same at every level:
// stepping down never stalls to rebuild them, and the look (tone mapping, grade) stays the same.
// Between 2 and 1 only the ambient occlusion pass switches off or on: a change to the composer's
// effects compiles a new shader, an 80 ms hitch.
// "?quality=high|medium|low" in the URL fixes the level (for testing and screenshots).
// Agents start at low: their browsers often draw without a graphics card.
function initialQuality() {
  if (typeof window !== "undefined") {
    const forced = { high: 2, medium: 1, low: 0 }[new URLSearchParams(window.location.search).get("quality")]
    if (forced !== undefined) return { level: forced, locked: true }
    if (agentMode()) return { level: 0, locked: true }
  }
  return { level: IS_PHONE ? 1 : 2, locked: false }
}

// The screen's frame rate, or the browser's cap: the shortest gap between frames while the loading
// screen is up and the village isn't drawing yet (frame times are whole multiples of the screen's).
const gaps = []
let measuring = typeof window !== "undefined"
if (measuring) {
  let last = 0
  const tick = (t) => {
    if (last) gaps.push(t - last)
    last = t
    if (measuring) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
function screenFps() {
  measuring = false
  return gaps.length ? 1000 / Math.max(4, Math.min(...gaps)) : 60
}

function Monitor({ onDecline, onIncline, onFallback }) {
  const [fps] = useState(screenFps)
  return (
    <PerformanceMonitor
      bounds={() => [Math.min(57, fps * 0.93), fps > 90 ? 100 : Infinity]}
      threshold={0.6}
      flipflops={4}
      onDecline={onDecline}
      onIncline={onIncline}
      onFallback={onFallback}
    />
  )
}

// Split toning after tone mapping: shadows lean one way, highlights another, with a gentle
// s-curve, so day reads warm and sunlit and night reads cool with warm lantern light.
const GRADE = /* glsl */ `
uniform vec3 uShadows;
uniform vec3 uHighlights;
uniform float uCurve;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(uShadows, uHighlights, smoothstep(0.02, 0.7, l));
  vec3 s = clamp(c, 0.0, 1.0);
  c = mix(c, s * s * (3.0 - 2.0 * s), uCurve);
  outputColor = vec4(c, inputColor.a);
}`

class GradeEffect extends Effect {
  constructor() {
    super("GradeEffect", GRADE, {
      uniforms: new Map([
        ["uShadows", new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ["uHighlights", new THREE.Uniform(new THREE.Vector3(1, 1, 1))],
        ["uCurve", new THREE.Uniform(0)],
      ]),
    })
  }
}

const Grade = forwardRef(function Grade({ shadows, highlights, curve }, ref) {
  const effect = useMemo(() => new GradeEffect(), [])
  useEffect(() => {
    effect.uniforms.get("uShadows").value.set(...shadows)
    effect.uniforms.get("uHighlights").value.set(...highlights)
    effect.uniforms.get("uCurve").value = curve
  }, [effect, shadows, highlights, curve])
  useEffect(() => () => effect.dispose(), [effect])
  return <primitive ref={ref} object={effect} dispose={null} />
})

// cinematic: teal in the shadows, gold in the highlights, a firmer S-curve
const DAY_GRADE = { shadows: [0.94, 1.0, 1.04], highlights: [1.07, 1.0, 0.89], curve: 0.3 }
const NIGHT_GRADE = { shadows: [0.9, 0.98, 1.14], highlights: [1.08, 1.0, 0.88], curve: 0.12 }

// Sun shafts: a bright proxy far along the sun's direction, occluded by roofs and trees in the
// depth buffer, smeared radially. It lives in the effect's own scene; the visible sun is the sky's.
function SunShafts() {
  const camera = useThree((s) => s.camera)
  const { source, effect } = useMemo(() => {
    const source = new THREE.Mesh(
      new THREE.SphereGeometry(22, 16, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.82, 0.55), transparent: true, depthWrite: false, toneMapped: false }),
    )
    const effect = new GodRaysEffect(camera, source, {
      blendFunction: BlendFunction.ADD,
      resolutionScale: 0.25,
      samples: 28,
      density: 0.96,
      decay: 0.94,
      weight: 0.24,
      exposure: 0.38,
      clampMax: 0.22,
      blur: true,
    })
    return { source, effect }
  }, [camera])
  // after the player moves the camera, before the composer renders
  useFrame(() => {
    source.position.copy(camera.position).addScaledVector(SUN_DIRECTION, 800)
    source.updateMatrixWorld()
  }, 0.5)
  useEffect(
    () => () => {
      effect.dispose()
      source.geometry.dispose()
      source.material.dispose()
    },
    [source, effect],
  )
  return <primitive object={effect} dispose={null} />
}

// `onDpr` sets the Canvas's own dpr prop: R3F resets any other pixel ratio each time the Canvas re-renders
export const Effects = memo(function Effects({ isDayMode, outside = true, onDpr, monitor }) {
  const [{ level, locked }, setQuality] = useState(initialQuality)
  // once level 2 has been on, the composer keeps its parts down to level 1 (see the top of this file)
  const [high, setHigh] = useState(level > 1)
  if (level > 1 && !high) setHigh(true)
  const on = level > 0
  const full = high && on
  const ao = useRef(null)

  useEffect(() => {
    const device = window.devicePixelRatio || 1
    onDpr(Math.min(device, level === 2 ? 1.25 : 1))
  }, [level, onDpr])

  const step = (delta) => {
    if (locked) return
    setQuality((q) => ({ ...q, level: Math.max(0, Math.min(2, q.level + delta)) }))
  }
  // built only when what it shows changes: new children make the composer rebuild its passes and
  // recompile their shaders, a visible hitch (the monitor appearing at the reveal was one)
  const composer = useMemo(() => {
    const grade = isDayMode ? DAY_GRADE : NIGHT_GRADE
    return (
      <EffectComposer multisampling={0} enableNormalPass={false}>
        {full && (
          <N8AO
            ref={(pass) => {
              ao.current = pass
              if (!pass) return
              pass.enabled = level > 1
              // otherwise it redraws the whole scene twice more each frame for the few see-through things
              pass.autoDetectTransparency = false
              pass.configuration.transparencyAware = false
            }}
            halfRes
            depthAwareUpsampling
            quality="performance"
            aoRadius={outside ? 1.1 : 0.8}
            distanceFalloff={1}
            intensity={isDayMode ? 2.0 : 1.5}
            color={isDayMode ? "#1f1c16" : "#070a12"}
          />
        )}
        {outside && isDayMode && full && <SunShafts />}
        {on && (
          <Bloom
            mipmapBlur
            luminanceThreshold={isDayMode ? 1.15 : 0.72}
            luminanceSmoothing={0.25}
            intensity={isDayMode ? 0.24 : 1.05}
            radius={0.72}
          />
        )}
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Grade shadows={grade.shadows} highlights={grade.highlights} curve={grade.curve} />
        <HueSaturation saturation={isDayMode ? -0.16 : 0.06} />
        <BrightnessContrast brightness={isDayMode ? -0.01 : 0} contrast={isDayMode ? 0.08 : 0.04} />
        <Vignette offset={0.3} darkness={isDayMode ? 0.52 : 0.62} />
        {on && <SMAA />}
      </EffectComposer>
    )
  }, [full, on, isDayMode, outside])

  useEffect(() => {
    if (ao.current) ao.current.enabled = level > 1
  }, [level])

  return (
    <>
      {monitor && (
        <Monitor
          onDecline={() => step(-1)}
          onIncline={() => step(1)}
          onFallback={() => !locked && setQuality((q) => ({ ...q, level: Math.min(q.level, 1) }))}
        />
      )}
      {composer}
    </>
  )
})
