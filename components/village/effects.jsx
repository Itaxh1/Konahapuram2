"use client"

import { useEffect, useState } from "react"
import { useThree } from "@react-three/fiber"
import { PerformanceMonitor } from "@react-three/drei"
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing"
import { ToneMappingMode } from "postprocessing"
import { agentMode } from "./agent"

// Quality levels, chosen at run time from the frame rate:
//   2: ambient occlusion + bloom, full pixel ratio
//   1: bloom only, lower pixel ratio
//   0: no post-processing, pixel ratio 1
// "?quality=high|medium|low" in the URL fixes the level (for testing and screenshots).
// Agents start at low: their browsers often draw without a graphics card.
function initialQuality(preview) {
  if (typeof window !== "undefined") {
    const forced = { high: 2, medium: 1, low: 0 }[new URLSearchParams(window.location.search).get("quality")]
    if (forced !== undefined) return { level: forced, locked: true }
    if (agentMode()) return { level: 0, locked: true }
  }
  return { level: preview ? 1 : 2, locked: false }
}

export function Effects({ isDayMode, preview = false }) {
  const setDpr = useThree((s) => s.setDpr)
  const [{ level, locked }, setQuality] = useState(() => initialQuality(preview))

  useEffect(() => {
    const device = window.devicePixelRatio || 1
    const cap = level === 2 ? (preview ? 1.25 : 1.5) : level === 1 ? 1.25 : 1
    setDpr(Math.min(device, cap))
  }, [level, preview, setDpr])

  const step = (delta) => {
    if (locked) return
    setQuality((q) => ({ ...q, level: Math.max(0, Math.min(2, q.level + delta)) }))
  }

  return (
    <>
      <PerformanceMonitor
        flipflops={4}
        onDecline={() => step(-1)}
        onIncline={() => step(1)}
        onFallback={() => !locked && setQuality((q) => ({ ...q, level: Math.min(q.level, 1) }))}
      />
      {level > 0 && (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          {level > 1 && (
            <N8AO
              halfRes
              depthAwareUpsampling
              quality="performance"
              aoRadius={2.2}
              distanceFalloff={1}
              intensity={isDayMode ? 2.4 : 1.8}
              color={isDayMode ? "#1c2216" : "#05070d"}
            />
          )}
          <Bloom
            mipmapBlur
            luminanceThreshold={isDayMode ? 1.15 : 0.72}
            luminanceSmoothing={0.25}
            intensity={isDayMode ? 0.22 : 1.05}
            radius={0.72}
          />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <HueSaturation saturation={isDayMode ? 0.08 : 0.02} />
          <BrightnessContrast brightness={isDayMode ? 0.01 : 0} contrast={isDayMode ? 0.06 : 0.04} />
          <Vignette offset={0.3} darkness={isDayMode ? 0.42 : 0.62} />
          <SMAA />
        </EffectComposer>
      )}
    </>
  )
}
