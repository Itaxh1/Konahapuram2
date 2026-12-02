"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowLeft, FastForward, Moon, Smartphone, Square, Sun, X } from "lucide-react"
import { useMobile } from "@/hooks/use-mobile"
import { LOCATION_INFO, LOCATIONS } from "./locations"
import { NPCS } from "./npcs"
import { GuidePhone, PHONE_PLACES, PHONE_WIDTH } from "./phone"
import { TouchControls } from "./touch-controls"
import { VillagerDialogue } from "./dialogue"
import { GUIDE_NAME, getTourSnapshot, skipTour, startTour, stopTour, subscribeTour } from "./tour"
import { agentMode, createVillageApi, findPlace, registerWebMcpTools } from "./agent"

const VillageScene = dynamic(() => import("./village-scene"), { ssr: false, loading: () => null })

type Info = { title: string; description: string; skills: string[] }
const INFO = LOCATION_INFO as Record<string, Info>
const NAMES = Object.fromEntries(LOCATIONS.map((l) => [l.id, l.name])) as Record<string, string>
const VILLAGERS = NPCS as Record<string, { name: string; title: string }>

const KEYS: Array<[string[], string]> = [
  [["W", "↑"], "Walk"],
  [["S", "↓"], "Back"],
  [["A", "D"], "Turn"],
  [["Shift"], "Run"],
  [["Space"], "Jump"],
  [["E"], "Talk"],
  [["Q"], "Call Hana"],
  [["Drag"], "Look"],
]

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-[5px] border border-white/25 bg-white/15 px-1.5 font-sans text-[11px] font-medium text-white shadow-[0_1px_0_rgba(255,255,255,0.15)_inset]">
      {children}
    </kbd>
  )
}

