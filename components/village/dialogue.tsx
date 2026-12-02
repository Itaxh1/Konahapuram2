"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowUpRight, ChevronLeft, X } from "lucide-react"
import { dialogueFor, talking } from "./npcs"
import { agentMode } from "./agent"

type Dialogue = {
  npc: { name: string; title: string; robe: string; sash: string }
  title: string
  lines: string[]
  skills: string[]
  site: { label: string; href: string } | null
}

const SPEED = 62 // characters a second

// no typewriter for people who ask for less motion, or for agents, who'd only wait for it
function prefersReducedMotion() {
  return typeof window !== "undefined" && (window.matchMedia("(prefers-reduced-motion: reduce)").matches || agentMode())
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-[5px] border border-white/25 bg-white/10 px-1.5 font-sans text-[10.5px] font-medium text-white/90">
      {children}
    </kbd>
  )
}

type Props = {
  /** The building whose villager is talking, or null when nobody is. */
  id: string | null
  /** Keys only work while the game is active. */
  active?: boolean
  onClose: () => void
}

/**
 * A game-style dialogue box: the villager outside a building tells you, one point at a time, what Ashwin did there.
 * E, Space, Enter or a click moves on; ← goes back; Esc closes.
 */
export function VillagerDialogue({ id, active = true, onClose }: Props) {
  const dialogue = useMemo(() => (id ? (dialogueFor(id) as Dialogue | null) : null), [id])
  const [page, setPage] = useState(0)
  const [shown, setShown] = useState(0)

  useEffect(() => setPage(0), [id])

  // the 3D villager gestures while the box is open
  useEffect(() => {
    talking.id = dialogue ? id : null
    return () => {
      talking.id = null
    }
  }, [dialogue, id])

  const lines = dialogue?.lines ?? []
  const line = lines[page] ?? ""
  const last = page === lines.length - 1

  // typewriter
  useEffect(() => {
    if (!dialogue) return
    if (prefersReducedMotion()) {
      setShown(line.length)
      return
    }
    setShown(0)
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const n = Math.min(line.length, Math.floor(((now - start) / 1000) * SPEED))
      setShown(n)
      if (n < line.length) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [dialogue, line])

  const typing = shown < line.length

  const next = useCallback(() => {
    if (!dialogue) return
    if (typing) setShown(line.length)
    else if (last) onClose()
    else setPage((p) => p + 1)
  }, [dialogue, typing, line.length, last, onClose])

  const back = useCallback(() => setPage((p) => Math.max(0, p - 1)), [])

  useEffect(() => {
    if (!active || !dialogue) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === "KeyE" || e.code === "Space" || e.code === "Enter" || e.code === "ArrowRight") {
        e.preventDefault()
        next()
      } else if (e.code === "ArrowLeft") {
        e.preventDefault()
        back()
      } else if (e.code === "Escape") {
        onClose()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [active, dialogue, next, back, onClose])

  return (
    <AnimatePresence>
      {dialogue && (
        <motion.div
          key={id}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="absolute inset-x-3 bottom-3 z-30 mx-auto max-w-[720px] sm:bottom-6"
          role="dialog"
          aria-label={`${dialogue.npc.name}, ${dialogue.npc.title}`}
        >
          {/* name tag */}
          <div className="mb-[-14px] ml-4 flex items-center gap-2.5">
            <span
              className="font-editorial relative z-10 flex h-11 w-11 items-center justify-center rounded-full text-[19px] text-white shadow-[0_6px_16px_rgba(0,0,0,0.35)] ring-2 ring-white/80"
              style={{ background: `linear-gradient(145deg, ${dialogue.npc.robe}, ${dialogue.npc.robe}cc)` }}
              aria-hidden
            >
              {dialogue.npc.name.replace(/^Elder\s/, "").slice(0, 1)}
            </span>
            <span className="relative z-10 rounded-full bg-[#f6f1e7] px-3 py-1 text-[13px] text-[#1d1a16] shadow-[0_4px_14px_rgba(0,0,0,0.25)]">
              <span className="font-semibold">{dialogue.npc.name}</span>
              <span className="text-[#6f675c]"> · {dialogue.npc.title}</span>
            </span>
          </div>

          <div
            onClick={next}
            className="relative cursor-pointer select-none rounded-2xl bg-[#15120f]/90 px-5 pb-4 pt-7 text-white shadow-[0_24px_60px_-12px_rgba(0,0,0,0.6)] ring-1 ring-white/12 backdrop-blur-xl sm:px-6"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onClose()
              }}
              aria-label="Close"
              className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <p className="sr-only" aria-live="polite">
              {line}
            </p>
            <p aria-hidden className="min-h-[3.4em] pr-6 text-[15.5px] leading-[1.65] text-white/95 sm:text-[16.5px]">
              {line.slice(0, shown)}
              {typing && <span className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-white/70" />}
            </p>

            {last && !typing && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="mt-3">
                <div className="flex flex-wrap gap-1.5">
                  {dialogue.skills.map((skill) => (
                    <span key={skill} className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] text-white/85">
                      {skill}
                    </span>
                  ))}
                </div>
                {dialogue.site && (
                  <a
                    href={dialogue.site.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#141414] hover:bg-white/90"
                  >
                    {dialogue.site.label}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
              </motion.div>
            )}

            <div className="mt-3 flex items-center justify-between gap-3 text-[12px] text-white/55">
              <div className="flex items-center gap-2">
                {page > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      back()
                    }}
                    className="-ml-1.5 inline-flex items-center rounded-full py-0.5 pl-1 pr-2 hover:bg-white/10 hover:text-white"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
                <span className="flex gap-1" aria-label={`Page ${page + 1} of ${lines.length}`}>
                  {lines.map((_, i) => (
                    <span key={i} className={`h-1.5 rounded-full transition-all ${i === page ? "w-4 bg-white/85" : "w-1.5 bg-white/25"}`} />
                  ))}
                </span>
              </div>
              <span className="flex items-center gap-1.5">
                <span className="hidden md:inline-flex">
                  <Kbd>E</Kbd>
                </span>
                {last ? "Finish" : typing ? "Skip" : "Next"}
                {!last && !typing && (
                  <motion.span animate={{ y: [0, 2, 0] }} transition={{ duration: 1, repeat: Infinity }} aria-hidden>
                    ▾
                  </motion.span>
                )}
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
