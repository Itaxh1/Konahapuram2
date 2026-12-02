"use client"

import Link from "next/link"
import Image from "next/image"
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
    period: "Sep — Nov 2026",
    story: [
      <>
        Omi makes an open-source AI wearable that 100,000+ people use. Its biggest problem was lost recordings, so I tracked down the three
        ways audio went missing and made the app keep it on the device until its transcript was saved.
      </>,
      <>
        Then I ran usability tests on the iOS app and rebuilt every component around what we saw. PostHog showed Tasks caused 25% of app
        exits, so Tasks, Conversations and Ask Omi went first.
      </>,
      <>
        The App Store rating climbed from 3.9 to 4.5. Behind the scenes, I also cut repeated LLM spend and set up AI review for every
        contributor pull request.
      </>,
    ],
    photos: [
      {
        src: "/photos/nyc-view.jpg",
        width: 1290,
        height: 710,
        alt: "Sunset over the Manhattan skyline and the East River, seen through an apartment window",
        caption: "Manhattan at sunset, from the window in New York.",
      },
      {
        src: "/photos/omi-pendant.jpg",
        width: 1400,
        height: 933,
        alt: "The white Omi pendant worn on a chain, by the water at sunset",
        caption: "The Omi pendant.",
      },
    ],
  },
  {
    company: "HiringBae",
    link: "https://hiringbae.com",
    role: "Co-Founder & Product Engineer",
    period: "Jan 2026 — Present",
    story: [
      <>
        I co-founded HiringBae to build{" "}
        <Keyword name="Oz" href="https://tryoz.dev">
          Oz
        </Keyword>
        , AI agents that fix SDK and API integrations. One debugs live failures against the docs for the exact version you&apos;re on, and
        asks before it changes anything. Another writes, tests and publishes SDKs in 7+ languages.
      </>,
      <>
        200+ developers use them from Claude Code, Cursor, Codex and Copilot. We have 10,000+ CLI installs and enterprise evaluations at
        Wells Fargo and Adyen.
      </>,
      <>
        Underneath, I built the retrieval layer in Go and Qdrant over 10,000+ SDK and API doc sources, with self-hosted embeddings and
        reranking that keep 200 concurrent requests under 10 seconds.
      </>,
    ],
    photos: [
      {
        src: "/photos/team.jpg",
        width: 1290,
        height: 960,
        alt: "Ashwin taking a selfie with two HiringBae teammates in matching hoodies",
        caption: "Team HiringBae.",
      },
      {
        src: "/photos/booth.jpg",
        width: 1290,
        height: 953,
        alt: "Ashwin and his teammates behind the HiringBae booth table",
        caption: "Behind the HiringBae booth.",
      },
    ],
  },
  {
    company: "Agrosperity Kivi",
    link: "https://agrosperity.com",
    role: "Founding Engineer",
    period: "Jun 2022 — Aug 2023",
    story: [
      <>
        Agrosperity Kivi lends to farmers. As a founding engineer in Chennai, I built 16 Java and Spring Boot modules serving 20,000+ monthly
        users and 5,000+ daily transactions, with lending rules kept as data so policy could change without a deploy.
      </>,
      <>
        I also built a satellite pipeline on Google Earth Engine that scored each farm&apos;s vegetation health and fed it straight into the
        Kivi credit score. And I owned the integrations, from Equifax to Razorpay.
      </>,
    ],
    photos: [
      {
        src: "/photos/pitch-win.jpg",
        width: 1080,
        height: 810,
        alt: "Ashwin, right, holding a large Pitch to Win cheque made out to Agrosperity Tech Solutions",
        caption: "Winning Pitch to Win with Agrosperity, Umagine Chennai 2023.",
      },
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
    (2025–2026), I built the Go and gRPC backend for Kintact, an end-to-end encrypted family app, using the Signal Protocol for messages
    and GCP for secure media and paid storage. I also shipped its iOS app.
  </>,
  <>
    At{" "}
    <Keyword name="Oregon State University" href="https://oregonstate.edu">
      Oregon State University
    </Keyword>{" "}
    (2024–2025), I rebuilt the university&apos;s websites in Angular and Drupal, with 40% faster page loads, 50% longer sessions and a 25%
    lower bounce rate.
  </>,
  <>
    In Professor Vincent Immler&apos;s lab, I moved{" "}
    <Keyword name="SCARR" href="https://github.com/decryptofy/scarr">
      SCARR
    </Keyword>
    , an open-source side-channel analysis framework, onto C++ and JIT-compiled code that runs over 300 GB+ of traces, work later used in a
    collaboration with Intel.
  </>,
  <>
    And at <Keyword name="Genworks Healthcare">Genworks Healthcare</Keyword> in 2022, before the AI era, I hand-wrote the SQL and ETL
    pipelines that pulled several data sources into one, powering its healthcare dashboards and automated reports.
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
      "Calling agents piloted with 3 HVAC companies in Phoenix.",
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
  { label: "Resume", href: "/ashwin-kumar-uma-sankar-resume.pdf", external: true },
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
type Photo = { src: string; width: number; height: number; alt: string; caption: string; crop?: number }

const photoColumns: Photo[][] = [
  [
    { src: "/photos/wander-1.jpg", width: 1050, height: 1400, crop: 4 / 5, alt: "Ashwin on the stone bridge in front of Multnomah Falls in Oregon", caption: "Multnomah Falls, Oregon" },
    { src: "/photos/aws-talk.jpg", width: 1400, height: 787, alt: "Ashwin holding a microphone and talking to a room of people with laptops", caption: "AWS Loft SFO" },
  ],
  [
    { src: "/photos/ride.jpg", width: 1105, height: 1113, alt: "Ashwin sitting on a motorcycle on a misty road", caption: "On the road" },
    { src: "/photos/wander-2.jpg", width: 1050, height: 1400, crop: 1, alt: "Ashwin beside a waterfall in the green forest at Silver Falls, Oregon", caption: "Silver Falls, Oregon" },
  ],
  [
    { src: "/photos/sunset-ride.jpg", width: 933, height: 1400, crop: 4 / 5, alt: "Ashwin in a helmet on a sport bike at the side of a road at sunset near Carmel-by-the-Sea, California", caption: "Carmel-by-the-Sea, California" },
    { src: "/photos/yc.jpg", width: 1290, height: 903, alt: "Ashwin and two friends standing beside a Y Combinator sign", caption: "At Y Combinator" },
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
            <p className={`mt-2 text-[14.5px] leading-[1.6] ${muted}`}>2022 — 2026</p>
          </header>
          <div>
            <div className={prose}>
              {earlier.map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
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

function Cards({ entries, single = false }: { entries: Entry[]; single?: boolean }) {
  const card =
    "group flex h-full flex-col rounded-2xl border border-[#ececea] bg-[#fafaf9] p-6 transition-all duration-300 dark:border-[#1f1f1f] dark:bg-[#111]"
  const hover = "hover:-translate-y-0.5 hover:border-[#dcdcd6] hover:bg-white hover:shadow-[0_14px_34px_-18px_rgba(0,0,0,0.22)] dark:hover:border-[#2c2c2c] dark:hover:bg-[#141414]"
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
          src="/photos/dewby-band.webp"
          alt="The Dewby band in black knit, with its ring of light on"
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
          Startup trips, a talk at the AWS Loft, and getting outside when I can.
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
      I studied computer science in two countries. I earned my Bachelor of Technology in Computer Science at{" "}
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

const nav: Array<{ label: string; href: string; external?: boolean; always?: boolean; button?: boolean }> = [
  { label: "Work", href: "#work", always: true },
  { label: "Projects", href: "#projects" },
  { label: "GitHub", href: "https://github.com/Itaxh1", external: true },
  { label: "LinkedIn", href: "https://linkedin.com/in/ashwinkumar99", external: true },
  { label: "Resume", href: "/ashwin-kumar-uma-sankar-resume.pdf", external: true, always: true, button: true },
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
                  <li
                    key={item.label}
                    // the Resume button always shows; Work drops out on the narrowest phones so the row fits
                    className={item.button ? "" : item.always ? "hidden min-[380px]:block" : "hidden sm:block"}
                  >
                    <a
                      href={item.href}
                      {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className={
                        item.button
                          ? "inline-flex h-8 items-center rounded-full border border-[#dcdcd6] px-3 sm:px-3.5 text-[#191919] transition-colors hover:border-[#191919] dark:border-[#2c2c2c] dark:text-[#f2f2ee] dark:hover:border-[#8f8f8a]"
                          : "transition-colors hover:text-[#191919] dark:hover:text-white"
                      }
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
                    src="/photos/portrait.jpg"
                    alt="Ashwin Kumar Uma Sankar, smiling, sitting on a lawn under a blue sky"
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
                    I&apos;m Ashwin. I build AI agents and the products around them.
                  </h1>

                  <div className="mt-9 space-y-6 text-[17.5px] leading-[1.75] text-[#3d3d39] dark:text-[#a8a8a2]">
                    <p>
                      I&apos;m from Chennai and live in Phoenix now. Most of my work has been at early-stage startups, before
                      there&apos;s a playbook, when the job is whatever needs doing and the call is often yours to make. That&apos;s
                      where I&apos;m happiest: building from zero and staying with a problem until it clicks.
                    </p>
                    <p>
                      I was a founding engineer at a farmer-lending startup in Chennai, then worked on{" "}
                      <Keyword name="Omi" href="https://www.omi.me">
                        Omi
                      </Keyword>
                      &apos;s AI wearable. Now I&apos;m a co-founder of{" "}
                      <Keyword name="HiringBae" href="https://hiringbae.com">
                        HiringBae
                      </Keyword>
                      , where we build{" "}
                      <Keyword name="Oz" href="https://tryoz.dev">
                        Oz
                      </Keyword>
                      , AI agents that debug SDK and API integrations. Off hours, I&apos;m at pitch events and founder meetups, or
                      contributing to{" "}
                      <Keyword name="Dewby" href="https://heydewby.com">
                        Dewby
                      </Keyword>
                      .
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
            <p className="mt-1 md:mt-0">Still learning. Still building. Trying to make useful things a little better each time.</p>
          </footer>
        </div>
        <VillageLauncher />
        <FounderChat />
      </div>
    </MotionConfig>
  )
}
