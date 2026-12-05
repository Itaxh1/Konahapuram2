"use client"

import Link from "next/link"
import Image from "next/image"
import { PHOTOS, PORTRAIT_PHOTO, type Photo as SitePhoto } from "@/lib/photos"
import { MotionConfig, motion } from "framer-motion"
import { Monitor, Moon, Sun, ArrowUpRight, CalendarDays } from "lucide-react"
import { useEffect, useState, type CSSProperties, type ReactNode } from "react"
import { useTheme } from "next-themes"
import VillageLauncher from "@/components/village-launcher"
import FounderChat from "@/components/founder-chat"
import { CALENDLY_URL, NAME } from "@/lib/site"

type ThemeChoice = "light" | "dark" | "system"

type Entry = {
  period: string
  role: string
  company: string
  description: string
  link?: string
}

const themeOptions: Array<{
  value: ThemeChoice
  label: string
  icon: typeof Sun
}> = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
]

type Job = {
  company: string
  link?: string
  role: string
  period: string
  /** what I did there, in a paragraph or two */
  story: ReactNode[]
  /** photos from this job, shown in a row under the story */
  photos: Photo[]
}

// roles told with their own photos
const work: Job[] = [
  {
    company: "Omi",
    link: "https://www.omi.me",
    role: "Product AI Engineer Intern",
    period: "Sep–Nov 2026",
    story: [
      <>
        Omi is an open-source AI wearable that 100,000+ people use to remember their day, so the worst thing it can do is lose a recording. I
        found the three ways audio went missing, and now the app keeps it on the phone until the transcript is saved.
      </>,
      <>
        Then I ran usability tests and watched where people got stuck. PostHog showed Tasks caused 25% of app exits, so I rebuilt Tasks
        first, then Conversations, Ask Omi and the rest.
      </>,
      <>
        By the time I left, the App Store rating had gone from 3.9 to 4.5. Fewer people noticed the rest: I cut repeated LLM spend and set
        up AI review for every contributor pull request.
      </>,
    ],
    photos: [
      PHOTOS.nycView,
      PHOTOS.omiPendant,
    ],
  },
  {
    company: "HiringBae",
    link: "https://hiringbae.com",
    role: "Co-Founder & Product Engineer",
    period: "Jan 2026–Present",
    story: [
      <>
        Integrations break in boring ways: the docs say one thing and the SDK version you&apos;re on does another. In January 2026 I
        co-founded HiringBae to build{" "}
        <Keyword name="Oz" href="https://tryoz.dev">
          Oz
        </Keyword>
        . Its first agent debugs against the docs for your exact version, and asks before it changes anything.
      </>,
      <>
        A second agent writes, tests and publishes SDKs in 7+ languages. More than 200 developers use Oz from Claude Code, Cursor, Codex and Copilot.
        The CLI has 10,000+ installs, and we have paying customers.
      </>,
      <>
        My part is mostly underneath: the retrieval layer in Go and Qdrant over 10,000+ doc sources, with our own embeddings and reranking,
        so 200 requests at once come back in under 10 seconds.
      </>,
    ],
    photos: [
      PHOTOS.team,
      PHOTOS.booth,
    ],
  },
  {
    company: "Agrosperity Kivi",
    link: "https://agrosperity.com",
    role: "Founding Engineer",
    period: "Jun 2022–Aug 2023",
    story: [
      <>
        Before Oregon, USA, I was a founding engineer at Agrosperity Kivi in Chennai, which lends to farmers. I built 16 Java and Spring Boot
        modules that grew to serve 20,000+ users a month and 5,000+ transactions a day.
      </>,
      <>
        Many farmers had little credit history, so I built a satellite pipeline on Google Earth Engine that scored each farm&apos;s vegetation
        health and fed it into the Kivi credit score.
      </>,
      <>
        I kept the lending rules as data, so policy could change without a deploy, and owned the integrations, from Equifax to Razorpay. In
        2023 we won Pitch to Win at Umagine Chennai.
      </>,
    ],
    photos: [
      PHOTOS.pitchWin,
    ],
  },
]

