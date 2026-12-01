import type { Metadata } from "next"
import { openGraph } from "@/lib/site"

const title = "Terminal"
const description =
  "Ashwin Kumar Uma Sankar’s portfolio as a command line: type a command to see his work, projects, GitHub activity and contact details."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/terminal" },
  openGraph: openGraph("/terminal", title, description),
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
