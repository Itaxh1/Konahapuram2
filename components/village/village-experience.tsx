"use client"

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import {
  ArrowLeft,
  DoorClosed,
  DoorOpen,
  Eye,
  FastForward,
  Footprints,
  Lock,
  Moon,
  Orbit,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react"
import { useMobile } from "@/hooks/use-mobile"
import { LOCATION_INFO, LOCATIONS } from "./locations"
import { NPCS } from "./npcs"
import { GuidePhone, PHONE_PLACES, PHONE_WIDTH } from "./phone"
import { TouchControls } from "./touch-controls"
import { VillagerDialogue } from "./dialogue"
import { DESTINATIONS, GUIDE_NAME, getTourSnapshot, skipTour, startTour, stopTour, subscribeTour } from "./tour"
import { agentMode, createVillageApi, findPlace, registerWebMcpTools } from "./agent"
import { ROOMS, enterRoom, getRoomSnapshot, leaveRoom, onAchieve, place, revealSecret, subscribeRoom } from "./interior-state"
import { SECRETS, SECRET_COUNT, secretMessage } from "./secrets"
import { isMuted, setAmbience, setMuted, sfx, subscribeSound } from "./sfx"
import {
  ARTS,
  ART_IDS,
  CAMP,
  cast,
  getArts,
  getServerArts,
  getServerVitals,
  getVitals,
  learn,
  onDowned,
  restore,
  slash,
  subscribeArts,
  subscribeVitals,
} from "./combat"

const VillageScene = dynamic(() => import("./village-scene"), {
  ssr: false,
  loading: () => null,
})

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
  [["F"], "Go in / out"],
  [["G"], "Bow"],
  [["R"], "Sword"],
  [["1", "2", "3"], "Ninja arts"],
  [["4"], "True Sight"],
  [["M"], "Sound"],
  [["Drag"], "Look"],
  [["H"], "Hide this"],
]

function SwordIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M20 4 9.5 14.5" />
      <path d="M7 12l5 5" />
      <path d="M8.5 15.5 4 20" />
    </svg>
  )
}

function ShurikenIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12 1.5 14 10l8.5 2-8.5 2-2 8.5-2-8.5L1.5 12 10 10z" />
      <circle cx="12" cy="12" r="1.6" fill="black" fillOpacity="0.45" />
    </svg>
  )
}
const ART_ICONS: Record<string, (p: { className?: string }) => React.ReactNode> = {
  shuriken: ShurikenIcon,
  orb: Orbit,
  palm: Zap,
  sight: Eye,
  step: Footprints,
}

function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-[5px] border border-white/25 bg-white/15 px-1.5 font-sans text-[11px] font-medium text-white shadow-[0_1px_0_rgba(255,255,255,0.15)_inset]">
      {children}
    </kbd>
  )
}

