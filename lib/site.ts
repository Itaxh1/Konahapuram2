// One place for who the site is about, where it lives, and every page and link on it.
// Used by the page metadata, the structured data, the sitemap, llms.txt and the Index table.

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://ashwin.fyi").replace(/\/$/, "")

export const NAME = "Ashwin Kumar Uma Sankar"
export const SHORT_NAME = "Ashwin Kumar"
export const ALSO_KNOWN_AS = ["Ashwin Kumar", "Itaxh1"]

export const HEADLINE = "AI engineer and co-founder of HiringBae"
export const DESCRIPTION =
  "Ashwin Kumar Uma Sankar (Ashwin Kumar) is an AI engineer and the co-founder of HiringBae, where he builds Oz: AI agents that debug SDK and API integrations. Previously at Omi, A Tiger Cub, Oregon State University and Agrosperity. M.Eng in Computer Science from Oregon State University."

export const KEYWORDS = [
  "Ashwin Kumar",
  "Ashwin Kumar Uma Sankar",
  "Ashwin Kumar portfolio",
  "Ashwin Kumar AI engineer",
  "Ashwin Kumar HiringBae",
  "Ashwin Kumar Oregon State",
  "Ashwin Kumar Omi",
  "Itaxh1",
  "HiringBae",
  "Oz AI agents",
  "tryoz.dev",
  "AI agents engineer",
  "product engineer",
  "MCP",
  "Go",
  "Python",
  "TypeScript",
  "Konahapuram",
  "3D portfolio",
]

export const PROFILES = {
  github: "https://github.com/Itaxh1",
  linkedin: "https://www.linkedin.com/in/ashwinkumar99",
}

export const EMAIL = "ufoundashwin@gmail.com"

// a 30-minute call; left without a month so it always opens on the current one
export const CALENDLY_URL = "https://calendly.com/ufoundashwin/30min"

export const PORTRAIT = "/photos/portrait.jpg"

/** Degrees, as llms.txt and llms-full.txt state them (the home page says the same in prose). */
export const EDUCATION = [
  "Master of Engineering in Computer Science, Oregon State University (2023–2025), GPA 3.65/4",
  "Bachelor of Technology in Computer Science, Hindustan Institute of Technology and Science (2018–2022), CGPA 8.8/10",
]

export type IndexEntry = { name: string; what: string; href: string }
export type IndexGroup = { title: string; entries: IndexEntry[] }

/** Every page on this site and every place Ashwin's work lives, for the Index table and llms.txt. */
export const SITE_INDEX: IndexGroup[] = [
  {
    title: "On this site",
    entries: [
      { name: "Home", what: "Who I am, where I've worked, what I've built", href: "/" },
      { name: "Konahapuram", what: "My work as a 3D village you can walk through, with a guide", href: "/village" },
      { name: "Terminal", what: "This site as a command line", href: "/terminal" },
      { name: "Project archive", what: "Older projects, with their code", href: "/projects" },
      { name: "Résumé", what: "One page, as a PDF", href: "/ashwin-kumar-uma-sankar-resume.pdf" },
    ],
  },
  {
    title: "Code",
    entries: [
      { name: "GitHub", what: "Everything I publish", href: PROFILES.github },
      { name: "Konahapuram2", what: "The code for this site and the village", href: "https://github.com/Itaxh1/Konahapuram2" },
      { name: "CLAW Code", what: "Turns prompts into playable 2D and 3D games", href: "https://github.com/Claw-Code" },
      {
        name: "SCARR",
        what: "Side-channel analysis framework from Oregon State's PACIFIC Lab, where I was a research assistant",
        href: "https://github.com/decryptofy/scarr",
      },
      { name: "TaskPilot", what: "Task management with workflow automation", href: "https://github.com/Itaxh1/TaskPilot" },
      { name: "JobTracker", what: "Tracks job applications and interviews", href: "https://github.com/Itaxh1/JobTracker" },
      {
        name: "Emergency Exit System",
        what: "Emergency routing and automated alerts",
        href: "https://github.com/Itaxh1/Emergency-Exit-System",
      },
    ],
  },
  {
    title: "Elsewhere",
    entries: [
      { name: "LinkedIn", what: "My career, in full", href: PROFILES.linkedin },
      { name: "HiringBae", what: "The company I co-founded", href: "https://hiringbae.com" },
      { name: "Oz", what: "AI agents that debug SDK and API integrations", href: "https://tryoz.dev" },
      { name: "Dewby", what: "The wearable I contribute to", href: "https://heydewby.com" },
      { name: "Rexy", what: "Shows why a Claude Code or Codex run went wrong", href: "https://rexy.baememory.com" },
      { name: "HivePay", what: "A virtual card for each AI agent", href: "https://hivepay.ai" },
    ],
  },
]

/** The pages search engines should list, with how much each matters. */
export const SITEMAP_PAGES: Array<{ path: string; priority: number; changeFrequency: "weekly" | "monthly" }> = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/village", priority: 0.8, changeFrequency: "monthly" },
  { path: "/terminal", priority: 0.5, changeFrequency: "monthly" },
  { path: "/projects", priority: 0.5, changeFrequency: "monthly" },
]

/** The card shown when a link to the site is shared (app/opengraph-image.jpg). */
export const SHARE_IMAGE = {
  url: "/opengraph-image.jpg",
  width: 1200,
  height: 630,
  alt: "Ashwin Kumar, AI engineer and co-founder of HiringBae, building Oz: AI agents that debug SDK and API integrations",
}

/**
 * Open Graph fields every page shares; a page that sets its own openGraph replaces the parent's, so it spreads these.
 * The share image is named here too, since replacing the parent's openGraph also drops its image.
 */
export function openGraph(path: string, title: string, description: string) {
  return {
    type: "website" as const,
    siteName: NAME,
    locale: "en_US",
    url: path,
    title,
    description,
    images: [SHARE_IMAGE],
  }
}
