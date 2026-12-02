"use client"

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
import dynamic from "next/dynamic"
import { animate, motion, useMotionValue, useMotionValueEvent, useTransform } from "framer-motion"
import { ArrowUp, X } from "lucide-react"

const VillageExperience = dynamic(() => import("@/components/village/village-experience"), { ssr: false })

const PEEK = 92 // height of the card that lifts in at the end of the page
const PULL = 140 // how far the card must be pulled up before the game launches
const GAP = 12 // space around the card while it rests at the bottom
const CONTENT = 1160 // width of the page's content column, which the resting card lines up with
const UNFOLD = 220 // how far the card is pulled before it reaches the screen edges
const RING = 2 * Math.PI * 27
const SPRING_BACK = { type: "spring", stiffness: 380, damping: 34 } as const

type Phase = "closed" | "opening" | "open" | "closing"

function atPageBottom() {
  return window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/**
 * The end of the homepage. When the reader reaches the bottom, a bar lifts in with an arrow on the right.
 * Pulling it up (scrolling further, swiping up, dragging it, or clicking the arrow) launches the 3D village
 * full screen. A link to "#village" launches it too.
 */
export default function VillageLauncher() {
  const end = useRef<HTMLDivElement>(null)
  const [atEnd, setAtEnd] = useState(false)
  const [warm, setWarm] = useState(false)
  const [phase, setPhase] = useState<Phase>("closed")
  const [booted, setBooted] = useState(false)
  const [ready, setReady] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const state = useRef({ phase: "closed" as Phase, atEnd: false })
  const drag = useRef<{ y: number; moved: boolean } | null>(null)
  const source = useRef<"wheel" | "drag">("drag")

  // extra height the bar has been pulled up by
  const lift = useMotionValue(0)
  const vw = useMotionValue(1440)
  const height = useTransform(lift, (v) => PEEK + v)
  // the card rests inset, lined up with the page, and unfolds to the screen edges as it is pulled
  const unfold = (v: number) => Math.max(0, 1 - v / UNFOLD)
  const side = useTransform([lift, vw], ([v, w]: number[]) => Math.max(GAP, (w - CONTENT) / 2) * unfold(v))
  const bottom = useTransform(lift, (v) => GAP * unfold(v))
  const radius = useTransform(lift, (v) => 22 * unfold(v))
  const ringOffset = useTransform(lift, (v) => RING * (1 - Math.min(1, v / PULL)))
  useMotionValueEvent(lift, "change", (v) => {
    if (state.current.phase !== "closed" || v < 4) setHint(null)
    else if (source.current === "wheel") setHint("Keep scrolling to enter")
    else setHint(v >= PULL * 0.6 ? "Let go to enter" : null)
  })

  const go = useCallback((next: Phase) => {
    state.current.phase = next
    setPhase(next)
  }, [])

  const launch = useCallback(() => {
    if (state.current.phase === "opening" || state.current.phase === "open") return
    setBooted(true)
    go("opening")
    lift.stop()
    animate(lift, window.innerHeight - PEEK, {
      ...(prefersReducedMotion() ? { duration: 0 } : { type: "spring", stiffness: 200, damping: 30, restDelta: 1 }),
      onComplete: () => {
        if (state.current.phase === "opening") go("open")
      },
    })
  }, [go, lift])

  const close = useCallback(() => {
    if (state.current.phase !== "open" && state.current.phase !== "opening") return
    go("closing")
    lift.stop()
    lift.set(window.innerHeight - PEEK)
    animate(lift, 0, {
      ...(prefersReducedMotion() ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 32, restDelta: 1 }),
      onComplete: () => {
        if (state.current.phase === "closing") go("closed")
      },
    })
    if (window.location.hash === "#village") {
      window.history.replaceState(null, "", window.location.pathname + window.location.search)
    }
  }, [go, lift])

  const springBack = useCallback(() => {
    if (state.current.phase === "closed") animate(lift, 0, SPRING_BACK)
  }, [lift])

  const onReady = useCallback(() => setReady(true), [])

  useEffect(() => {
    const measure = () => vw.set(window.innerWidth)
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [vw])

  // know when the reader is at the end, and fetch the game a little before that
  useEffect(() => {
    const el = end.current
    if (!el) return
    const prefetch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setWarm(true)
        import("@/components/village/village-experience")
        import("@/components/village/village-scene")
        prefetch.disconnect()
      },
      { rootMargin: "1200px 0px" },
    )
    const watch = new IntersectionObserver(
      ([entry]) => {
        state.current.atEnd = entry.isIntersecting
        setAtEnd(entry.isIntersecting)
        if (!entry.isIntersecting && state.current.phase === "closed") lift.set(0)
      },
      { threshold: 0.5 },
    )
    prefetch.observe(el)
    watch.observe(el)
    return () => {
      prefetch.disconnect()
      watch.disconnect()
    }
  }, [lift])

  // pulling past the end of the page: wheel and trackpad, or a swipe on touch screens
  useEffect(() => {
    let lastWheel = 0
    let armed = false
    let idle = 0
    let touchY: number | null = null
    const canPull = () => state.current.phase === "closed" && state.current.atEnd && atPageBottom()

    const onWheel = (e: WheelEvent) => {
      const now = performance.now()
      const gap = now - lastWheel
      lastWheel = now
      if (!canPull()) {
        armed = false
        return
      }
      // the momentum of the scroll that reached the bottom shouldn't launch the game, so wait for a fresh gesture
      if (gap > 160) armed = true
      if (!armed) return
      source.current = "wheel"
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const next = Math.max(0, lift.get() + dy * 0.45)
      lift.stop()
      lift.set(next)
      window.clearTimeout(idle)
      if (next >= PULL) launch()
      else idle = window.setTimeout(springBack, 240)
    }
    const onTouchStart = (e: TouchEvent) => {
      const onBar = (e.target as Element | null)?.closest?.("[data-village-bar]")
      touchY = canPull() && !onBar ? e.touches[0].clientY : null
    }
    const onTouchMove = (e: TouchEvent) => {
      if (touchY === null) return
      source.current = "drag"
      lift.stop()
      lift.set(Math.max(0, (touchY - e.touches[0].clientY) * 0.9))
    }
    const onTouchEnd = () => {
      if (touchY === null) return
      touchY = null
      if (lift.get() >= PULL * 0.6) launch()
      else springBack()
    }
    window.addEventListener("wheel", onWheel, { passive: true })
    window.addEventListener("touchstart", onTouchStart, { passive: true })
    window.addEventListener("touchmove", onTouchMove, { passive: true })
    window.addEventListener("touchend", onTouchEnd)
    window.addEventListener("touchcancel", onTouchEnd)
    return () => {
      window.clearTimeout(idle)
      window.removeEventListener("wheel", onWheel)
      window.removeEventListener("touchstart", onTouchStart)
      window.removeEventListener("touchmove", onTouchMove)
      window.removeEventListener("touchend", onTouchEnd)
      window.removeEventListener("touchcancel", onTouchEnd)
    }
  }, [launch, lift, springBack])

  // "#village" links open the game
  useEffect(() => {
    const check = () => {
      if (window.location.hash === "#village") launch()
    }
    check()
    window.addEventListener("hashchange", check)
    return () => window.removeEventListener("hashchange", check)
  }, [launch])

  // the page behind doesn't scroll while the game is up
  const locked = phase !== "closed"
  useEffect(() => {
    if (!locked) return
    const html = document.documentElement
    const previous = html.style.overflow
    html.style.overflow = "hidden"
    return () => {
      html.style.overflow = previous
    }
  }, [locked])

  // dragging the bar itself, with a mouse or a finger; a plain click or tap launches too
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (state.current.phase !== "closed" || e.button !== 0) return
    drag.current = { y: e.clientY, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dy = d.y - e.clientY
    if (Math.abs(dy) > 5) d.moved = true
    if (!d.moved) return
    source.current = "drag"
    lift.stop()
    lift.set(Math.max(0, dy))
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved || lift.get() >= PULL * 0.6) launch()
    else springBack()
  }
  // with a mouse, the card rises a little on hover, to show it can be pulled
  const onPointerEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || state.current.phase !== "closed" || drag.current || prefersReducedMotion()) return
    source.current = "drag"
    animate(lift, 10, SPRING_BACK)
  }
  const onPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && !drag.current) springBack()
  }

  const shown = atEnd || phase !== "closed"
  const playing = phase === "opening" || phase === "open"
  const closed = phase === "closed"

  return (
    <>
      {/* room for the bar at the very end of the page */}
      <div ref={end} aria-hidden data-village-end className="h-[124px]" />

      <motion.div
        initial={false}
        animate={{ y: shown ? 0 : PEEK + 90 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        style={{
          height: phase === "open" ? "100svh" : height,
          left: phase === "open" ? 0 : side,
          right: phase === "open" ? 0 : side,
          bottom: phase === "open" ? 0 : bottom,
          borderRadius: phase === "open" ? 0 : radius,
        }}
        inert={!shown}
        role={closed ? undefined : "dialog"}
        aria-modal={closed ? undefined : true}
        aria-label="Konahapuram, my work as a 3D village"
        className="fixed z-50 overflow-clip bg-[radial-gradient(120%_160%_at_85%_0%,#4d6b5c_0%,#1c2521_65%)] text-white shadow-[0_22px_60px_-14px_rgba(0,0,0,0.45)] ring-1 ring-black/10 dark:ring-white/10"
      >
        {/* a still of the village, sized to the bar, so it opens up as the bar is pulled */}
        {warm && (
          <>
            <div aria-hidden className="absolute inset-0 bg-cover bg-[center_45%] dark:hidden" style={{ backgroundImage: "url(/village/preview-day.jpg)" }} />
            <div
              aria-hidden
              className="absolute inset-0 hidden bg-cover bg-[center_45%] dark:block"
              style={{ backgroundImage: "url(/village/preview-night.jpg)" }}
            />
          </>
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-black/10" />

        {/* the bar */}
        <div
          data-village-bar
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          className={`relative transition-opacity duration-200 ${closed ? "cursor-grab touch-none active:cursor-grabbing" : "pointer-events-none opacity-0"}`}
        >
          <span aria-hidden className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-white/50" />
          <div className="flex h-[92px] items-center justify-between gap-4 pl-5 pr-4 sm:pl-7 sm:pr-5">
            <div className="min-w-0 select-none">
              <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-white/65">
                <span className="h-1.5 w-1.5 rounded-full bg-[#7ee2a8] shadow-[0_0_8px_#7ee2a8]" aria-hidden />
                Play
              </p>
              <p className="font-editorial mt-1 text-[22px] leading-none tracking-[-0.01em] sm:text-[24px]">Konahapuram</p>
              <p className="mt-1.5 truncate text-[13px] text-white/80">
                {hint ?? (
                  <>
                    Walk through my work as a small 3D village<span className="hidden sm:inline">, with a guide to show you around</span>.
                  </>
                )}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-4">
              <span className="hidden select-none text-[13px] text-white/75 md:inline">Scroll or pull up</span>
              <button
                type="button"
                onClick={launch}
                aria-label="Enter the village"
                className="relative flex h-[60px] w-[60px] items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <svg className="absolute inset-0 -rotate-90" viewBox="0 0 60 60" aria-hidden>
                  <circle cx="30" cy="30" r="27" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
                  <motion.circle
                    cx="30"
                    cy="30"
                    r="27"
                    fill="none"
                    stroke="white"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeDasharray={RING}
                    style={{ strokeDashoffset: ringOffset }}
                  />
                </svg>
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#141414] shadow-[0_6px_18px_rgba(0,0,0,0.3)] transition-transform hover:scale-105">
                  <motion.span
                    className="flex"
                    animate={closed ? { y: [0, -3, 0] } : { y: 0 }}
                    transition={{ duration: 1.6, repeat: closed ? Infinity : 0, ease: "easeInOut" }}
                  >
                    <ArrowUp className="h-5 w-5" strokeWidth={2.25} />
                  </motion.span>
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* only while the scene is really loading */}
        {booted && !ready && !closed && (
          <>
            <div className="absolute inset-0 flex items-center justify-center" role="status" aria-live="polite">
              <span className="inline-flex items-center gap-3 rounded-full bg-black/45 px-4 py-2 text-[13px] backdrop-blur-md">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden />
                Loading the village…
              </span>
            </div>
            <button
              type="button"
              onClick={close}
              className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[13px] backdrop-blur-md hover:bg-black/60"
            >
              <X className="h-3.5 w-3.5" /> Close
            </button>
          </>
        )}

        {/* the game: mounted on first launch, then kept (paused) so opening it again is instant */}
        {booted && (
          <div
            className={`absolute inset-x-0 top-0 h-[100svh] transition-opacity duration-500 ${
              ready && !closed ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            <VillageExperience onClose={close} onReady={onReady} active={playing} />
          </div>
        )}
      </motion.div>
    </>
  )
}