function KeyGuide({ panel }: { panel: string }) {
  return (
    <div className={`pointer-events-none absolute bottom-4 left-4 z-10 hidden rounded-xl px-3 py-2.5 backdrop-blur-md md:block ${panel}`}>
      <ul className="grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-1.5">
        {KEYS.map(([keys, label]) => (
          <li key={label} className="contents">
            <span className="flex gap-1">
              {keys.map((k) => (
                <Key key={k}>{k}</Key>
              ))}
            </span>
            <span className="text-[12px] text-white/85">{label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Loading({ isDayMode }: { isDayMode: boolean }) {
  return (
    <div
      className={`absolute inset-0 z-20 flex items-center justify-center ${isDayMode ? "bg-[#cfdbe2]" : "bg-[#070b18]"}`}
      role="status"
      aria-live="polite"
    >
      <div className={`flex items-center gap-3 text-[13px] ${isDayMode ? "text-[#3d3d38]" : "text-white/80"}`}>
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden />
        Loading the village…
      </div>
    </div>
  )
}

function Fallback({ onSelect }: { onSelect: (id: string) => void }) {
  return (
    <div className="absolute inset-0 overflow-auto bg-[#f7f7f4] p-6 pb-56 text-[#181818]">
      <p className="mb-4 text-sm text-[#6b6b64]">The 3D view couldn&apos;t start on this device, so here is the village as a list.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {LOCATIONS.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelect(l.id)}
            className="rounded-lg border border-[#e3e3dc] bg-white p-4 text-left hover:border-[#c9c9c0]"
          >
            <p className="font-medium">{INFO[l.id]?.title ?? l.name}</p>
            <p className="mt-1 line-clamp-2 text-sm text-[#6b6b64]">{INFO[l.id]?.description.split("\n")[0]}</p>
          </button>
        ))}
      </div>
    </div>
  )
}

type Props = {
  /** Show a Close button that calls this, instead of the Back link. */
  onClose?: () => void
  /** Called once the scene has really loaded. */
  onReady?: () => void
  /** When false the scene pauses and stops listening to the keyboard. */
  active?: boolean
}

export default function VillageExperience({ onClose, onReady: onReadyProp, active = true }: Props) {
  const isMobile = useMobile()
  const [isDayMode, setIsDayMode] = useState(true)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [near, setNear] = useState<string | null>(null)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const [phoneIndex, setPhoneIndex] = useState(0)
  const [talkId, setTalkId] = useState<string | null>(null)
  const [fading, setFading] = useState(false)
  const tourState = useSyncExternalStore(subscribeTour, getTourSnapshot, getTourSnapshot)
  const touring = tourState.status === "leading"
  const timers = useRef<number[]>([])
  // agent mode is read after mounting, so the server and the first render agree
  const [agent, setAgent] = useState(false)
  const [visited, setVisited] = useState<string[]>([])
  useEffect(() => setAgent(agentMode()), [])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }, [])

  const talkTo = useCallback((id: string | null) => {
    if (id && VILLAGERS[id]) setTalkId(id)
  }, [])
  const openPhone = useCallback(() => {
    setTalkId(null)
    setPhoneOpen(true)
  }, [])
  const closePhone = useCallback(() => setPhoneOpen(false), [])
  const closeTalk = useCallback(() => setTalkId(null), [])

  // pick a place on the phone: Hana walks you there (an agent arrives at once)
  const go = useCallback(
    (id: string, instant: boolean) => {
      setPhoneOpen(false)
      if (!startTour(id)) talkTo(id)
      else if (instant) skipTour()
    },
    [talkTo],
  )
  const choose = useCallback((id: string) => go(id, agent), [go, agent])

  // skipping fades to black, jumps to the end of the route, and fades back
  const skip = useCallback(() => {
    if (fading) return
    setFading(true)
    later(() => skipTour(), 260)
    later(() => setFading(false), 620)
  }, [fading, later])

  // E next to Hana opens the phone; E at a building talks to its villager
  const interact = useCallback(
    (id: string | null) => {
      if (id === "guide") openPhone()
      else talkTo(id)
    },
    [openPhone, talkTo],
  )
  // when Hana brings you somewhere, the villager there starts talking
  const arrive = useCallback((id: string) => later(() => talkTo(id), 350), [later, talkTo])

  // keys for the phone, and Q to call Hana from anywhere
  useEffect(() => {
    if (!active || failed) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return
      if (phoneOpen) {
        if (e.code === "ArrowDown" || e.code === "KeyS") {
          e.preventDefault()
          setPhoneIndex((i) => (i + 1) % PHONE_PLACES.length)
        } else if (e.code === "ArrowUp" || e.code === "KeyW") {
          e.preventDefault()
          setPhoneIndex((i) => (i - 1 + PHONE_PLACES.length) % PHONE_PLACES.length)
        } else if (e.code === "Enter" && !e.repeat) {
          e.preventDefault()
          choose(PHONE_PLACES[phoneIndex].id)
        } else if (e.code === "Escape" || (e.code === "KeyQ" && !e.repeat)) {
          closePhone()
        }
        return
      }
      if (e.code === "KeyQ" && !e.repeat && !talkId) openPhone()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, failed, phoneOpen, phoneIndex, talkId, choose, closePhone, openPhone])

  const readyProp = useRef(onReadyProp)
  readyProp.current = onReadyProp
  const onReady = useCallback(() => {
    setReady(true)
    readyProp.current?.()
  }, [])
  const onError = useCallback(() => setFailed(true), [])

  // every villager you've heard, for the agent API's goal of hearing them all
  useEffect(() => {
    if (talkId) setVisited((v) => (v.includes(talkId) ? v : [...v, talkId]))
  }, [talkId])

  // what the agent API reads, fresh on every call
  const live = useRef({ ready, failed, talkId, visited, isDayMode, tourState, go, talkTo })
  live.current = { ready, failed, talkId, visited, isDayMode, tourState, go, talkTo }

  // window.konahapuram and the WebMCP tools, while the village is open and playing
  useEffect(() => {
    if (!active) return
    const api = createVillageApi({
      ready: () => live.current.ready,
      failed: () => live.current.failed,
      talking: () => live.current.talkId,
      walkingTo: () => (live.current.tourState.status === "leading" ? live.current.tourState.target : null),
      visited: () => live.current.visited,
      isDay: () => live.current.isDayMode,
      go: (id, instant) => live.current.go(id, instant),
      talk: (id) => {
        setPhoneOpen(false)
        live.current.talkTo(id)
      },
      close: () => {
        setTalkId(null)
        setPhoneOpen(false)
      },
      setDay: setIsDayMode,
    })
    window.konahapuram = api
    const off = new AbortController()
    registerWebMcpTools(api, off.signal)
    return () => {
      off.abort()
      if (window.konahapuram === api) delete window.konahapuram
    }
  }, [active])

  // /village?place=omi takes you straight to a place once the village has loaded
  const linked = useRef(false)
  useEffect(() => {
    if (!ready || !active || linked.current) return
    linked.current = true
    const id = findPlace(new URLSearchParams(window.location.search).get("place"))
    if (id) later(() => go(id, true), 400)
    // an agent starts with Hana's list of places open
    else if (agent) setPhoneOpen(true)
  }, [ready, active, agent, go, later])

  const controls = !phoneOpen && !talkId
  // on desktop the phone stays docked at the right; the centred HUD sits in the space left of it
  const docked = !isMobile && !failed
  const stage = { right: docked ? `calc(${PHONE_WIDTH} + 2.25rem)` : 0 }
  const panel = isDayMode ? "bg-black/45" : "bg-white/[0.12] ring-1 ring-white/15"
  const chip = `rounded-full text-white backdrop-blur-md transition-colors ${
    isDayMode ? "bg-black/45 hover:bg-black/60" : "bg-white/[0.14] ring-1 ring-white/20 hover:bg-white/25"
  }`

  const prompt =
    ready && !touring && controls && near
      ? near === "guide"
        ? `Talk to ${GUIDE_NAME}`
        : VILLAGERS[near]
          ? `Talk to ${VILLAGERS[near].name}`
          : null
      : null

  return (
    <div className="relative h-full w-full overflow-clip bg-[#cfdbe2] dark:bg-[#070b18]">
      {failed ? (
        <Fallback onSelect={talkTo} />
      ) : (
        <VillageScene
          isDayMode={isDayMode}
          active={active}
          controls={controls}
          onSelectLocation={talkTo}
          onNear={setNear}
          onInteract={interact}
          onArrive={arrive}
          onReady={onReady}
          onError={onError}
        />
      )}

      {!ready && !failed && <Loading isDayMode={isDayMode} />}

      {/* read by screen readers, and by agents that read the page's accessibility tree */}
      <div className="sr-only">
        <p role="status" aria-live="polite">
          {touring && tourState.target
            ? `${GUIDE_NAME} is walking you to ${NAMES[tourState.target]}.`
            : talkId && VILLAGERS[talkId]
              ? `${VILLAGERS[talkId].name} at ${NAMES[talkId]} is telling you about it.`
              : ""}
        </p>
        <h2>For AI agents</h2>
        <p>
          Press the {GUIDE_NAME} button and choose a place: she walks you there, and the villager there tells you about that part of
          Ashwin&apos;s work. Browser agents can call window.konahapuram.help() instead, or the WebMCP tools list_places, go_to_place
          and talk_to_villager. Open /village?agent to skip the walking and the animations, or /village?place=hiringbae to start at a
          place.
        </p>
      </div>

      {/* fade for skipping to the end of a tour */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 z-40 bg-black transition-opacity duration-300 ${fading ? "opacity-100" : "opacity-0"}`}
      />

      {/* top bar */}
      <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          {onClose ? (
            <button type="button" onClick={onClose} className={`${chip} inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px]`}>
              <X className="h-3.5 w-3.5" /> Close
            </button>
          ) : (
            <Link href="/" className={`${chip} inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px]`}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Link>
          )}
          <span className={`${chip} hidden px-3 py-1.5 text-[13px] font-medium sm:inline`}>Konahapuram</span>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          {!failed && (
            <button
              type="button"
              onClick={phoneOpen ? closePhone : openPhone}
              className={`${chip} inline-flex items-center gap-1.5 py-1.5 pl-2.5 pr-3 text-[13px]`}
              aria-pressed={phoneOpen}
            >
              <Smartphone className="h-3.5 w-3.5" />
              {GUIDE_NAME}
              <span className="ml-0.5 hidden rounded bg-white/20 px-1 text-[10.5px] font-medium md:inline">Q</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsDayMode((d) => !d)}
            aria-label={isDayMode ? "Switch to night" : "Switch to day"}
            className={`${chip} inline-flex h-8 w-8 items-center justify-center`}
          >
            {isDayMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-0 z-20" style={stage}>
      {/* while Hana leads the way */}
      <AnimatePresence>
        {touring && tourState.target && (
          <motion.div
            key="tour"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto absolute left-1/2 top-14 z-10 -translate-x-1/2 sm:top-3"
          >
            <div className={`${chip} flex items-center gap-1 py-1 pl-3.5 pr-1 text-[13px] hover:bg-inherit`}>
              <span className="mr-1.5 whitespace-nowrap">
                {GUIDE_NAME} is taking you to <span className="font-semibold">{NAMES[tourState.target]}</span>
              </span>
              <button
                type="button"
                onClick={skip}
                className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[12px] font-medium hover:bg-white/30"
              >
                <FastForward className="h-3 w-3" /> Skip
              </button>
              <button
                type="button"
                onClick={() => stopTour()}
                aria-label="Stop the tour"
                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full hover:bg-white/20"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* "press E" prompt when standing next to Hana or a villager */}
      <AnimatePresence>
        {prompt && near && (
          <motion.div
            key={near}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className={`pointer-events-auto absolute left-1/2 z-10 -translate-x-1/2 ${isMobile ? "bottom-[178px]" : "bottom-6"}`}
          >
            <button
              type="button"
              onClick={() => interact(near)}
              className={`${chip} inline-flex items-center gap-2 whitespace-nowrap py-1.5 pl-1.5 pr-3.5 text-[13px]`}
            >
              <span className="hidden md:inline">
                <Key>E</Key>
              </span>
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] md:hidden">Tap</span>
              {prompt}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

        <div className="pointer-events-auto">
          <VillagerDialogue id={talkId} active={active} onClose={closeTalk} />
        </div>
      </div>

      {!failed && controls && <KeyGuide panel={panel} />}

      <GuidePhone
        open={phoneOpen}
        docked={docked}
        index={phoneIndex}
        nearGuide={near === "guide"}
        trip={touring ? tourState.target : null}
        onIndex={setPhoneIndex}
        onChoose={choose}
        onOpen={openPhone}
        onClose={closePhone}
      />

      {isMobile && active && !failed && controls && <TouchControls />}
    </div>
  )
}