// the rest, told as plain paragraphs
const earlier: ReactNode[] = [
  <>
    At{" "}
    <Keyword name="A Tiger Cub" href="https://atigercub.com">
      A Tiger Cub
    </Keyword>{" "}
    (2025–2026), I worked on Kintact, an app that lets families message and share photos with no one else reading along. I built its Go
    and gRPC backend on the Signal Protocol, with GCP for media and paid storage, and shipped the iOS app.
  </>,
  <>
    While I studied at{" "}
    <Keyword name="Oregon State University" href="https://oregonstate.edu">
      Oregon State University
    </Keyword>
    , I rebuilt the university&apos;s websites in Angular and Drupal (2024–2025). Pages loaded 40% faster, people stayed 50% longer and the
    bounce rate fell by 25%.
  </>,
  <>
    In Professor Vincent Immler&apos;s lab, I worked on{" "}
    <Keyword name="SCARR" href="https://github.com/decryptofy/scarr">
      SCARR
    </Keyword>
    , an open-source framework for side-channel analysis: reading a chip&apos;s secrets from its power traces. I moved it onto C++ and
    JIT-compiled code so it could handle more than 300 GB of traces, and the work was later used in a collaboration with Intel.
  </>,
  <>
    And back in 2022, before the AI era, I was at <Keyword name="Genworks Healthcare">Genworks Healthcare</Keyword>, hand-writing the SQL
    and ETL pipelines that pulled several data sources into one for its healthcare dashboards and automated reports.
  </>,
]

const projects: Entry[] = [
  {
    period: "Open source",
    role: "AI game generation",
    company: "CLAW Code",
    link: "https://github.com/Claw-Code",
    description:
      "Turns plain-language prompts into playable 2D and 3D games.",
  },
  {
    period: "npm CLI",
    role: "Agent observability",
    company: "Rexy",
    link: "https://rexy.baememory.com",
    description:
      "Shows why a Claude Code or Codex run went wrong.",
  },
  {
    period: "Payments",
    role: "Cards for AI agents",
    company: "HivePay",
    link: "https://hivepay.ai",
    description:
      "A virtual card for each AI agent, with SMS approval before any charge. Under review by Stripe.",
  },
  {
    period: "Pilot",
    role: "Calling agents",
    company: "HVAC Calling Solutions",
    description:
      "Answers inbound calls, books jobs and updates the CRM. Piloted with 3 HVAC companies in Phoenix.",
  },
]

const contributing: Entry[] = [
  {
    period: "2026",
    role: "Contributor",
    company: "Dewby",
    link: "https://heydewby.com",
    description:
      "A wearable that remembers what you say you'll do. I work on its iPhone app and Go backend.",
  },
]

const links: Array<{ label: string; href: string; external?: boolean }> = [
  { label: "GitHub", href: "https://github.com/Itaxh1", external: true },
  { label: "LinkedIn", href: "https://linkedin.com/in/ashwinkumar99", external: true },
  { label: "Email", href: "mailto:ufoundashwin@gmail.com" },
  { label: "Résumé", href: "/ashwin-kumar-uma-sankar-resume.pdf", external: true },
  { label: "Terminal", href: "/terminal" },
  { label: "Village (3D)", href: "#village" },
]

const linkClass =
  "underline decoration-[#cfcfc6] decoration-1 underline-offset-[5px] transition-colors hover:text-[#111] hover:decoration-[#111] dark:decoration-[#3a3a3a] dark:hover:text-white dark:hover:decoration-white"

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const current = (mounted ? theme ?? "system" : "system") as ThemeChoice
  const index = themeOptions.findIndex((option) => option.value === current)
  const active = themeOptions[index === -1 ? 2 : index]
  const next = themeOptions[(themeOptions.indexOf(active) + 1) % themeOptions.length]
  const Icon = active.icon

  return (
    <button
      type="button"
      onClick={() => setTheme(next.value)}
      aria-label={`Theme: ${active.label}. Switch to ${next.label.toLowerCase()}`}
      title={`${active.label} theme`}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#6b6b64] transition-colors hover:bg-black/[0.05] hover:text-[#111] dark:text-[#8f8f8a] dark:hover:bg-white/[0.08] dark:hover:text-white"
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}

