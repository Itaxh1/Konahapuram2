"use client"

import { useEffect, useRef, useState, type CSSProperties } from "react"
import { AnimatePresence, motion } from "framer-motion"
import {
  Award,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GraduationCap,
  Globe,
  Hammer,
  Landmark,
  Mic,
  Plus,
  Rocket,
  Server,
  Sprout,
  Store,
  Video,
  X,
  type LucideIcon,
} from "lucide-react"
import { DESTINATIONS, GUIDE_NAME } from "./tour"
import { LOCATIONS } from "./locations"

const ORDER = [
  "konohaVillage",
  "hiringbae",
  "omi",
  "atigercub",
  "agrosperity",
  "oregonState",
  "projects",
  "skills",
  "education",
  "certifications",
] as const

const ICONS: Record<string, { icon: LucideIcon; tint: string }> = {
  konohaVillage: { icon: Landmark, tint: "#a78bfa" },
  hiringbae: { icon: Rocket, tint: "#8b5cf6" },
  omi: { icon: Mic, tint: "#3b82f6" },
  atigercub: { icon: Server, tint: "#f97316" },
  agrosperity: { icon: Sprout, tint: "#65a30d" },
  oregonState: { icon: Globe, tint: "#94a3b8" },
  projects: { icon: Store, tint: "#f59e0b" },
  skills: { icon: Hammer, tint: "#14b8a6" },
  education: { icon: GraduationCap, tint: "#0ea5e9" },
  certifications: { icon: Award, tint: "#eab308" },
}

const NAMES = Object.fromEntries(LOCATIONS.map((l) => [l.id, l.name])) as Record<string, string>
const BLURBS = DESTINATIONS as Record<string, { blurb: string }>

export const PHONE_PLACES = ORDER.map((id) => ({
  id,
  name: NAMES[id],
  blurb: BLURBS[id].blurb,
}))

/** Height of the phone; its width follows the iPhone 17 Pro's proportions (71.9 × 150 mm). */
export const PHONE_HEIGHT = "min(640px, calc(100svh - 84px))"
export const PHONE_WIDTH = `calc(${PHONE_HEIGHT} * 0.4793)`

// Deep Blue anodised aluminium, lit from the top left
const FRAME = "linear-gradient(140deg, #5d6f8c 0%, #2c3a52 18%, #1d2840 38%, #42536f 52%, #1b253a 70%, #2f3d57 86%, #55678a 100%)"

function FoxMask({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <path d="M9 7l6.5 8h9L31 7l-.6 13.5C30 28 25.5 33 20 35c-5.5-2-10-7-10.4-14.5z" fill="#fbf8f1" />
      <path d="M11 9.5l3.6 5.2M29 9.5l-3.6 5.2" stroke="#d4482b" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M13.5 21.5l4.2 1.4M26.5 21.5l-4.2 1.4" stroke="#151515" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M13 26l3 .4M27 26l-3 .4" stroke="#d4482b" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="20" cy="29.5" r="1.4" fill="#151515" />
    </svg>
  )
}

function useClock() {
  const [time, setTime] = useState("9:41")
  useEffect(() => {
    const format = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    })
    const tick = () => setTime(format.format(new Date()).replace(/\s?[AP]M$/i, ""))
    tick()
    const id = window.setInterval(tick, 20_000)
    return () => window.clearInterval(id)
  }, [])
  return time
}

// iOS status bar glyphs, drawn to match the real ones
function CellBars() {
  return (
    <svg viewBox="0 0 18 12" className="h-[11px] w-[17px]" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 4.7} y={9 - i * 2.6} width="3.2" height={3 + i * 2.6} rx="0.9" fill="currentColor" />
      ))}
    </svg>
  )
}
function WifiGlyph() {
  return (
    <svg viewBox="0 0 16 12" className="h-[11px] w-[15px]" aria-hidden>
      <path d="M8 11.2l2.3-2.6a3.4 3.4 0 00-4.6 0z" fill="currentColor" />
      <path d="M3.9 6.6a6 6 0 018.2 0l1.4-1.6a8.2 8.2 0 00-11 0z" fill="currentColor" />
      <path d="M1.1 3.5a10.2 10.2 0 0113.8 0L16.3 1.9a12.4 12.4 0 00-16.6 0z" fill="currentColor" />
    </svg>
  )
}
function BatteryGlyph() {
  return (
    <svg viewBox="0 0 27 13" className="h-[12px] w-[25px]" aria-hidden>
      <rect x="0.6" y="0.6" width="22.8" height="11.8" rx="3.6" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1.1" />
      <rect x="2.2" y="2.2" width="16.4" height="8.6" rx="2.2" fill="currentColor" />
      <path d="M25 4.4v4.2c.9-.3 1.5-1.1 1.5-2.1s-.6-1.8-1.5-2.1z" fill="currentColor" fillOpacity="0.45" />
    </svg>
  )
}

