import type { MetadataRoute } from "next"
import { SITE_URL } from "@/lib/site"

const PRIVATE = ["/api/", "/landing"]

// Everyone may crawl. The AI crawlers are also named one by one, so it's plain that search and answer
// engines (ChatGPT, Gemini, Claude, Perplexity, Copilot, Apple) are welcome to read and cite this site.
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "Google-Extended",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Bingbot",
  "Applebot",
  "Applebot-Extended",
  "CCBot",
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
