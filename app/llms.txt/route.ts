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
    ...SITE_INDEX.flatMap((group) => [
      `## ${group.title}`,
      "",
      ...group.entries.map((entry) => `- [${entry.name}](${absolute(entry.href)}): ${entry.what}`),
      "",
    ]),
  ].join("\n")
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
