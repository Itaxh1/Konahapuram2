import type { Metadata } from "next"
import { openGraph } from "@/lib/site"

const title = "Contact"
const description =
  "Get in touch with Ashwin Kumar Uma Sankar."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/contact" },
  openGraph: openGraph("/contact", title, description),
  robots: { index: false, follow: true },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
