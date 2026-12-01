import type React from "react"
import "./globals.css"
import type { Metadata, Viewport } from "next"
import { Inter, Playfair_Display } from "next/font/google"
import { ThemeProvider } from "@/components/theme-provider"
import { StructuredData } from "@/components/structured-data"
import { DESCRIPTION, HEADLINE, KEYWORDS, NAME, PROFILES, SHORT_NAME, SITE_URL, openGraph } from "@/lib/site"

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" })
const display = Playfair_Display({ subsets: ["latin"], variable: "--font-display", display: "swap", style: ["normal", "italic"] })

const title = `${NAME} · ${HEADLINE}`

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: title, template: `%s · ${NAME}` },
  description: DESCRIPTION,
  applicationName: SHORT_NAME,
  authors: [{ name: NAME, url: SITE_URL }],
  creator: NAME,
  publisher: NAME,
  keywords: KEYWORDS,
  category: "technology",
  alternates: { canonical: "/" },
  openGraph: { ...openGraph("/", title, DESCRIPTION), type: "profile", firstName: "Ashwin Kumar", lastName: "Uma Sankar", username: "Itaxh1" },
  twitter: { card: "summary_large_image", title, description: DESCRIPTION },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  },
  formatDetection: { email: false, telephone: false, address: false },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        {/* ties this site to the same person's profiles */}
        <link rel="me" href={PROFILES.github} />
        <link rel="me" href={PROFILES.linkedin} />
      </head>
      <body className="font-sans">
        <StructuredData />
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
