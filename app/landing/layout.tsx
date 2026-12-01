import type { Metadata } from "next"
import { openGraph } from "@/lib/site"

const title = "Ashwin Kumar Uma Sankar"
const description =
  "An earlier version of Ashwin Kumar Uma Sankar’s homepage."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/" },
  openGraph: openGraph("/", title, description),
  robots: { index: false, follow: true },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
