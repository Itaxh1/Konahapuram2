// AI agents can play the village too.
// - Browser agents (Playwright, browser-use, Chrome's WebMCP) drive it through window.konahapuram,
//   or through the WebMCP tools registered below.
// - Computer-use agents click the same buttons people do: Hana's phone lists every place.
// Agent mode (?agent in the URL, or a browser run by automation) keeps the graphics light, opens
// Hana's phone, and skips the walking and the typewriter, so an agent spends its time reading, not waiting.

import { LOCATION_INFO, LOCATIONS } from "./locations"
import { DESTINATIONS, playerPos } from "./tour"
import { dialogueFor } from "./npcs"

type Place = { id: string; name: string; x: number; z: number; radius: number }
const PLACES = LOCATIONS as Place[]
const INFO = LOCATION_INFO as Record<string, { title: string; skills: string[] }>
const BLURBS = DESTINATIONS as Record<string, { blurb: string }>

export function agentMode() {
  if (typeof window === "undefined") return false
  return new URLSearchParams(window.location.search).has("agent") || navigator.webdriver === true
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")

/** A place by its id, its name or its building's title: "hiringbae", "Skill Forge", "skills". */
export function findPlace(query: unknown): string | null {
  if (typeof query !== "string") return null
  const q = squash(query)
  if (!q) return null
  const hit =
    PLACES.find((p) => squash(p.id) === q || squash(p.name) === q || squash(INFO[p.id]?.title ?? "") === q) ??
    PLACES.find((p) => squash(p.name).includes(q) || squash(INFO[p.id]?.title ?? "").includes(q))
  return hit?.id ?? null
}

/** What the village tells the API about itself, read fresh on every call. */
export type Bridge = {
  ready: () => boolean
  failed: () => boolean
  talking: () => string | null
  walkingTo: () => string | null
  visited: () => string[]
  isDay: () => boolean
  /** start walking to a place; with skip, arrive at once */
  go: (id: string, skip: boolean) => void
  /** open the villager's story where you stand */
  talk: (id: string) => void
  close: () => void
  setDay: (day: boolean) => void
  /** step inside a building, or back out */
  enter: (id: string) => void
  leave: () => void
  inside: () => string | null
}

const nameOf = (id: string) => PLACES.find((p) => p.id === id)?.name ?? id
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function until(test: () => boolean, ms: number) {
  const end = Date.now() + ms
  while (!test()) {
    if (Date.now() > end) return false
    await sleep(100)
  }
  return true
}

const GOAL = "Hear the villager at every place. Each one tells you about a part of Ashwin's work."

export function createVillageApi(b: Bridge) {
  const progress = () => {
    const seen = b.visited()
    const left = PLACES.filter((p) => !seen.includes(p.id)).map((p) => p.name)
    return {
      visited: seen.map(nameOf),
      remaining: left,
      done:
        left.length === 0
          ? "You've heard every villager in Konahapuram. To reach Ashwin: ufoundashwin@gmail.com, or book a call at calendly.com/ufoundashwin/30min."
          : undefined,
    }
  }

  const story = (id: string) => {
    const d = dialogueFor(id) as { npc: { name: string; title: string }; title: string; lines: string[]; skills: string[]; site: { href: string } | null }
    return {
      place: nameOf(id),
      building: d.title,
      villager: `${d.npc.name}, ${d.npc.title}`,
      story: d.lines,
      skills: d.skills,
      link: d.site?.href,
      ...progress(),
    }
  }

  const ready = async () => {
    if (b.failed()) return
    if (!(await until(() => b.ready() || b.failed(), 60000))) throw new Error("The village is still loading. Try again in a moment.")
  }

  const placeOrError = (place: unknown) => {
    const id = findPlace(place)
    if (!id) throw new Error(`There's no place called "${String(place)}". Places: ${PLACES.map((p) => p.id).join(", ")}.`)
    return id
  }

  return {
    help() {
      return [
        "Konahapuram is a small 3D village of Ashwin Kumar's work. Each building is a job, his projects, his skills or his education, and a villager outside it tells you about it.",
        `Goal: ${GOAL}`,
        "konahapuram.places() lists every place.",
        "konahapuram.goTo(place) walks you there with Hana, the guide, and returns what the villager says. goTo(place, { walk: true }) walks the whole way instead of arriving at once.",
        "konahapuram.talk(place) hears a villager's story without walking there.",
        "konahapuram.look() says where you are, who's talking and which places you haven't heard yet.",
        "konahapuram.enter(place) steps inside a building; konahapuram.leave() steps back out. Every building has a room with things to find.",
        "konahapuram.close() closes the dialogue. konahapuram.setTime('day' | 'night') changes the time of day.",
        "To play by hand: WASD or the arrow keys walk, Shift runs, E talks, Q opens Hana's phone, Esc closes.",
      ].join("\n")
    },

    places() {
      const seen = b.visited()
      return PLACES.map((p) => ({ id: p.id, name: p.name, about: BLURBS[p.id]?.blurb ?? "", heard: seen.includes(p.id) }))
    },

    look() {
      const here = PLACES.map((p) => ({ p, d: Math.hypot(p.x - playerPos.x, p.z - playerPos.z) })).sort((a, b) => a.d - b.d)
      const at = here[0] && here[0].d <= here[0].p.radius ? here[0].p.name : null
      const talking = b.talking()
      const walking = b.walkingTo()
      const d = talking ? (dialogueFor(talking) as { npc: { name: string } } | null) : null
      return {
        loaded: b.ready(),
        at: at ?? (playerPos.z < -75 ? "the village gate" : "on the road"),
        nearest: here.slice(0, 3).map(({ p, d }) => ({ place: p.name, metres: Math.round(d) })),
        walkingTo: walking ? nameOf(walking) : null,
        talkingTo: talking && d ? `${d.npc.name} at ${nameOf(talking)}` : null,
        inside: b.inside() ? nameOf(b.inside() as string) : null,
        time: b.isDay() ? "day" : "night",
        goal: GOAL,
        ...progress(),
      }
    },

    async goTo(place: string, options: { walk?: boolean } = {}) {
      const id = placeOrError(place)
      await ready()
      if (b.failed()) {
        b.talk(id)
        return story(id)
      }
      b.close()
      b.go(id, !options.walk)
      // the villager starts talking once you're there
      if (!(await until(() => b.talking() === id, options.walk ? 120000 : 30000))) {
        return { place: nameOf(id), note: "Still on the way. Call konahapuram.look() to check, or goTo again without walk to arrive at once." }
      }
      return story(id)
    },

    talk(place: string) {
      const id = placeOrError(place)
      b.talk(id)
      return story(id)
    },

    close() {
      b.close()
      return "Closed."
    },

    async enter(place: string) {
      const id = placeOrError(place)
      await ready()
      b.close()
      b.enter(id)
      await until(() => b.inside() === id, 3000)
      return { inside: nameOf(id), note: "Walk around, or call konahapuram.leave() to go back out." }
    },

    async leave() {
      if (!b.inside()) return "You're already outside."
      b.leave()
      await until(() => b.inside() === null, 3000)
      return "You're back outside."
    },

    setTime(time: "day" | "night") {
      if (time !== "day" && time !== "night") throw new Error('Use "day" or "night".')
      b.setDay(time === "day")
      return `It's ${time} now.`
    },
  }
}

export type VillageApi = ReturnType<typeof createVillageApi>

type ToolHost = {
  registerTool: (
    tool: {
      name: string
      description: string
      inputSchema: object
      execute: (args: Record<string, unknown>) => Promise<unknown> | unknown
      annotations?: { readOnlyHint?: boolean }
    },
    options?: { signal?: AbortSignal },
  ) => unknown
}

const PLACE_ARG = {
  type: "object",
  properties: {
    place: { type: "string", enum: PLACES.map((p) => p.id), description: "Which place, by id" },
  },
  required: ["place"],
}

/** Offers the village to the browser's own agent through WebMCP, where the browser supports it. */
export function registerWebMcpTools(api: VillageApi, signal: AbortSignal) {
  const host = ((document as unknown as { modelContext?: ToolHost }).modelContext ??
    (navigator as unknown as { modelContext?: ToolHost }).modelContext) as ToolHost | undefined
  if (!host?.registerTool) return

  // errors go back to the agent as text it can act on
  const run = (fn: () => unknown) => async () => {
    try {
      return JSON.stringify(await fn())
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
  }
  const tools = [
    {
      name: "list_places",
      description: "List the places in Konahapuram, the 3D village of Ashwin Kumar's work, and which ones you've heard about.",
      inputSchema: { type: "object", properties: {} },
      execute: run(() => api.places()),
      annotations: { readOnlyHint: true },
    },
    {
      name: "look_around",
      description: "Where you are in the village, who's talking, and which places you haven't heard about yet.",
      inputSchema: { type: "object", properties: {} },
      execute: run(() => api.look()),
      annotations: { readOnlyHint: true },
    },
    {
      name: "go_to_place",
      description:
        "Hana, the guide, takes you to a place, and its villager tells you what Ashwin did there. Returns the villager's story.",
      inputSchema: {
        ...PLACE_ARG,
        properties: {
          ...PLACE_ARG.properties,
          walk: { type: "boolean", description: "Walk the whole way instead of arriving at once. Default false." },
        },
      },
      execute: (args: Record<string, unknown>) => run(() => api.goTo(String(args.place), { walk: args.walk === true }))(),
    },
    {
      name: "talk_to_villager",
      description: "Hear a place's villager tell their story without walking there.",
      inputSchema: PLACE_ARG,
      execute: (args: Record<string, unknown>) => run(() => api.talk(String(args.place)))(),
    },
    {
      name: "set_time_of_day",
      description: "Switch the village between day and night.",
      inputSchema: { type: "object", properties: { time: { type: "string", enum: ["day", "night"] } }, required: ["time"] },
      execute: (args: Record<string, unknown>) => run(() => api.setTime(args.time as "day" | "night"))(),
    },
  ]
  for (const tool of tools) {
    try {
      // registerTool returns a promise in some builds; a rejection just means this browser won't list the tool
      Promise.resolve(host.registerTool(tool, { signal })).catch(() => {})
    } catch {}
  }
}

declare global {
  interface Window {
    konahapuram?: VillageApi
  }
}
