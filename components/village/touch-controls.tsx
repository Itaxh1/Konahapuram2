"use client"

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import { ArrowUp } from "lucide-react"
import { input } from "./input"
import { stopTour, tour } from "./tour"

const TRAVEL = 46 // how far the knob moves from the centre, in px

function release() {
  input.forward = false
  input.back = false
  input.left = false
  input.right = false
  input.run = false
}

/**
 * Touch controls for phones: a joystick on the left (push it all the way to run) and a Jump button on the right.
 * Uses pointer events and measures the joystick on every touch, so it works wherever the game sits on the page.
 */
export function TouchControls() {
  const base = useRef<HTMLDivElement>(null)
  const active = useRef<{ id: number; cx: number; cy: number } | null>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [jumping, setJumping] = useState(false)

  useEffect(() => release, [])

  const move = (clientX: number, clientY: number) => {
    const a = active.current
    if (!a) return
    let dx = clientX - a.cx
    let dy = clientY - a.cy
    const d = Math.hypot(dx, dy)
    if (d > TRAVEL) {
      dx *= TRAVEL / d
      dy *= TRAVEL / d
    }
    setKnob({ x: dx, y: dy })
    const nx = dx / TRAVEL
    const ny = dy / TRAVEL
    input.forward = ny < -0.3
    input.back = ny > 0.45
    input.left = nx < -0.32
    input.right = nx > 0.32
    input.run = ny < -0.85
    // steering yourself ends a guided tour, as the keys do
    if (tour.status === "leading" && (input.forward || input.back || input.left || input.right)) stopTour()
  }

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (active.current || !base.current) return
    const r = base.current.getBoundingClientRect()
    active.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 }
    e.currentTarget.setPointerCapture(e.pointerId)
    move(e.clientX, e.clientY)
  }
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (active.current?.id === e.pointerId) move(e.clientX, e.clientY)
  }
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (active.current?.id !== e.pointerId) return
    active.current = null
    setKnob({ x: 0, y: 0 })
    release()
  }

  const engaged = knob.x !== 0 || knob.y !== 0
  const bottom = "bottom-[max(1.25rem,env(safe-area-inset-bottom))]"

  return (
    <>
      <div
        ref={base}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="application"
        aria-label="Joystick: drag to walk, push all the way up to run"
        className={`absolute left-5 ${bottom} z-20 h-[132px] w-[132px] touch-none select-none rounded-full bg-black/25 ring-1 ring-white/25 backdrop-blur-md`}
      >
        <span aria-hidden className="absolute inset-[18px] rounded-full ring-1 ring-white/15" />
        <span
          aria-hidden
          className={`absolute left-1/2 top-1/2 h-[58px] w-[58px] rounded-full bg-white/90 shadow-[0_6px_18px_rgba(0,0,0,0.35)] ${
            engaged ? "" : "transition-transform duration-200"
          }`}
          style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
        />
      </div>
      <button
        type="button"
        aria-label="Jump"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          input.jump = true
          input.jumpPressed = true
          setJumping(true)
        }}
        onPointerUp={() => {
          input.jump = false
          setJumping(false)
        }}
        onPointerCancel={() => {
          input.jump = false
          setJumping(false)
        }}
        className={`absolute right-5 ${bottom} z-20 mb-4 flex h-[72px] w-[72px] touch-none select-none flex-col items-center justify-center rounded-full text-[11px] font-semibold text-white ring-1 ring-white/25 backdrop-blur-md transition-colors ${
          jumping ? "bg-white/35" : "bg-black/25"
        }`}
      >
        <ArrowUp className="h-5 w-5" strokeWidth={2.5} />
        Jump
      </button>
    </>
  )
}
