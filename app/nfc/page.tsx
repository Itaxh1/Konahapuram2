import type { Metadata } from "next"
import type { ReactNode } from "react"
import Image from "next/image"
import Link from "next/link"
import { ArrowUpRight, CalendarDays, FileText, Github, Globe, Linkedin, MessageCircle, Sparkles, UserPlus } from "lucide-react"
import { CALENDLY_URL, PORTRAIT, PROFILES, SHORT_NAME, openGraph } from "@/lib/site"

// The page Ashwin's NFC card opens: save his contact in one tap, and every link in one place.
// The contact itself is public/ashwin-kumar.vcf; change it together with this page.

const title = "Contact card"
const description = "Save Ashwin Kumar's contact details, and find all his links in one place."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/nfc" },
  openGraph: openGraph("/nfc", title, description),
  robots: { index: false, follow: true },
}

const ink = "text-[#191919] dark:text-[#f2f2ee]"
const muted = "text-[#6b6b66] dark:text-[#8f8f8a]"
const pill =
  "flex h-12 items-center justify-center gap-2 rounded-full border border-[#e4e4e0] bg-white text-[15px] font-medium transition-colors hover:border-[#191919] dark:border-[#262626] dark:bg-[#0f0f0f] dark:hover:border-[#8f8f8a]"

type Row = { label: string; what: string; href: string; icon: ReactNode }

const tile = "h-[18px] w-[18px]"
const rows: Row[] = [
  { label: "LinkedIn", what: "My career, in full", href: PROFILES.linkedin, icon: <Linkedin className={tile} strokeWidth={1.75} /> },
  { label: "GitHub", what: "Everything I publish", href: PROFILES.github, icon: <Github className={tile} strokeWidth={1.75} /> },
  {
    label: "HiringBae",
    what: "The company I co-founded",
    href: "https://hiringbae.com",
    icon: <Image src="/logos/hiringbae.png" alt="" fill sizes="36px" className="object-cover" />,
  },
  { label: "Oz", what: "AI agents that debug API integrations", href: "https://tryoz.dev", icon: <Sparkles className={tile} strokeWidth={1.75} /> },
  { label: "Résumé", what: "One page, as a PDF", href: "/ashwin-kumar-uma-sankar-resume.pdf", icon: <FileText className={tile} strokeWidth={1.75} /> },
  { label: "My site", what: "My work, in stories and photos", href: "/", icon: <Globe className={tile} strokeWidth={1.75} /> },
]

export default function NfcPage() {
  return (
    <main className="min-h-[100svh] bg-white px-4 pb-14 pt-14 dark:bg-[#0a0a0a] sm:pt-20">
      <div className="mx-auto max-w-[26rem]">
        <header className="flex flex-col items-center text-center">
          <span className="relative h-24 w-24 overflow-hidden rounded-full bg-[#f3f3f1] dark:bg-[#141414]">
            <Image src={PORTRAIT} alt={SHORT_NAME} fill sizes="96px" priority className="object-cover object-[50%_30%]" />
          </span>
          <h1 className={`font-editorial mt-5 text-[32px] leading-[1.1] tracking-[-0.01em] ${ink}`}>{SHORT_NAME}</h1>
          <p className={`mt-2 text-[15px] ${ink}`}>Co-founder of HiringBae</p>
          <p className={`mt-1 text-[14px] ${muted}`}>AI engineer · Phoenix, Arizona</p>
        </header>

        <div className="mt-8 space-y-3">
          {/* a .vcf link opens the phone's own "add contact" sheet with everything filled in */}
          <a
            href="/ashwin-kumar.vcf"
            className="flex h-[52px] items-center justify-center gap-2.5 rounded-full bg-[#191919] text-[15.5px] font-medium text-white transition-opacity hover:opacity-90 dark:bg-[#f2f2ee] dark:text-[#0a0a0a]"
          >
            <UserPlus className="h-[18px] w-[18px]" strokeWidth={2} />
            Save to contacts
          </a>
          <div className="grid grid-cols-2 gap-3">
            {/* opens the chat on the home page, which lands in Ashwin's inbox; a full page load so the chat sees the #chat */}
            <a href="/#chat" className={`${pill} ${ink}`}>
              <MessageCircle className="h-[17px] w-[17px] text-[#8a8a82]" strokeWidth={1.75} />
              Message me
            </a>
            <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className={`${pill} ${ink}`}>
              <CalendarDays className="h-[17px] w-[17px] text-[#8a8a82]" strokeWidth={1.75} />
              Book a call
            </a>
          </div>
        </div>

        <ul className="mt-8 divide-y divide-[#ececea] overflow-hidden rounded-2xl border border-[#ececea] dark:divide-[#1f1f1f] dark:border-[#1f1f1f]">
          {rows.map((row) => {
            const inner = (
              <>
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#f3f3f1] text-[#3d3d39] dark:bg-[#161616] dark:text-[#b8b8b0]">
                  {row.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15px] font-medium ${ink}`}>{row.label}</span>
                  <span className={`block truncate text-[13px] ${muted}`}>{row.what}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#a3a39b] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 dark:text-[#555]" />
              </>
            )
            const rowClass = "group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-[#fafaf9] dark:hover:bg-[#111]"
            return (
              <li key={row.label}>
                {row.href === "/" ? (
                  <Link href={row.href} className={rowClass}>
                    {inner}
                  </Link>
                ) : (
                  <a href={row.href} target="_blank" rel="noopener noreferrer" className={rowClass}>
                    {inner}
                  </a>
                )}
              </li>
            )
          })}
        </ul>

        <p className={`mt-8 text-center text-[13px] ${muted}`}>
          <Link href="/" className="underline decoration-[#cfcfc6] underline-offset-4 hover:decoration-current dark:decoration-[#3a3a3a]">
            ashwin.fyi
          </Link>
        </p>
      </div>
    </main>
  )
}
