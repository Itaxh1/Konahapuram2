"use client"

// Draw something only while the camera is near it: small set dressing far away costs draw calls
// and shadow passes for a few pixels. Checked a few times a second, not every frame.

import { useRef } from "react"
import { useFrame } from "@react-three/fiber"

export function Near({ at: [x, z], within = 60, children }) {
  const ref = useRef()
  const tick = useRef(0)
  useFrame(({ camera }, dt) => {
    tick.current -= dt
    if (tick.current > 0 || !ref.current) return
    tick.current = 0.25
    ref.current.visible = Math.hypot(camera.position.x - x, camera.position.z - z) < within
  })
  return <group ref={ref}>{children}</group>
}
