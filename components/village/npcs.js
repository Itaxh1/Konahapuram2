// The villagers who stand outside each building and tell you what Ashwin did there.
// They are characters in the game, not real colleagues: each one simply reads out the resume
// points for their building, from LOCATION_INFO.

import { LOCATION_INFO } from "./locations"

export const NPCS = {
  konohaVillage: {
    name: "Elder Hiro",
    title: "Village elder",
    at: [3.3, -12.2],
    robe: "#6b6f76",
    sash: "#c9a24a",
    hat: "elder",
    intro: "Welcome to Konahapuram, traveller. Sit a moment, and I'll tell you who Ashwin is.",
  },
  hiringbae: {
    name: "Mei",
    title: "HiringBae shopkeeper",
    at: [44.2, -2.3],
    robe: "#6d4bc4",
    sash: "#f1ece2",
    hat: "bun",
    intro: "Ah, you found HiringBae! Ashwin co-founded this place. Here's what he's building.",
    link: { label: "tryoz.dev", href: "https://tryoz.dev" },
  },
  omi: {
    name: "Kaito",
    title: "Omi workshop",
    at: [-44.2, 52.3],
    robe: "#2f5fb8",
    sash: "#1d1d1f",
    hat: "band",
    intro: "Ashwin spent the autumn of 2026 with us at Omi. Let me tell you what he fixed.",
    link: { label: "omi.me", href: "https://www.omi.me" },
  },
  atigercub: {
    name: "Ren",
    title: "A Tiger Cub",
    at: [22.4, -26.2],
    robe: "#d9822b",
    sash: "#3a2a1c",
    hat: "kasa",
    intro: "Ashwin built the backend for our family app, Kintact. Here's how.",
    link: { label: "atigercub.com", href: "https://atigercub.com" },
  },
  oregonState: {
    name: "Haruki",
    title: "Oregon State web team",
    at: [44.2, -52.3],
    robe: "#4b5563",
    sash: "#d97d3a",
    hat: "cap",
    intro: "Ashwin worked on our university websites while he studied here, and did research in Professor Immler's lab.",
    link: { label: "SCARR on GitHub", href: "https://github.com/decryptofy/scarr" },
  },
  agrosperity: {
    name: "Sora",
    title: "Agrosperity farmer",
    at: [44.2, 47.7],
    robe: "#4f7a3a",
    sash: "#e8d9b0",
    hat: "kasa",
    intro: "Ashwin was one of the first engineers at Agrosperity. Farmers like me got loans because of his work.",
    link: { label: "agrosperity.com", href: "https://agrosperity.com" },
  },
  projects: {
    name: "Aiko",
    title: "Market merchant",
    at: [2.6, 41.8],
    robe: "#b7791f",
    sash: "#2f2a24",
    hat: "band",
    intro: "Ashwin builds things on the side, too. Have a look at my stall.",
    link: { label: "github.com/Claw-Code", href: "https://github.com/Claw-Code" },
  },
  skills: {
    name: "Takeshi",
    title: "The smith",
    at: [6.1, -58.4],
    robe: "#5b4636",
    sash: "#2b2b2b",
    hat: "band",
    apron: true,
    intro: "Every tool Ashwin works with was forged right here. Here's his kit.",
  },
  education: {
    name: "Yuki",
    title: "Pagoda scholar",
    at: [-43.4, -47.5],
    robe: "#3b4a7a",
    sash: "#f1ece2",
    hat: "bun",
    intro: "Ashwin studied computer science for six years, in two countries. Here's where.",
  },
  certifications: {
    name: "Kenji",
    title: "Shrine keeper",
    at: [-39.4, 2.6],
    robe: "#f3efe6",
    sash: "#b8442c",
    hat: "eboshi",
    intro: "Ashwin earned these at the shrine back in 2022.",
  },
}

const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u{1F3FB}-\u{1F3FF}️‍]|\s)+/u

// Turn a building's resume text into lines the villager speaks, one point at a time.
export function dialogueFor(id) {
  const npc = NPCS[id]
  const info = LOCATION_INFO[id]
  if (!npc || !info) return null
  const lines = []
  let site = npc.link || null
  for (const raw of info.description.split("\n")) {
    const text = raw.replace(EMOJI, "").trim()
    if (!text) continue
    // the "🌐 site · site" line becomes the link at the end
    if (/^[\w.-]+\.(com|dev|me|ai|edu)\b/.test(text) && !text.includes(" ")) {
      if (!site) site = { label: text, href: `https://${text}` }
      continue
    }
    if (/^[\w.-]+\.(com|dev|me|ai)(\s·\s[\w.-]+\.(com|dev|me|ai))+$/.test(text)) continue
    lines.push(text)
  }
  return { npc, title: info.title, lines: [npc.intro, ...lines], skills: info.skills, site }
}

// Which villager is talking right now, so the 3D villager can gesture while the dialogue is open.
export const talking = { id: /** @type {string | null} */ (null) }
