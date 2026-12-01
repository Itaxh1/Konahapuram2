import type { Metadata } from "next"
import { openGraph } from "@/lib/site"

const title = "Project archive"
const description =
  "Projects by Ashwin Kumar Uma Sankar, with their code on GitHub: CLAW Code, TaskPilot, JobTracker, Emergency Exit System and more."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/projects" },
  openGraph: openGraph("/projects", title, description),
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
