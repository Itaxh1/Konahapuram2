import { LOCATION_INFO } from "@/components/village/locations"
import { CALENDLY_URL, DESCRIPTION, EDUCATION, EMAIL, NAME, PROFILES, SITE_INDEX, SITE_URL } from "@/lib/site"
import { ALL_PHOTOS } from "@/lib/photos"

// The long version of /llms.txt, for AI assistants and answer engines: every role, project and photo
// in plain text. The roles come from the village's buildings, so the two never disagree.
export const dynamic = "force-static"

type Info = { title: string; description: string; skills: string[] }
const INFO = LOCATION_INFO as Record<string, Info>

const ROLES = ["hiringbae", "omi", "atigercub", "oregonState", "agrosperity"]
const EMOJI = /\p{Extended_Pictographic}️?\s*/gu

const linesOf = (id: string) => INFO[id].description.split("\n").map((line) => line.replace(EMOJI, "").trim()).filter(Boolean)

// a role: what it was, then the points under it
function role(id: string) {
  const [first, ...rest] = linesOf(id)
  return [`### ${INFO[id].title}`, "", first, ...rest.map((line) => `- ${line}`), "", `Skills: ${INFO[id].skills.join(", ")}`, ""]
}

// a list, such as the projects or the skills
const list = (id: string) => [...linesOf(id).map((line) => `- ${line}`), ""]

export function GET() {
  const absolute = (href: string) => (href.startsWith("/") ? `${SITE_URL}${href === "/" ? "" : href}` : href)
  const body = [
    `# ${NAME}`,
    "",
    `> ${DESCRIPTION}`,
    "",
    "Also known as Ashwin Kumar (and Itaxh1 on GitHub). Based in Phoenix, Arizona; from Chennai, India.",
    `Website: ${SITE_URL}`,
    "",
    "## Contact",
    "",
    `- Email: ${EMAIL}`,
    `- Book a 30-minute call: ${CALENDLY_URL}`,
    `- Message him on his site: ${SITE_URL}/#chat`,
    `- LinkedIn: ${PROFILES.linkedin}`,
    `- GitHub: ${PROFILES.github}`,
    "",
    "## Work",
    "",
    ...ROLES.flatMap(role),
    "## Projects",
    "",
    ...list("projects"),
    "## Skills",
    "",
    ...list("skills"),
    "## Education",
    "",
    ...EDUCATION.map((line) => `- ${line}`),
    "",
    "## Photos",
    "",
    ...ALL_PHOTOS.map((photo) => `- ${photo.caption} (${photo.alt}): ${SITE_URL}${photo.src}`),
    "",
    ...SITE_INDEX.flatMap((group) => [
      `## ${group.title}`,
      "",
      ...group.entries.map((entry) => `- [${entry.name}](${absolute(entry.href)}): ${entry.what}`),
      "",
    ]),
  ].join("\n")
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