/** Hana's grey message bubble, with the tail on the last one in a run. */
function Bubble({ children, tail = false, mine = false }: { children: React.ReactNode; tail?: boolean; mine?: boolean }) {
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <p
        className={`relative max-w-[82%] rounded-[18px] px-3 py-[7px] text-[13.5px] leading-[1.3] ${
          mine ? "bg-[#0a84ff] text-white" : "bg-[#26252a] text-[#f2f2f7]"
        } ${tail ? (mine ? "rounded-br-[5px]" : "rounded-bl-[5px]") : ""}`}
      >
        {children}
      </p>
    </div>
  )
}

type Props = {
  /** Shown and taking the keyboard (↑ ↓ Enter Esc). */
  open: boolean
  /** On desktop the phone rests lowered at the bottom right, showing just Hana's header, and pops up when needed. */
  docked: boolean
  index: number
  nearGuide: boolean
  /** The place Hana is walking you to, if any. */
  trip: string | null
  onIndex: (index: number) => void
  onChoose: (id: string) => void
  onOpen: () => void
  onClose: () => void
}

/**
 * An iPhone 17 Pro with a Messages conversation with Hana, the guide. Pick a place and she walks you there.
 * Docked on desktop; on phones it slides up when you call her.
 */
export function GuidePhone({ open, docked, index, nearGuide, trip, onIndex, onChoose, onOpen, onClose }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const time = useClock()
  const visible = open || docked

  // keep the chosen place in view by scrolling the conversation only; scrollIntoView would also scroll
  // every container above it, which shifted the whole game up while the phone slid in
  useEffect(() => {
    if (!open) return
    const box = thread.current
    const item = list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)
    if (!box || !item) return
    const top = item.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    const bottom = top + item.offsetHeight
    if (top < box.scrollTop + 8) box.scrollTo({ top: top - 8 })
    else if (bottom > box.scrollTop + box.clientHeight - 8) box.scrollTo({ top: bottom - box.clientHeight + 8 })
  }, [open, index])

  useEffect(() => {
    const el = thread.current
    if (el && trip) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" })
  }, [trip])

  const shell: CSSProperties = { height: PHONE_HEIGHT, width: PHONE_WIDTH }
  const placeholder = docked ? "↑ ↓ choose · Enter go · Esc close" : "iMessage"
  const lowered = docked && !open

  return (
    <div className={`pointer-events-none absolute z-30 ${docked ? "bottom-0 right-6" : "inset-x-0 bottom-3 flex justify-center"}`}>
      <AnimatePresence>
        {visible && (
          <motion.div
            key={docked ? "docked" : "sheet"}
            initial={docked ? { y: "100%" } : { y: "115%", rotate: 4 }}
            // lowered, only the status bar and Hana's header show above the bottom edge
            animate={docked ? { y: open ? "-2.6%" : "75.5%", rotate: 0 } : { y: 0, rotate: 0 }}
            whileHover={lowered ? { y: "72.5%" } : undefined}
            exit={docked ? { y: "100%" } : { y: "115%", rotate: 4 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            className="pointer-events-auto relative"
            role="dialog"
            aria-label={`Messages with ${GUIDE_NAME}, your guide`}
          >
            <AnimatePresence>
            {open && (
              <motion.button
                type="button"
                onClick={onClose}
                aria-label={`Close ${GUIDE_NAME}'s messages`}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.15 }}
                className="absolute -top-12 right-1 z-20 inline-flex h-9 items-center gap-1.5 rounded-full bg-black/60 pl-2.5 pr-3.5 text-[13px] font-medium text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md hover:bg-black/75"
              >
                <X className="h-4 w-4" />
                Close
              </motion.button>
            )}
          </AnimatePresence>
          {lowered && (
            <button
              type="button"
              onClick={onOpen}
              aria-label={`Open ${GUIDE_NAME}'s messages`}
              title={`Message ${GUIDE_NAME} (Q)`}
              className="group absolute inset-0 z-10 cursor-pointer rounded-t-[17%] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              <span className="absolute -top-10 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-black/55 px-3 py-1.5 text-[12px] font-medium text-white opacity-0 shadow-lg ring-1 ring-white/15 backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <ChevronUp className="h-3.5 w-3.5" /> Message {GUIDE_NAME}
                <span className="ml-0.5 rounded bg-white/20 px-1 text-[10.5px]">Q</span>
              </span>
            </button>
          )}
          <div style={shell} className="relative">
              {/* side buttons: Action button and volume on the left; side button and Camera Control on the right */}
              {[
                { side: "left", top: "17%", h: "4.6%" },
                { side: "left", top: "25%", h: "7.6%" },
                { side: "left", top: "34.5%", h: "7.6%" },
                { side: "right", top: "26.5%", h: "11.5%" },
                { side: "right", top: "52%", h: "6.4%", camera: true },
              ].map((b) => (
                <span
                  key={b.top + b.side}
                  aria-hidden
                  className={`absolute w-[3px] ${b.side === "left" ? "-left-[2.5px] rounded-l-[2px]" : "-right-[2.5px] rounded-r-[2px]"}`}
                  style={{
                    top: b.top,
                    height: b.h,
                    background: b.camera ? "linear-gradient(180deg,#3a4458,#151b27 50%,#3a4458)" : FRAME,
                    boxShadow: "inset 0 0 0 0.5px rgba(255,255,255,0.18)",
                  }}
                />
              ))}

              {/* the aluminium frame */}
              <div
                className="absolute inset-0 shadow-[0_40px_80px_-24px_rgba(0,0,0,0.75),0_0_0_0.5px_rgba(0,0,0,0.6)]"
                style={{ borderRadius: "17% / 8.15%", background: FRAME }}
              >
                <span
                  aria-hidden
                  className="absolute inset-[1px] opacity-70"
                  style={{
                    borderRadius: "16.8% / 8.05%",
                    boxShadow: "inset 0 1px 0.5px rgba(255,255,255,0.35), inset 0 -1px 0.5px rgba(0,0,0,0.5)",
                  }}
                />
                {/* black border around the screen */}
                <div className="absolute inset-[3.5px] bg-black" style={{ borderRadius: "15.8% / 7.6%" }}>
                  {/* the screen */}
                  <div
                    className={`absolute inset-[5px] flex flex-col overflow-hidden bg-black text-white transition-[filter] duration-300 ${
                      docked && !open ? "brightness-[0.92]" : ""
                    }`}
                    style={{ borderRadius: "14.2% / 6.85%" }}
                  >
                    {/* status bar, around the Dynamic Island */}
                    <div className="relative flex h-[46px] shrink-0 items-center justify-between px-[22px] pt-[3px] text-[14px] font-semibold tracking-[-0.01em]">
                      <span className="w-[54px] text-center tabular-nums">{time}</span>
                      <span
                        aria-hidden
                        className="absolute left-1/2 top-[10px] flex h-[27px] w-[31%] -translate-x-1/2 items-center justify-end rounded-full bg-black pr-[9px] ring-1 ring-white/[0.04]"
                      >
                        <span className="h-[9px] w-[9px] rounded-full bg-[radial-gradient(circle_at_35%_35%,#2b3a5c_0%,#0d1220_60%,#05070c_100%)] ring-1 ring-[#1b2236]" />
                      </span>
                      <span className="flex items-center gap-[5px]" aria-hidden>
                        <CellBars />
                        <WifiGlyph />
                        <BatteryGlyph />
                      </span>
                    </div>

                    {/* Messages navigation bar */}
                    <div className="relative shrink-0 border-b border-white/[0.08] bg-[#121214]/90 pb-2 pt-1 backdrop-blur-xl">
                      <button
                        type="button"
                        onClick={onClose}
                        aria-label={docked ? "Done" : "Close"}
                        className="absolute left-1.5 top-[14px] flex items-center text-[#0a84ff]"
                      >
                        <ChevronLeft className="h-[26px] w-[26px]" strokeWidth={2.4} />
                        <span className="-ml-1 flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-[#0a84ff] px-1.5 text-[11px] font-semibold text-white">
                          {PHONE_PLACES.length}
                        </span>
                      </button>
                      <span aria-hidden className="absolute right-3.5 top-[17px] text-[#0a84ff]">
                        <Video className="h-[21px] w-[21px]" strokeWidth={2} />
                      </span>
                      <div className="flex flex-col items-center">
                        <span className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-[linear-gradient(160deg,#3c7479,#244a4e)] shadow-[inset_0_1px_0_rgba(255,255,255,0.15)]">
                          <FoxMask className="h-[30px] w-[30px]" />
                        </span>
                        <span className="mt-1 flex items-center text-[11.5px] text-white/90">
                          {GUIDE_NAME}
                          <ChevronRight className="h-3 w-3 text-white/45" strokeWidth={2.4} />
                        </span>
                      </div>
                    </div>

                    {/* the conversation */}
                    <div ref={thread} className="min-h-0 flex-1 space-y-[3px] overflow-y-auto px-3 pb-3 pt-3 [scrollbar-width:none]">
                      <p className="pb-2 text-center text-[10.5px] font-medium text-white/40">
                        iMessage
                        <br />
                        <span className="font-normal">Today {time}</span>
                      </p>
                      <Bubble>{nearGuide ? `Hi, I'm ${GUIDE_NAME}! 🦊` : `It's ${GUIDE_NAME}, your guide 🦊`}</Bubble>
                      <Bubble tail>Where to? Pick a place and I&apos;ll walk you there.</Bubble>

                      {/* the places, as a card in the thread */}
                      <div className="pt-1.5">
                        <ul ref={list} className="overflow-hidden rounded-[16px] bg-[#1c1c1e] ring-1 ring-white/[0.06]">
                          {PHONE_PLACES.map((place, i) => {
                            const { icon: Icon, tint } = ICONS[place.id]
                            const active = open && i === index
                            const going = trip === place.id
                            return (
                              <li key={place.id} data-index={i} className="border-t border-white/[0.07] first:border-t-0">
                                <button
                                  type="button"
                                  onMouseEnter={() => onIndex(i)}
                                  onFocus={() => onIndex(i)}
                                  onClick={() => onChoose(place.id)}
                                  className={`flex w-full items-center gap-2.5 px-2.5 py-[7px] text-left transition-colors ${
                                    active ? "bg-[#0a84ff]" : "hover:bg-white/[0.06]"
                                  }`}
                                >
                                  <span
                                    className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[8px]"
                                    style={{
                                      background: active ? "rgba(255,255,255,0.22)" : tint,
                                      color: "#fff",
                                    }}
                                  >
                                    <Icon className="h-[16px] w-[16px]" strokeWidth={2.2} />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13px] font-medium leading-tight">{place.name}</span>
                                    <span
                                      className={`block truncate text-[11px] leading-tight ${active ? "text-white/80" : "text-white/50"}`}
                                    >
                                      {going ? "On the way now" : place.blurb}
                                    </span>
                                  </span>
                                  <ChevronRight
                                    className={`h-3.5 w-3.5 shrink-0 ${active ? "text-white/80" : "text-white/25"}`}
                                    strokeWidth={2.4}
                                  />
                                </button>
                              </li>
                            )
                          })}
                        </ul>
                      </div>

                      {trip && (
                        <div className="space-y-[3px] pt-2">
                          <Bubble mine tail>
                            Take me to {NAMES[trip]}
                          </Bubble>
                          <p className="pr-1 text-right text-[10px] text-white/40">Delivered</p>
                          <Bubble tail>Follow me! 🏮</Bubble>
                        </div>
                      )}
                    </div>

                    {/* message field, and the home indicator */}
                    <div className="shrink-0 bg-black px-2.5 pb-2 pt-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden
                          className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#26252a] text-white/70"
                        >
                          <Plus className="h-[17px] w-[17px]" strokeWidth={2.4} />
                        </span>
                        <span className="flex h-[32px] min-w-0 flex-1 items-center justify-between rounded-full border border-white/[0.14] pl-3 pr-2 text-[12px] text-white/40">
                          <span className="truncate">{placeholder}</span>
                          <Mic className="h-[15px] w-[15px] shrink-0 text-white/40" aria-hidden />
                        </span>
                      </div>
                      <div aria-hidden className="mx-auto mt-2.5 h-[4px] w-[36%] rounded-full bg-white/90" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
