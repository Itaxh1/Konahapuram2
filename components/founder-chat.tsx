"use client"

import Image from "next/image"
import { AnimatePresence, motion } from "framer-motion"
import { ArrowUpRight, CalendarDays, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { CALENDLY_URL, PORTRAIT } from "@/lib/site"

const API = process.env.NEXT_PUBLIC_CHAT_API ?? "https://chat.ashwin.fyi"
const STORE = "ashwin-chat" // remembers this visitor's chat between visits
const LIFT = 116 // clears the village launcher's card when it rests at the bottom of the page

type Message = { id: number; from: "visitor" | "ashwin"; body: string; at: number; status?: "sending" | "failed" }
type Saved = { conversation: string | null; email: string; seen: number }

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}")
    return { conversation: saved.conversation ?? null, email: saved.email ?? "", seen: saved.seen ?? 0 }
  } catch {
    return { conversation: null, email: "", seen: 0 }
  }
}

function save(next: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify(next))
  } catch {
    // private windows can refuse storage; the chat still works for this visit
  }
}

/**
 * "Talk to Ashwin": a chat that goes straight to Ashwin's inbox. Each message is emailed to him, and his email
 * replies come back here. The conversation is kept in this browser, so a visitor who returns sees the reply.
 */
export default function FounderChat() {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState<Saved>({ conversation: null, email: "", seen: 0 })
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState("")
  const [email, setEmail] = useState("")
  const [editingEmail, setEditingEmail] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [emailsVisitors, setEmailsVisitors] = useState(false)
  const [lifted, setLifted] = useState(false)
  const [ready, setReady] = useState(false)
  const thread = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const savedRef = useRef(saved)
  savedRef.current = saved
  const messagesRef = useRef(messages)
  messagesRef.current = messages

  const remember = useCallback((patch: Partial<Saved>) => {
    setSaved((prev) => {
      const next = { ...prev, ...patch }
      save(next)
      return next
    })
  }, [])

  // restore this visitor's chat
  useEffect(() => {
    const restored = load()
    setSaved(restored)
    setEmail(restored.email)
    setReady(true)
  }, [])

  // ashwin.fyi/#chat opens the chat straight away (the /nfc page links here)
  useEffect(() => {
    const openFromLink = () => window.location.hash === "#chat" && setOpen(true)
    openFromLink()
    window.addEventListener("hashchange", openFromLink)
    return () => window.removeEventListener("hashchange", openFromLink)
  }, [])
  // the #chat goes once the chat is closed. Not sooner: changing the address while the page is still
  // starting up makes the Next.js router redraw the page, which closed the chat again. Next's own history
  // state is kept, so the router leaves the change alone.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open) wasOpen.current = true
    else if (wasOpen.current && window.location.hash === "#chat") {
      history.replaceState(history.state, "", window.location.pathname + window.location.search)
    }
  }, [open])

  // step aside for the village launcher when it lifts in at the end of the page
  useEffect(() => {
    const end = document.querySelector("[data-village-end]")
    if (!end) return
    const watch = new IntersectionObserver(([entry]) => setLifted(entry.isIntersecting), { threshold: 0.5 })
    watch.observe(end)
    return () => watch.disconnect()
  }, [])

  const fetchNew = useCallback(async () => {
    const conversation = savedRef.current.conversation
    if (!conversation) return
    const known = messagesRef.current.filter((m) => m.id > 0)
    const after = known.length ? known[known.length - 1].id : 0
    try {
      const res = await fetch(`${API}/messages?conversation=${encodeURIComponent(conversation)}&after=${after}`)
      if (res.status === 404) {
        // the chat is gone on the server; start fresh next time
        remember({ conversation: null })
        setMessages([])
        return
      }
      if (!res.ok) return
      const data: { messages: Message[]; email: string | null } = await res.json()
      if (data.messages.length) {
        setMessages((prev) => {
          const ids = new Set(prev.map((m) => m.id))
          return [...prev, ...data.messages.filter((m) => !ids.has(m.id))]
        })
      }
      if (data.email && !savedRef.current.email) remember({ email: data.email })
    } catch {
      // offline for a moment; the next poll catches up
    }
  }, [remember])

  // keep up with replies: often while the chat is open, now and then while it's closed
  useEffect(() => {
    if (!ready || !saved.conversation) return
    fetchNew()
    const every = open ? 4000 : 45000
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") fetchNew()
    }, every)
    const onVisible = () => document.visibilityState === "visible" && fetchNew()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [ready, open, saved.conversation, fetchNew])

  // learn once whether replies can also go to the visitor's inbox, so the promise in the copy is true
  useEffect(() => {
    if (!open) return
    fetch(`${API}/config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((config) => config && setEmailsVisitors(Boolean(config.emailsVisitors)))
      .catch(() => {})
  }, [open])

  const lastReply = [...messages].reverse().find((m) => m.from === "ashwin")
  const unread = Boolean(lastReply && lastReply.id > saved.seen)

  // reading the chat marks Ashwin's replies as seen; new messages scroll into view
  useEffect(() => {
    if (!open) return
    if (lastReply && lastReply.id > saved.seen) remember({ seen: lastReply.id })
    const el = thread.current
    if (el) el.scrollTop = el.scrollHeight
  }, [open, messages.length, lastReply, saved.seen, remember])

  useEffect(() => {
    if (!open) return
    const id = window.setTimeout(() => input.current?.focus({ preventScroll: true }), 220)
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpen(false)
    window.addEventListener("keydown", onKey)
    return () => {
      window.clearTimeout(id)
      window.removeEventListener("keydown", onKey)
    }
  }, [open])

  async function send(body: string, retryOf?: number) {
    const text = body.trim()
    if (!text) return
    const trimmedEmail = email.trim()
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setError("That email doesn't look right.")
      return
    }
    setError(null)
    const temp = retryOf ?? -Date.now()
    setMessages((prev) =>
      retryOf
        ? prev.map((m) => (m.id === retryOf ? { ...m, status: "sending" } : m))
        : [...prev, { id: temp, from: "visitor", body: text, at: Date.now(), status: "sending" }],
    )
    if (!retryOf) {
      setDraft("")
      if (input.current) input.current.style.height = ""
    }

    try {
      const res = await fetch(`${API}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          conversation: savedRef.current.conversation,
          body: text,
          email: trimmedEmail || undefined,
          page: window.location.pathname,
          website: (document.getElementById("chat-website") as HTMLInputElement | null)?.value ?? "",
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.message) throw new Error(data.error ?? "Couldn't send that. Try again?")
      setMessages((prev) => prev.map((m) => (m.id === temp ? data.message : m)))
      remember({ conversation: data.conversation, email: trimmedEmail || savedRef.current.email })
      setEditingEmail(false)
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === temp ? { ...m, status: "failed" } : m)))
      setError(err instanceof Error ? err.message : "Couldn't send that. Try again?")
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    send(draft)
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(draft)
    }
  }

  const askEmail = !saved.email || editingEmail
  const bottom = lifted ? LIFT : 20

  return (
    <div className="pointer-events-none fixed inset-x-3 z-40 flex justify-end transition-[bottom] duration-300 sm:inset-x-auto sm:right-5" style={{ bottom }}>
      <AnimatePresence initial={false} mode="popLayout">
        {open ? (
          <motion.section
            key="panel"
            role="dialog"
            aria-label="Chat with Ashwin"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ maxHeight: `calc(100svh - ${bottom + 16}px)` }}
            className={`pointer-events-auto flex w-full flex-col overflow-hidden rounded-2xl border border-[#ececea] bg-white shadow-[0_24px_60px_-24px_rgba(0,0,0,0.28)] sm:w-[380px] dark:border-[#1f1f1f] dark:bg-[#0f0f0f] ${ink}`}
          >
            <header className="flex items-center gap-3.5 border-b border-[#ececea] px-5 py-4 dark:border-[#1c1c1c]">
              <Avatar size={42} />
              <div className="min-w-0 flex-1">
                <p className="font-editorial text-[20px] leading-[1.15] tracking-[-0.01em]">Ashwin Kumar</p>
                <p className={`mt-0.5 text-[13px] ${muted}`}>Co-founder of HiringBae</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close the chat"
                className={`-mr-1 rounded-full p-1.5 transition-colors hover:text-[#191919] dark:hover:text-white ${muted}`}
              >
                <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </button>
            </header>

            <div ref={thread} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-5" aria-live="polite">
              <p className="text-[15px] leading-[1.65] text-[#3d3d39] dark:text-[#b8b8b0]">
                Hey, I&apos;m Ashwin. Real person, not a bot.
                <br />
                Ask me about HiringBae, a role, or an idea.
              </p>
              <p className={`mt-2 text-[13px] leading-[1.55] ${muted}`}>
                {emailsVisitors
                  ? "I read every message myself. My reply shows up here, and in your inbox too."
                  : "I read every message myself, and my reply shows up right here."}
              </p>
              <a
                href={CALENDLY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`group mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-[#ececea] bg-[#fafaf9] px-4 py-2.5 text-[14px] font-medium transition-colors hover:border-[#191919] dark:border-[#1f1f1f] dark:bg-[#111] dark:hover:border-[#8f8f8a] ${ink}`}
              >
                <CalendarDays className="h-4 w-4" strokeWidth={1.75} />
                Rather talk live? Book a 30-minute call
                <ArrowUpRight className="h-3.5 w-3.5 text-[#a3a39b] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-current dark:text-[#555]" />
              </a>

              {messages.length > 0 && (
                <ol className="mt-6 space-y-2 border-t border-[#ececea] pt-5 dark:border-[#1c1c1c]">
                  {messages.map((m) => (
                    <li key={m.id} className={m.from === "visitor" ? "flex flex-col items-end" : "flex flex-col items-start"}>
                      <p
                        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-[1.5] ${
                          m.from === "visitor"
                            ? "rounded-br-md bg-[#191919] text-white dark:bg-[#f2f2ee] dark:text-[#111]"
                            : "rounded-bl-md bg-[#f3f3f1] text-[#191919] dark:bg-[#171717] dark:text-[#e5e5e5]"
                        } ${m.status === "sending" ? "opacity-60" : ""}`}
                      >
                        {m.body}
                      </p>
                      {m.status === "failed" && (
                        <button type="button" onClick={() => send(m.body, m.id)} className={`mt-1 text-[12px] underline underline-offset-2 ${muted}`}>
                          Not sent. Try again
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            <form onSubmit={onSubmit} className="border-t border-[#ececea] px-5 pb-4 pt-4 dark:border-[#1c1c1c]">
              {askEmail ? (
                <div className="mb-3">
                  <label htmlFor="chat-email" className={`text-[11px] font-medium uppercase tracking-[0.14em] ${muted}`}>
                    Your email
                  </label>
                  <input
                    id="chat-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={field}
                  />
                  <p className={`mt-1.5 text-[12px] ${muted}`}>
                    {emailsVisitors ? "So my reply finds you, even if you close this page." : "Optional, so I can follow up if you've left."}
                  </p>
                </div>
              ) : (
                <p className={`mb-3 truncate text-[12px] ${muted}`}>
                  {emailsVisitors ? "Replies also go to " : "I can follow up at "}
                  <span className="text-[#3d3d39] dark:text-[#c8c8c2]">{saved.email}</span> ·{" "}
                  <button type="button" onClick={() => setEditingEmail(true)} className="underline underline-offset-2">
                    change
                  </button>
                </p>
              )}

              {/* people never see or fill this; bots do */}
              <input id="chat-website" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-px w-px opacity-0" />

              <div className="flex items-end gap-2">
                <label htmlFor="chat-message" className="sr-only">
                  Message
                </label>
                <textarea
                  id="chat-message"
                  ref={input}
                  rows={1}
                  value={draft}
                  maxLength={2000}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    e.target.style.height = "auto"
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`
                  }}
                  onKeyDown={onKeyDown}
                  placeholder="Ask me anything"
                  className={`${field} mt-0 max-h-[120px] min-h-[44px] flex-1 resize-none leading-[1.45]`}
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="h-[44px] shrink-0 rounded-full bg-[#191919] px-5 text-[14.5px] font-medium text-white transition-opacity disabled:opacity-35 dark:bg-[#f2f2ee] dark:text-[#111]"
                >
                  Send
                </button>
              </div>
              {error && <p className="mt-2 text-[12px] text-[#b45309] dark:text-[#f59e0b]">{error}</p>}
            </form>
          </motion.section>
        ) : (
          <motion.button
            key="pill"
            type="button"
            onClick={() => setOpen(true)}
            aria-label={unread ? "Ashwin replied. Open the chat" : "Talk to Ashwin"}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2 }}
            className="group pointer-events-auto flex items-center gap-3 rounded-full border border-[#ececea] bg-white/95 py-1.5 pl-1.5 pr-6 shadow-[0_14px_34px_-18px_rgba(0,0,0,0.3)] backdrop-blur transition-[transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-[#dcdcd6] dark:border-[#1f1f1f] dark:bg-[#111]/95 dark:hover:border-[#2c2c2c]"
          >
            <Avatar size={42} />
            <span className="text-left">
              <span className={`flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.14em] ${muted}`}>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[#10b981]" />
                {unread ? "New reply" : "Chat"}
              </span>
              <span className={`font-editorial block text-[18px] leading-[1.2] tracking-[-0.01em] ${ink}`}>Talk to Ashwin</span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}

const ink = "text-[#191919] dark:text-[#f2f2ee]"
const muted = "text-[#6b6b66] dark:text-[#8f8f8a]"
const field =
  "mt-1.5 w-full rounded-lg border border-[#ececea] bg-[#fafaf9] px-3.5 py-2.5 text-[14.5px] outline-none transition-colors placeholder:text-[#a3a39b] focus:border-[#191919] dark:border-[#1f1f1f] dark:bg-[#111] dark:placeholder:text-[#5a5a55] dark:focus:border-[#8f8f8a]"

function Avatar({ size }: { size: number }) {
  return (
    <span className="relative shrink-0 overflow-hidden rounded-full bg-[#f3f3f1] dark:bg-[#141414]" style={{ width: size, height: size }}>
      <Image src={PORTRAIT} alt="" fill sizes={`${size}px`} className="object-cover object-[50%_30%]" />
    </span>
  )
}