function KeyGuide({ panel }: { panel: string }) {
  // out of the way once you've had time to read it, so the view stays clear; H brings it back
  const [open, setOpen] = useState(true)
  useEffect(() => {
    // the countdown starts once you start playing, not while the village is still loading
    let timer: ReturnType<typeof setTimeout> | undefined
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest("input, textarea, [contenteditable]")) return
      if (e.code !== "KeyH") {
        if (!timer) timer = setTimeout(() => setOpen(false), 12000)
        return
      }
      if (e.repeat) return
      clearTimeout(timer)
      setOpen((o) => !o)
    }
    window.addEventListener("keydown", onKey)
    return () => {
      clearTimeout(timer)
      window.removeEventListener("keydown", onKey)
    }
  }, [])
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`absolute bottom-4 left-4 z-10 hidden items-center gap-2 rounded-xl px-2.5 py-2 text-[12px] text-white/85 backdrop-blur-md md:flex ${panel}`}
      >
        <Key>H</Key>
        Controls
      </button>
    )
  }
  return (
    <div className={`pointer-events-none absolute bottom-4 left-4 z-10 hidden rounded-xl px-3 py-2.5 backdrop-blur-md md:block ${panel}`}>
      {/* two columns, so the list stays short and clear of the arts bar above it */}
      <ul className="grid grid-cols-[auto_auto_auto_auto] items-center gap-x-3 gap-y-1.5">
        {KEYS.map(([keys, label], i) => (
          <li key={label} className="contents">
            <span className={`flex gap-1 ${i % 2 ? "pl-3" : ""}`}>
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
    <motion.div
      className="absolute inset-0 z-20 overflow-hidden bg-[#1a1410]"
      role="status"
      aria-live="polite"
      initial={false}
      exit={{ opacity: 0, transition: { duration: 0.8, ease: "easeOut" } }}
    >
      {/* key art: a traveller looking down on the village at golden hour */}
      <div
        aria-hidden
        className={`absolute inset-0 bg-cover bg-center ${isDayMode ? "" : "brightness-[0.55] saturate-[0.8]"}`}
        style={{ backgroundImage: "url(/village/keyart.jpg)" }}
      />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/15 to-transparent" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent" />
      <div className="absolute bottom-10 left-8 max-w-md text-white sm:bottom-14 sm:left-12">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.34em] text-white/70">A village of everything Ashwin has built</p>
        <h2 className="font-editorial mt-2 text-[44px] leading-none tracking-[0.04em] [text-shadow:0_2px_24px_rgba(0,0,0,0.6)] sm:text-[56px]">
          Konahapuram
        </h2>
        <div className="mt-5 flex items-center gap-3 text-[13px] text-white/85">
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
            aria-hidden
          />
          Loading the village…
        </div>
      </div>
    </motion.div>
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
  const { inside } = useSyncExternalStore(subscribeRoom, getRoomSnapshot, getRoomSnapshot)
  const [toast, setToast] = useState<{
    key: number
    title: string
    text: string
  } | null>(null)
  const [found, setFound] = useState<string[]>([])
  const muted = useSyncExternalStore(subscribeSound, isMuted, () => false)
  const arts = useSyncExternalStore(subscribeArts, getArts, getServerArts)
  const vitals = useSyncExternalStore(subscribeVitals, getVitals, getServerVitals)
  const dayFlips = useRef(0)
  const tourState = useSyncExternalStore(subscribeTour, getTourSnapshot, getTourSnapshot)
  const touring = tourState.status === "leading"
  const timers = useRef<number[]>([])
  // agent mode is read after mounting, so the server and the first render agree
  const [agent, setAgent] = useState(false)
  const [visited, setVisited] = useState<string[]>([])
  useEffect(() => setAgent(agentMode()), [])

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])
  // birds by day, crickets by night, quiet indoors (it waits for your first sound, never autoplays)
  useEffect(() => {
    setAmbience({
      day: isDayMode,
      inside: !!inside,
      on: active && ready && !failed,
    })
  }, [isDayMode, inside, active, ready, failed])
  useEffect(() => () => setAmbience({ day: true, inside: false, on: false }), [])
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

  // the same fade as skipping a tour: to black, do the jump, and back
  const travel = useCallback(
    (fn: () => void, sound = true) => {
      if (sound) sfx.whoosh()
      setFading(true)
      later(fn, 300)
      later(() => setFading(false), 760)
    },
    [later],
  )
  // every room you've been inside, for the achievement of seeing them all
  const roomsSeen = useRef(new Set<string>())
  const enter = useCallback(
    (id: string) => {
      if (!ROOMS[id as keyof typeof ROOMS] || getTourSnapshot().status === "leading") return
      setTalkId(null)
      travel(() => {
        sfx.door()
        enterRoom(id)
        roomsSeen.current.add(id)
        if (roomsSeen.current.size === Object.keys(ROOMS).length) later(() => findSecretRef.current("guest"), 1600)
      })
    },
    [travel, later],
  )
  const leave = useCallback(() => {
    setTalkId(null)
    travel(() => {
      sfx.door()
      leaveRoom()
    })
  }, [travel])

  // a secret: show what it says, count it, and let the scene react
  const toastTimer = useRef(0)
  const showToast = useCallback((title: string, text: string) => {
    window.clearTimeout(toastTimer.current)
    setToast({ key: Date.now(), title, text })
    toastTimer.current = window.setTimeout(() => setToast(null), 5200)
  }, [])
  const foundRef = useRef<string[]>([])
  const findSecret = useCallback(
    (id: string) => {
      const secret = SECRETS.find((x) => x.id === id) as (typeof SECRETS)[number] & {
        sound?: keyof typeof sfx
        achievement?: boolean
      }
      if (!secret) return
      // an achievement only counts once; an object can be played with again
      if (secret.achievement && foundRef.current.includes(id)) return
      const text = secretMessage(secret)
      revealSecret(secret)
      if (secret.sound && sfx[secret.sound]) (sfx[secret.sound] as () => void)()
      const next = foundRef.current.includes(id) ? foundRef.current : [...foundRef.current, id]
      if (next !== foundRef.current) sfx.chime()
      foundRef.current = next
      setFound(next)
      showToast(secret.achievement ? `Achievement · ${next.length} of ${SECRET_COUNT}` : `Secret ${next.length} of ${SECRET_COUNT}`, text)
    },
    [showToast],
  )
  const findSecretRef = useRef(findSecret)
  findSecretRef.current = findSecret
  // a scroll inside a building teaches you a ninja art, for good
  const readScroll = useCallback(
    (id: string) => {
      const art = ARTS[id as keyof typeof ARTS]
      if (!art) return
      const first = learn(id)
      if (first) sfx.gong()
      showToast(first ? `New art learned · ${art.name}` : art.name, art.how)
    },
    [showToast],
  )
  // pressing an art's key before you've found its scroll says where to look
  const tryArt = useCallback(
    (id: string) => {
      if (cast(id)) return
      const art = ARTS[id as keyof typeof ARTS]
      if (art && !getArts().learned.includes(id)) {
        const room = ROOMS[art.room as keyof typeof ROOMS]
        showToast(`${art.name} · not learned yet`, `Its scroll is inside ${room.title}. Go in (F) and read it (E).`)
      }
    },
    [showToast],
  )

  // the bandits knocked you down: you come to at the edge of their camp, rested
  useEffect(() => {
    const off = onDowned(() => {
      showToast(
        "Knocked down",
        "The bandits got the better of you. Catch your breath, then try again: when a blade glints red, step back, then strike after it misses.",
      )
      later(() => {
        setFading(true)
        later(() => {
          ;(place as { teleport: unknown }).teleport = {
            x: CAMP.x,
            z: CAMP.z - 24,
            heading: 0,
          }
          restore()
        }, 300)
        later(() => setFading(false), 760)
      }, 2300)
    })
    return () => {
      off()
    }
  }, [showToast, later])

  // jumping and bowing are noticed by the scene, and counted here
  useEffect(() => {
    const off = onAchieve((id: string) => findSecretRef.current(id))
    return () => {
      off()
    }
  }, [])

  // pick a place on the phone: Hana walks you there (an agent arrives at once).
  // From inside a building, you step out of the door first.
  const go = useCallback(
    (id: string, instant: boolean) => {
      setPhoneOpen(false)
      const setOff = () => {
        if (!startTour(id)) talkTo(id)
        else if (instant) skipTour()
      }
      if (getRoomSnapshot().inside) {
        if (instant) {
          leaveRoom()
          later(setOff, 150)
        } else {
          travel(() => leaveRoom())
          later(setOff, 900)
        }
        return
      }
      setOff()
    },
    [talkTo, later, travel],
  )
  const choose = useCallback((id: string) => go(id, agent), [go, agent])

  // skipping fades to black, jumps to the end of the route, and fades back
  const skip = useCallback(() => {
    if (fading) return
    sfx.whoosh()
    setFading(true)
    later(() => skipTour(), 300)
    later(() => setFading(false), 760)
  }, [fading, later])

  // E next to Hana opens the phone; E at a building talks to its villager; E by a secret finds it
  const interact = useCallback(
    (id: string | null) => {
      if (id === "guide") openPhone()
      else if (id === "door") leave()
      else if (id?.startsWith("secret:")) findSecret(id.slice(7))
      else if (id?.startsWith("scroll:")) readScroll(id.slice(7))
      else talkTo(id)
    },
    [openPhone, talkTo, leave, findSecret, readScroll],
  )
  // when Hana brings you somewhere, the villager there starts talking
  const arrive = useCallback((id: string) => later(() => talkTo(id), 350), [later, talkTo])

  const toggleDay = useCallback(() => {
    // in the dark of the iris: the switch rebuilds the village's lighting, a freeze nobody should see
    travel(() => setIsDayMode((d) => !d), false)
    dayFlips.current += 1
    if (dayFlips.current === 4) later(() => findSecretRef.current("owl"), 500)
  }, [later, travel])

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
      if (e.code === "KeyM" && !e.repeat) setMuted(!isMuted())
      if (!talkId && !e.repeat && e.code === "KeyR" && !getRoomSnapshot().inside) slash()
      if (!talkId && !e.repeat) {
        const art = {
          Digit1: "shuriken",
          Digit2: "orb",
          Digit3: "palm",
          Digit4: "sight",
        }[e.code]
        if (art) tryArt(art)
      }
      // F goes in and out of buildings; Esc leaves one
      if (!talkId && !e.repeat && getTourSnapshot().status !== "leading") {
        if (e.code === "KeyF") {
          if (getRoomSnapshot().inside) leave()
          else if (near && ROOMS[near as keyof typeof ROOMS]) enter(near)
        } else if (e.code === "Escape" && getRoomSnapshot().inside) leave()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, failed, phoneOpen, phoneIndex, talkId, near, choose, closePhone, openPhone, enter, leave, tryArt])

  // the Konami code: up up down down left right left right B A
  useEffect(() => {
    if (!active) return
    const code = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "KeyB", "KeyA"]
    let at = 0
    const onKey = (e: KeyboardEvent) => {
      at = e.code === code[at] ? at + 1 : e.code === code[0] ? 1 : 0
      if (at === code.length) {
        at = 0
        revealSecret({ id: "konami" })
        const next = foundRef.current.includes("konami") ? foundRef.current : [...foundRef.current, "konami"]
        if (next !== foundRef.current) sfx.chime()
        foundRef.current = next
        setFound(next)
        showToast(
          `Secret ${next.length} of ${SECRET_COUNT}`,
          "↑↑↓↓←→←→BA. The village celebrates. You clearly grew up with the right games.",
        )
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, showToast])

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
  // hear them all and the village sets off fireworks
  const celebrated = useRef(false)
  useEffect(() => {
    if (celebrated.current || !LOCATIONS.every((l) => visited.includes(l.id))) return
    celebrated.current = true
    later(() => {
      revealSecret({ id: "complete" })
      showToast(
        "You've heard every villager",
        "That's all of Ashwin's work. Say hi at ufoundashwin@gmail.com, and keep looking: there are secrets left.",
      )
    }, 1200)
  }, [visited, later, showToast])

  // what the agent API reads, fresh on every call
  const live = useRef({
    ready,
    failed,
    talkId,
    visited,
    isDayMode,
    tourState,
    go,
    talkTo,
    enter,
    leave,
  })
  live.current = {
    ready,
    failed,
    talkId,
    visited,
    isDayMode,
    tourState,
    go,
    talkTo,
    enter,
    leave,
  }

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
      enter: (id) => live.current.enter(id),
      leave: () => live.current.leave(),
      inside: () => getRoomSnapshot().inside,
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

  // a title card, the way games name a place as you arrive: once per place, until you go somewhere else
  const [card, setCard] = useState<{
    key: string
    title: string
    sub: string
  } | null>(null)
  const lastCard = useRef<string | null>(null)
  useEffect(() => {
    if (!ready || touring) return
    const zone = inside ? `in:${inside}` : near && NAMES[near] ? near : null
    if (!zone || zone === lastCard.current) return
    lastCard.current = zone
    const room = inside ? ROOMS[inside as keyof typeof ROOMS] : null
    const dest = (DESTINATIONS as Record<string, { blurb: string }>)[inside ?? near ?? ""]
    setCard({
      key: zone,
      title: room ? room.title : NAMES[near as string],
      sub: room ? "Inside" : (dest?.blurb ?? ""),
    })
    const t = window.setTimeout(() => setCard((c) => (c?.key === zone ? null : c)), 2800)
    return () => window.clearTimeout(t)
  }, [near, inside, ready, touring])

  const secretHere = near?.startsWith("secret:") ? SECRETS.find((x) => x.id === near.slice(7)) : null
  const prompt =
    ready && !touring && controls && near
      ? near === "guide"
        ? `Talk to ${GUIDE_NAME}`
        : near === "door"
          ? "Leave"
          : secretHere
            ? secretHere.label
            : near.startsWith("scroll:")
              ? arts.learned.includes(near.slice(7))
                ? "Read the scroll again"
                : "Read the scroll"
              : inside && near === inside
                ? `Read about ${ROOMS[inside as keyof typeof ROOMS].title}`
                : VILLAGERS[near]
                  ? `Talk to ${VILLAGERS[near].name}`
                  : null
      : null
  // at a building's door outside, you can also go in
  const canEnter = !inside && !!near && !!ROOMS[near as keyof typeof ROOMS] && ready && !touring && controls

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

      {/* fades away to reveal the finished village */}
      <AnimatePresence>{!ready && !failed && <Loading key="loading" isDayMode={isDayMode} />}</AnimatePresence>

      {/* read by screen readers, and by agents that read the page's accessibility tree */}
      <div className="sr-only">
        <p role="status" aria-live="polite">
          {touring && tourState.target
            ? `${GUIDE_NAME} is walking you to ${NAMES[tourState.target]}.`
            : inside
              ? `You're inside ${ROOMS[inside as keyof typeof ROOMS].title}. Press F or the Leave button to go back out.`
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

      {/* the iris: closes on you, the jump happens in the dark, and it opens again. Used for skipping a
          tour, going in and out of buildings, and switching between day and night. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
        <div
          className="absolute left-1/2 top-[54%] rounded-full motion-reduce:!transition-none"
          style={{
            width: fading ? 0 : "260vmax",
            height: fading ? 0 : "260vmax",
            transform: "translate(-50%, -50%)",
            boxShadow: "0 0 0 200vmax #050403, inset 0 0 6vmax 3vmax #050403",
            transition: fading
              ? "width 300ms cubic-bezier(0.6,0,0.85,0.4), height 300ms cubic-bezier(0.6,0,0.85,0.4)"
              : "width 520ms cubic-bezier(0.15,0.6,0.3,1), height 520ms cubic-bezier(0.15,0.6,0.3,1)",
          }}
        />
      </div>

      {/* True Sight: the world through red-tinted eyes */}
      <AnimatePresence>
        {arts.sight && !inside && (
          <motion.div
            key="sight"
            aria-hidden
            initial={{ opacity: 0, scaleY: 0.05 }}
            animate={{ opacity: 1, scaleY: 1 }}
            exit={{ opacity: 0, scaleY: 0.05 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-0 z-[5] mix-blend-multiply"
            style={{
              background: "radial-gradient(ellipse at 50% 50%, rgba(255,236,232,1) 35%, rgba(190,40,30,1) 80%, rgba(60,0,0,1) 100%)",
            }}
          />
        )}
      </AnimatePresence>

      {/* your health, while a fight is on */}
      <AnimatePresence>
        {ready && !failed && !inside && (vitals.combat || vitals.hp < vitals.max) && (
          <motion.div
            key="vitals"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="pointer-events-none absolute left-1/2 top-14 z-10 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 ring-1 ring-white/10 backdrop-blur-md"
            role="meter"
            aria-label="Health"
            aria-valuemin={0}
            aria-valuemax={vitals.max}
            aria-valuenow={vitals.hp}
          >
            {Array.from({ length: vitals.max }, (_, i) => (
              <span
                key={i}
                className={`h-2.5 w-5 rounded-sm transition-colors duration-300 ${i < vitals.hp ? "bg-red-500 shadow-[0_0_8px_rgba(255,60,40,0.7)]" : "bg-white/15"}`}
              />
            ))}
            {vitals.down && <span className="ml-1 text-[11.5px] font-medium text-white/80">down</span>}
          </motion.div>
        )}
      </AnimatePresence>

      {/* the ninja arts: learned ones light up; each locked one says where its scroll is */}
      {ready && !failed && controls && (
        <div className="pointer-events-auto absolute left-3 top-[42%] z-10 flex -translate-y-1/2 flex-col gap-2">
          {!inside && (
            <button
              type="button"
              onClick={() => slash()}
              title="Katana (R)"
              aria-label="Katana, key R"
              className="group relative flex h-11 w-11 items-center justify-center rounded-xl bg-black/50 text-slate-100 ring-1 ring-slate-200/40 backdrop-blur-md transition-all hover:bg-black/65 hover:ring-slate-200/70"
            >
              <SwordIcon className="h-5 w-5" />
              <span className="absolute -right-1 -top-1 rounded bg-white/90 px-1 text-[9.5px] font-bold leading-[14px] text-black">R</span>
              <span className="pointer-events-none absolute left-full ml-2 hidden whitespace-nowrap rounded-md bg-black/70 px-2 py-1 text-[11.5px] text-white group-hover:block">
                Katana
              </span>
            </button>
          )}
          {ART_IDS.map((id) => {
            const art = ARTS[id as keyof typeof ARTS]
            const known = arts.learned.includes(id)
            const Icon = ART_ICONS[id]
            const where = ROOMS[art.room as keyof typeof ROOMS].title
            const on = id === "sight" && arts.sight
            return (
              <button
                key={id}
                type="button"
                onClick={() => (id === "step" ? showToast(art.name, known ? art.how : `Its scroll is inside ${where}.`) : tryArt(id))}
                title={known ? `${art.name} (${art.key})` : `${art.name}: find its scroll inside ${where}`}
                aria-label={known ? `${art.name}, key ${art.key}` : `${art.name}, not learned: its scroll is inside ${where}`}
                className={`group relative flex h-11 w-11 items-center justify-center rounded-xl backdrop-blur-md transition-all ${
                  known
                    ? on
                      ? "bg-red-600/70 text-white ring-2 ring-red-300/80 shadow-[0_0_18px_rgba(255,60,40,0.6)]"
                      : "bg-black/50 text-amber-100 ring-1 ring-amber-200/40 hover:bg-black/65 hover:ring-amber-200/70"
                    : "bg-black/30 text-white/30 ring-1 ring-white/10"
                }`}
              >
                <Icon className="h-5 w-5" />
                {!known && <Lock className="absolute bottom-0.5 right-0.5 h-3 w-3 text-white/50" />}
                {known && art.key.length === 1 && (
                  <span className="absolute -right-1 -top-1 rounded bg-white/90 px-1 text-[9.5px] font-bold leading-[14px] text-black">
                    {art.key}
                  </span>
                )}
                <span className="pointer-events-none absolute left-full ml-2 hidden whitespace-nowrap rounded-md bg-black/70 px-2 py-1 text-[11.5px] text-white group-hover:block">
                  {known ? art.name : `${art.name} · scroll in ${where}`}
                </span>
              </button>
            )
          })}
        </div>
      )}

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
          {ready && !failed && (
            <span className={`${chip} inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] tabular-nums`} title="Secrets found">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              {found.length}/{SECRET_COUNT}
            </span>
          )}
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
            onClick={() => setMuted(!muted)}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            aria-pressed={!muted}
            title="Sound (M)"
            className={`${chip} inline-flex h-8 w-8 items-center justify-center`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={toggleDay}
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

        {/* inside a building: where you are, and the way out */}
        <AnimatePresence>
          {inside && !touring && (
            <motion.div
              key="inside"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.25 }}
              className="pointer-events-auto absolute left-1/2 top-14 z-10 -translate-x-1/2 sm:top-3"
            >
              <div className={`${chip} flex items-center gap-1 py-1 pl-3.5 pr-1 text-[13px] hover:bg-inherit`}>
                <span className="mr-1.5 whitespace-nowrap">
                  Inside <span className="font-semibold">{ROOMS[inside as keyof typeof ROOMS].title}</span>
                </span>
                <button
                  type="button"
                  onClick={leave}
                  className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[12px] font-medium hover:bg-white/30"
                >
                  <DoorOpen className="h-3 w-3" /> Leave
                  <span className="ml-0.5 hidden rounded bg-white/20 px-1 text-[10px] md:inline">F</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* the place you've just arrived at */}
        <AnimatePresence>
          {card && !toast && (
            <motion.div
              key={card.key}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none absolute left-1/2 top-[22%] z-10 -translate-x-1/2 text-center text-white"
              aria-hidden
            >
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.32em] text-white/75 [text-shadow:0_1px_8px_rgba(0,0,0,0.55)]">
                {card.sub}
              </p>
              <div className="mt-2 flex items-center justify-center gap-4">
                <motion.span
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.8, delay: 0.1 }}
                  className="h-px w-12 origin-right bg-gradient-to-l from-white/80 to-transparent"
                />
                <motion.h3
                  initial={{ letterSpacing: "0.02em" }}
                  animate={{ letterSpacing: "0.08em" }}
                  transition={{ duration: 2.4, ease: "easeOut" }}
                  className="font-editorial whitespace-nowrap text-[30px] leading-none [text-shadow:0_2px_18px_rgba(0,0,0,0.6)] sm:text-[38px]"
                >
                  {card.title}
                </motion.h3>
                <motion.span
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.8, delay: 0.1 }}
                  className="h-px w-12 origin-left bg-gradient-to-r from-white/80 to-transparent"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* a secret, found */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.key}
              initial={{ opacity: 0, y: -14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ type: "spring", stiffness: 320, damping: 26 }}
              className="pointer-events-none absolute left-1/2 top-28 z-20 w-[min(92vw,26rem)] -translate-x-1/2 sm:top-16"
              role="status"
            >
              <div className="rounded-2xl bg-[#14110d]/75 px-4 py-3 text-white shadow-[0_10px_40px_rgba(0,0,0,0.35)] ring-1 ring-amber-200/25 backdrop-blur-md">
                <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-amber-200/90">
                  <Sparkles className="h-3 w-3" /> {toast.title}
                </p>
                <p className="mt-1 text-[13.5px] leading-snug text-white/90">{toast.text}</p>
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
              className={`pointer-events-auto absolute left-1/2 z-10 flex -translate-x-1/2 ${isMobile ? "bottom-[178px]" : "bottom-6"}`}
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
              {canEnter && (
                <button
                  type="button"
                  onClick={() => enter(near)}
                  className={`${chip} ml-2 inline-flex items-center gap-2 whitespace-nowrap py-1.5 pl-1.5 pr-3.5 text-[13px]`}
                >
                  <span className="hidden md:inline">
                    <Key>F</Key>
                  </span>
                  <DoorClosed className="h-3.5 w-3.5 md:hidden" />
                  Go inside
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="pointer-events-auto">
          <VillagerDialogue id={talkId} active={active} onClose={closeTalk} />
        </div>
      </div>

      {!failed && controls && <KeyGuide panel={panel} />}

      {/* the phone comes with the village, not over the loading screen */}
      {(ready || failed) && (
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
      )}

      {isMobile && active && !failed && controls && <TouchControls />}
    </div>
  )
}
