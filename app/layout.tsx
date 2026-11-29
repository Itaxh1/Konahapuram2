import type React from "react"
import "./globals.css"
import type { Metadata } from "next"
import { Inter, Playfair_Display } from "next/font/google"
import { ThemeProvider } from "@/components/theme-provider"

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" })
const display = Playfair_Display({ subsets: ["latin"], variable: "--font-display", display: "swap", style: ["normal", "italic"] })

export const metadata: Metadata = {
  title: "Ashwin Kumar Uma Sankar | Builder & Engineer",
  description: "Co-founder at HiringBae, building OZ. Full-stack engineer passionate about AI and meaningful products.",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable}`} suppressHydrationWarning>
      <body className="font-sans">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