function Reveal({ children, delay = 0, inView = false }: { children: ReactNode; delay?: number; inView?: boolean }) {
  const target = { opacity: 1, y: 0 }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      {...(inView ? { whileInView: target, viewport: { once: true, margin: "-40px" } } : { animate: target })}
      transition={{ duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

// crop: show the photo at this width / height ratio instead of its own
type Photo = SitePhoto & { crop?: number }

const photoColumns: Photo[][] = [
  [
    { ...PHOTOS.multnomah, crop: 4 / 5 },
    PHOTOS.awsTalk,
  ],
  [
    PHOTOS.ride,
    { ...PHOTOS.silverFalls, crop: 1 },
  ],
  [
    { ...PHOTOS.sunsetRide, crop: 4 / 5 },
    PHOTOS.yc,
  ],
]

// one colour per company, used for its underline in the intro and its badge in Work
const brand: Record<string, { color: string; mark: string; logo?: string }> = {
  HiringBae: { color: "#8b5cf6", mark: "HB", logo: "/logos/hiringbae.png" },
  Oz: { color: "#10b981", mark: "Oz" },
  Omi: { color: "#3b82f6", mark: "O", logo: "/logos/omi.png" },
  Dewby: { color: "#06b6d4", mark: "D", logo: "/logos/dewby.png" },
  "A Tiger Cub": { color: "#f97316", mark: "TC", logo: "/logos/atigercub.png" },
  "Oregon State University": { color: "#64748b", mark: "OS", logo: "/logos/oregonstate.png" },
  "Agrosperity Kivi": { color: "#65a30d", mark: "AK", logo: "/logos/agrosperity.png" },
  "Genworks Healthcare": { color: "#f59e0b", mark: "GH", logo: "/logos/genworks.png" },
  "Hindustan Institute of Technology and Science": { color: "#2563eb", mark: "HI" },
  SCARR: { color: "#d97706", mark: "S" },
}

function Keyword({ name, href, children }: { name: string; href?: string; children: ReactNode }) {
  const color = brand[name]?.color ?? "#8a8a82"
  if (!href) return <span className="font-medium text-[#191919] dark:text-white">{children}</span>
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={{ "--kw": color } as CSSProperties}
      className="rounded-[3px] font-medium text-[#191919] underline decoration-[color:var(--kw)] decoration-2 underline-offset-[5px] transition-colors hover:bg-[color-mix(in_srgb,var(--kw)_14%,transparent)] dark:text-white"
    >
      {children}
    </a>
  )
}

const columns = "md:grid md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16"
const ink = "text-[#191919] dark:text-[#f2f2ee]"
const muted = "text-[#6b6b66] dark:text-[#8f8f8a]"

function SectionTitle({ title, blurb }: { title: string; blurb?: string }) {
  return (
    <div>
      <h2 className={`font-editorial text-[30px] leading-[1.15] tracking-[-0.01em] ${ink}`}>{title}</h2>
      {blurb && <p className={`mt-2.5 max-w-[19rem] text-[14.5px] leading-[1.6] ${muted}`}>{blurb}</p>}
    </div>
  )
}

function Section({ id, title, blurb, children }: { id?: string; title: string; blurb?: string; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-8 border-t border-[#ececea] py-16 sm:py-20 dark:border-[#1c1c1c] ${columns}`}>
      <div className="mb-10 md:mb-0">
        <div className="md:sticky md:top-10">
          <SectionTitle title={title} blurb={blurb} />
        </div>
      </div>
      <Reveal inView>
        <div className="max-w-[40rem]">{children}</div>
      </Reveal>
    </section>
  )
}

function CompanyName({ company, link }: { company: string; link?: string }) {
  if (!link) return <span>{company}</span>
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-1.5">
      <span className="underline decoration-transparent decoration-1 underline-offset-[6px] transition-colors group-hover:decoration-current">{company}</span>
      <ArrowUpRight className="h-4 w-4 text-[#a3a39b] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-current dark:text-[#555]" />
    </a>
  )
}

function Logo({ company }: { company: string }) {
  const { color, mark, logo } = brand[company] ?? { color: "#8a8a82", mark: company.slice(0, 1) }
  return (
    <span
      aria-hidden
      className="relative flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white font-sans text-[9px] font-semibold"
      style={logo ? undefined : { backgroundColor: `${color}1c`, color }}
    >
      {logo ? <Image src={logo} alt="" fill sizes="24px" className="object-cover" /> : mark}
    </span>
  )
}

function Caption({ children }: { children: ReactNode }) {
  return <figcaption className={`mt-2.5 text-[13px] leading-[1.5] ${muted}`}>{children}</figcaption>
}

function ChapterPhoto({ photo, className = "" }: { photo: Photo; className?: string }) {
  return (
    <figure className={className}>
      <div className="relative overflow-hidden rounded-md bg-[#f3f3f1] dark:bg-[#141414]" style={{ aspectRatio: photo.width / photo.height }}>
        <Image src={photo.src} alt={photo.alt} fill sizes="(min-width: 1240px) 548px, (min-width: 768px) 44vw, 100vw" className="object-cover" />
      </div>
      <Caption>{photo.caption}</Caption>
    </figure>
  )
}

// body text: lighter and a touch smaller than the headings, still 6.4:1 contrast on white and 7:1 on black
const prose = "max-w-[40rem] space-y-5 text-[15.5px] leading-[1.75] text-[#5f5f5a] dark:text-[#9a9a94]"
// the same text, with a thin line between one role and the next
const roles = "max-w-[40rem] divide-y divide-[#ececea] text-[15.5px] leading-[1.75] text-[#5f5f5a] dark:divide-[#1c1c1c] dark:text-[#9a9a94]"

/**
 * One role: the story on one side and its photos, whole and uncropped, stacked on the other.
 * The story stays in view while the photos scroll past it, and chapters swap sides as you go.
 */
function Chapter({ job, flip }: { job: Job; flip: boolean }) {
  return (
    <article className="grid items-start gap-10 md:grid-cols-2 md:gap-16">
      <div className={`md:sticky md:top-12 ${flip ? "md:order-2" : ""}`}>
        <h3 className={`font-editorial flex items-center gap-3 text-[26px] leading-[1.2] tracking-[-0.01em] ${ink}`}>
          <Logo company={job.company} />
          <CompanyName company={job.company} link={job.link} />
        </h3>
        <p className={`mt-2 text-[14.5px] leading-[1.6] ${muted}`}>
          {job.role} · {job.period}
        </p>
        <div className={`mt-6 ${prose}`}>
          {job.story.map((paragraph, i) => (
            <p key={i}>{paragraph}</p>
          ))}
        </div>
      </div>
      <div className={`space-y-8 ${flip ? "md:order-1" : ""}`}>
        {job.photos.map((photo, i) => (
          <Reveal key={photo.src} inView delay={0.06 * i}>
            <ChapterPhoto photo={photo} />
          </Reveal>
        ))}
      </div>
    </article>
  )
}

function WorkSection() {
  return (
    <section id="work" aria-labelledby="work-title" className="scroll-mt-8 border-t border-[#ececea] py-16 sm:py-20 dark:border-[#1c1c1c]">
      <div className={`mb-12 sm:mb-16 ${columns} md:items-end`}>
        <h2 id="work-title" className={`font-editorial text-[30px] leading-[1.15] tracking-[-0.01em] ${ink}`}>
          Work
        </h2>
        <p className={`mt-2.5 max-w-[40rem] text-[14.5px] leading-[1.6] md:mt-0 ${muted}`}>Where I&apos;ve spent my days.</p>
      </div>

      <div className="space-y-20 sm:space-y-28">
        {work.map((job, i) => (
          <Chapter key={job.company} job={job} flip={i % 2 === 1} />
        ))}

        <article className={columns}>
          <header className="mb-6 md:mb-0">
            <h3 className={`font-editorial text-[26px] leading-[1.2] tracking-[-0.01em] ${ink}`}>Along the way</h3>
            <p className={`mt-2 text-[14.5px] leading-[1.6] ${muted}`}>2022–2026</p>
          </header>
          <div>
            <div className={roles}>
              {earlier.map((paragraph, i) => (
                <p key={i} className="py-6 first:pt-0 last:pb-0">
                  {paragraph}
                </p>
              ))}
            </div>
            <a
              href="/ashwin-kumar-uma-sankar-resume.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className={`group mt-8 inline-flex items-center gap-1 text-[15px] font-medium ${ink}`}
            >
              <span className="underline decoration-[#cfcfc6] decoration-1 underline-offset-[5px] transition-colors group-hover:decoration-current dark:decoration-[#3a3a3a]">
                View the full résumé
              </span>
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          </div>
        </article>
      </div>
    </section>
  )
}

// Frosted-glass cards, in plain white: translucent, with a bright top edge like light catching the glass.
function Cards({ entries, single = false }: { entries: Entry[]; single?: boolean }) {
  const card =
    "group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/70 bg-white/50 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_1px_2px_rgba(0,0,0,0.04),0_12px_32px_-20px_rgba(0,0,0,0.18)] ring-1 ring-black/[0.05] backdrop-blur-xl backdrop-saturate-150 transition-all duration-300 dark:border-white/[0.08] dark:bg-white/[0.035] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_12px_32px_-20px_rgba(0,0,0,0.6)] dark:ring-0"
  const hover =
    "hover:-translate-y-0.5 hover:bg-white/65 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_1px_2px_rgba(0,0,0,0.04),0_18px_40px_-20px_rgba(0,0,0,0.24)] dark:hover:bg-white/[0.06]"
  return (
    <ul className={`grid gap-4 ${single ? "" : "sm:grid-cols-2"}`}>
      {entries.map((entry) => {
        const inner = (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className={`text-[11.5px] font-medium uppercase tracking-[0.14em] ${muted}`}>{entry.period}</span>
              {entry.link && (
                <ArrowUpRight className="h-4 w-4 text-[#a3a39b] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#191919] dark:text-[#555] dark:group-hover:text-white" />
              )}
            </div>
            <h3 className={`font-editorial mt-5 text-[24px] leading-[1.15] ${ink}`}>{entry.company}</h3>
            <p className={`mt-1 text-[14px] ${muted}`}>{entry.role}</p>
            <p className="mt-3 text-[15px] leading-[1.65] text-[#3d3d39] dark:text-[#a8a8a2]">{entry.description}</p>
          </>
        )
        return (
          <li key={entry.company}>
            {entry.link ? (
              <a href={entry.link} target="_blank" rel="noopener noreferrer" className={`${card} ${hover}`}>
                {inner}
              </a>
            ) : (
              <div className={card}>{inner}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function DewbyCard({ entry }: { entry: Entry }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#ececea] bg-[#fafaf9] sm:grid sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] dark:border-[#1f1f1f] dark:bg-[#111]">
      <a
        href={entry.link}
        target="_blank"
        rel="noopener noreferrer"
        className="group relative block aspect-[4/3] bg-[radial-gradient(circle_at_50%_42%,#f6f3ec_0%,#e6e0d4_100%)] sm:aspect-auto sm:min-h-[280px] dark:bg-[radial-gradient(circle_at_50%_42%,#4a4a47_0%,#1f1f1e_100%)]"
        aria-label="Dewby website"
      >
        <Image
          src={PHOTOS.dewbyBand.src}
          alt={PHOTOS.dewbyBand.alt}
          fill
          sizes="(min-width: 640px) 280px, 90vw"
          className="object-contain p-3 transition-transform duration-700 ease-out group-hover:scale-[1.05]"
        />
      </a>
      <div className="flex flex-col p-6 sm:p-7">
        <div className="flex items-center gap-2.5">
          <span className="relative h-7 w-7 overflow-hidden rounded-lg" aria-hidden>
            <Image src="/logos/dewby.png" alt="" fill sizes="28px" className="object-cover" />
          </span>
          <span className={`text-[11.5px] font-medium uppercase tracking-[0.14em] ${muted}`}>
            {entry.period} · {entry.role}
          </span>
        </div>
        <h3 className={`font-editorial mt-4 text-[28px] leading-[1.1] ${ink}`}>{entry.company}</h3>
        <p className="mt-2.5 text-[15.5px] leading-[1.65] text-[#3d3d39] dark:text-[#a8a8a2]">{entry.description}</p>
        <div className="mt-auto flex flex-wrap gap-2.5 pt-6">
          <a
            href="https://heydewby.com/preorder"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#191919] px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-[#333] dark:bg-white dark:text-[#111] dark:hover:bg-[#e5e5e5]"
          >
            Pre-order Dewby <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <a
            href={entry.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#dcdcd6] px-4 py-2 text-[13.5px] text-[#3d3d39] transition-colors hover:border-[#191919] hover:text-[#191919] dark:border-[#2c2c2c] dark:text-[#b8b8b0] dark:hover:border-white dark:hover:text-white"
          >
            heydewby.com <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  )
}

function Moments() {
  const all = photoColumns.flat()
  return (
    <section aria-labelledby="moments" className="border-t border-[#ececea] py-16 sm:py-20 dark:border-[#1c1c1c]">
      <div className={`mb-10 ${columns} md:items-end`}>
        <div>
          <h2 id="moments" className={`font-editorial text-[30px] leading-[1.15] tracking-[-0.01em] ${ink}`}>
            Moments
          </h2>
        </div>
        <p className={`mt-2.5 max-w-[40rem] text-[14.5px] leading-[1.6] md:mt-0 ${muted}`}>
          Startup trips, a talk at the AWS Loft and getting outside when I can.
        </p>
      </div>

      {/* phones: a simple two-up grid */}
      <div className="grid grid-cols-2 gap-3 md:hidden">
        {all.map((photo) => (
          <div key={photo.src} className="relative aspect-[4/5] overflow-hidden rounded-md bg-[#f3f3f1] dark:bg-[#141414]">
            <Image src={photo.src} alt={photo.alt} fill sizes="50vw" className="object-cover" />
          </div>
        ))}
      </div>

      {/* larger screens: three staggered columns at each photo's own shape */}
      <Reveal inView>
        <div className="hidden grid-cols-3 gap-5 md:grid">
          {photoColumns.map((column, c) => (
            <div key={c} className={`flex flex-col gap-5 ${c === 1 ? "pt-10" : ""}`}>
              {column.map((photo) => (
                <figure key={photo.src}>
                  <div
                    className="relative overflow-hidden rounded-md bg-[#f3f3f1] dark:bg-[#141414]"
                    style={{ aspectRatio: photo.crop ?? photo.width / photo.height }}
                  >
                    <Image
                      src={photo.src}
                      alt={photo.alt}
                      fill
                      sizes="(min-width: 1240px) 380px, 30vw"
                      className="object-cover transition-transform duration-700 ease-out hover:scale-[1.03]"
                    />
                  </div>
                  <figcaption className={`mt-2.5 text-[13px] ${muted}`}>{photo.caption}</figcaption>
                </figure>
              ))}
            </div>
          ))}
        </div>
      </Reveal>
    </section>
  )
}

function Education() {
  return (
    <p className={prose}>
      I studied computer science in two countries. I earned my Bachelor of Technology in Computer Science at the{" "}
      <Keyword name="Hindustan Institute of Technology and Science" href="https://hindustanuniv.ac.in">
        Hindustan Institute of Technology and Science
      </Keyword>{" "}
      (2018–2022), graduating with an 8.8/10 CGPA. I then moved to the US for a Master of Engineering in Computer Science at{" "}
      <Keyword name="Oregon State University" href="https://oregonstate.edu">
        Oregon State University
      </Keyword>{" "}
      (2023–2025), where I finished with a 3.65/4 GPA. Alongside classes like Operating Systems II and Algorithms, I worked on the
      university&apos;s websites and, as a research assistant to Professor Vincent Immler, on{" "}
      <Keyword name="SCARR" href="https://github.com/decryptofy/scarr">
        SCARR
      </Keyword>
      , his lab&apos;s open-source side-channel analysis framework.
    </p>
  )
}

const nav: Array<{ label: string; href: string; external?: boolean; always?: boolean }> = [
  { label: "Work", href: "#work", always: true },
  { label: "Projects", href: "#projects" },
  { label: "GitHub", href: "https://github.com/Itaxh1", external: true },
  { label: "LinkedIn", href: "https://linkedin.com/in/ashwinkumar99", external: true },
  { label: "Résumé", href: "/ashwin-kumar-uma-sankar-resume.pdf", external: true, always: true },
]

export default function HomePage() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-white font-sans text-[#191919] antialiased selection:bg-[#e8e8e3] selection:text-[#111] dark:bg-[#0a0a0a] dark:text-[#e5e5e5] dark:selection:bg-[#2a2a2a] dark:selection:text-white">
        <div className="mx-auto w-full max-w-[1240px] px-6 sm:px-10">
          {/* Nav */}
          <nav className="flex items-center justify-between gap-4 py-7 sm:py-9" aria-label="Main">
            <Link href="/" className={`font-editorial whitespace-nowrap text-[22px] tracking-[-0.01em] ${ink}`}>
              Ashwin Kumar
            </Link>
            <div className="flex items-center gap-4 sm:gap-8">
              <ul className={`flex items-center gap-4 text-[12px] font-medium uppercase tracking-[0.14em] sm:gap-8 ${muted}`}>
                {nav.map((item) => (
                  <li key={item.label} className={item.always ? "" : "hidden sm:block"}>
                    <a
                      href={item.href}
                      {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="transition-colors hover:text-[#191919] dark:hover:text-white"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
              <ThemeToggle />
            </div>
          </nav>

          <main>
            {/* Hero */}
            <section aria-label="About" className={`pb-20 pt-8 sm:pb-24 sm:pt-14 ${columns} md:items-start`}>
              <Reveal>
                <div className="relative mb-10 aspect-[3/4] max-w-[300px] overflow-hidden rounded-md bg-[#f3f3f1] md:mb-0 md:max-w-none dark:bg-[#141414]">
                  <Image
                    src={PORTRAIT_PHOTO.src}
                    alt={PORTRAIT_PHOTO.alt}
                    fill
                    priority
                    sizes="(min-width: 768px) 460px, 300px"
                    className="object-cover"
                  />
                </div>
              </Reveal>

              <Reveal delay={0.08}>
                <div className="max-w-[38rem] md:pt-2">
                  <h1 className={`font-editorial text-[38px] leading-[1.12] tracking-[-0.015em] sm:text-[50px] ${ink}`}>
                    I&apos;m Ashwin. I build infrastructure, and the AI agents that run on it.
                  </h1>

                  <div className="mt-9 space-y-6 text-[17.5px] leading-[1.75] text-[#3d3d39] dark:text-[#a8a8a2]">
                    <p>
                      I&apos;m from Chennai and live in Phoenix now. Most of what I know came from reading other people&apos;s code
                      until I could see why it broke. My best days start with something broken in production and end with the root
                      cause found, the fix live, and a test so it can&apos;t come back.
                    </p>
                    <p>
                      <strong className={`font-semibold ${ink}`}>TLDR:</strong> I started as a founding engineer at a lending startup in Chennai, moved to Oregon for my
                      master&apos;s in 2023, and co-founded{" "}
                      <Keyword name="HiringBae" href="https://hiringbae.com">
                        HiringBae
                      </Keyword>{" "}
                      in Phoenix. Along the way, I spent a fall in New York working on{" "}
                      <Keyword name="Omi" href="https://www.omi.me">
                        Omi
                      </Keyword>
                      , an AI note taker. Now I run the systems under{" "}
                      <Keyword name="Oz" href="https://tryoz.dev">
                        Oz
                      </Keyword>
                      , our AI agents that debug SDK and API integrations, and I&apos;m the one who gets paged when something breaks.
                      Outside HiringBae, I&apos;m usually at founder meetups or working on{" "}
                      <Keyword name="Dewby" href="https://heydewby.com">
                        Dewby
                      </Keyword>
                      , a wearable AI device that acts as a proactive personal agent.
                    </p>
                  </div>
                </div>
              </Reveal>
            </section>

            <Moments />

            <WorkSection />

            <Section id="education" title="Education" blurb="Where I learned the fundamentals.">
              <Education />
            </Section>

            <Section id="projects" title="Projects" blurb="Things I've built and shipped.">
              <Cards entries={projects} />
            </Section>

            <Section title="Contributing" blurb="Teams I lend a hand to.">
              <DewbyCard entry={contributing[0]} />
            </Section>

            <Section title="Say hi" blurb="Email me, or grab 30 minutes on my calendar.">
              <a
                href="mailto:ufoundashwin@gmail.com"
                className={`font-editorial break-all text-[26px] underline decoration-[#cfcfc6] decoration-1 underline-offset-[8px] transition-colors hover:decoration-current sm:text-[32px] dark:decoration-[#3a3a3a] ${ink}`}
              >
                ufoundashwin@gmail.com
              </a>
              <a
                href={CALENDLY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`group mt-6 flex w-fit items-center gap-2.5 text-[16px] font-medium ${ink}`}
              >
                <CalendarDays className="h-[18px] w-[18px] text-[#8a8a82]" strokeWidth={1.75} />
                <span className="underline decoration-[#cfcfc6] decoration-1 underline-offset-[5px] transition-colors group-hover:decoration-current dark:decoration-[#3a3a3a]">
                  Book a 30-minute call
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#a3a39b] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 dark:text-[#555]" />
              </a>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-[15px] text-[#3d3d39] dark:text-[#b8b8b0]">
                {links
                  .filter((link) => link.label !== "Email")
                  .map((link) => (
                    <li key={link.label}>
                      {link.external ? (
                        <a href={link.href} target="_blank" rel="noopener noreferrer" className={`${linkClass} inline-flex items-center gap-0.5`}>
                          {link.label}
                          <ArrowUpRight className="h-3.5 w-3.5 text-[#a3a39b] dark:text-[#555]" />
                        </a>
                      ) : link.href.startsWith("/") ? (
                        <Link href={link.href} className={linkClass}>
                          {link.label}
                        </Link>
                      ) : (
                        <a href={link.href} className={linkClass}>
                          {link.label}
                        </a>
                      )}
                    </li>
                  ))}
              </ul>
            </Section>
          </main>

          <footer className={`border-t border-[#ececea] py-10 text-[13.5px] leading-relaxed dark:border-[#1c1c1c] ${muted} ${columns}`}>
            <p>© {new Date().getFullYear()} {NAME}</p>
          </footer>
        </div>
        <VillageLauncher />
        <FounderChat />
      </div>
    </MotionConfig>
  )
}
