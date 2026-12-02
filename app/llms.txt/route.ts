import { DESCRIPTION, NAME, SITE_INDEX, SITE_URL } from "@/lib/site"

// A plain-text summary of the site for AI assistants and search tools (the llms.txt convention).
export const dynamic = "force-static"

export function GET() {
  const absolute = (href: string) => (href.startsWith("/") ? `${SITE_URL}${href === "/" ? "" : href}` : href)
  const body = [
    `# ${NAME}`,
    "",
    `> ${DESCRIPTION}`,
    "",
    "Also known as Ashwin Kumar. Based in Phoenix, Arizona; from Chennai, India.",
    "",
    "## Education",
    "",
    "- Master of Engineering in Computer Science, Oregon State University (2023–2025), GPA 3.65/4",
    "- Bachelor of Technology in Computer Science, Hindustan Institute of Technology and Science (2018–2022), CGPA 8.8/10",
    "",
    "## Play Konahapuram (for AI agents)",
    "",
    "Konahapuram is Ashwin's work as a small 3D village. Each building is a job, his projects, his skills or his education, and a villager outside it tells you about it. The goal is to hear every villager.",
    "",
    `- Open ${SITE_URL}/village?agent for agent mode: light graphics, the guide's list of places already open, and no walking or text animations to wait for.`,
    "- With computer use: click a place in Hana's phone (Q opens it) and she takes you there. WASD or the arrow keys walk, E talks, Esc closes.",
    "- With browser automation: call `window.konahapuram.help()`, then `konahapuram.places()`, `await konahapuram.goTo(\"hiringbae\")` (returns the villager's story) and `konahapuram.look()`.",
    "- With WebMCP: the page registers the tools list_places, look_around, go_to_place, talk_to_villager and set_time_of_day.",
    `- To start at one place: ${SITE_URL}/village?place=omi`,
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
