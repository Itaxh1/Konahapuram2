import type { Metadata } from "next"
import VillageExperience from "@/components/village/village-experience"
import { openGraph } from "@/lib/site"

const title = "Konahapuram, a 3D village of my work"
const description =
  "Walk through Ashwin Kumar Uma Sankar’s work as a small 3D village: HiringBae, Omi, A Tiger Cub, Oregon State, Agrosperity and his projects, with a guide who walks you to each one."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/village" },
  openGraph: openGraph("/village", title, description),
}

export default function VillagePage() {
  return (
    <main className="h-[100svh] w-full">
      <h1 className="sr-only">{title}</h1>
      <VillageExperience />
    </main>
  )
}
