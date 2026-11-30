/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // the résumé used to live at this address; old links keep working
  async redirects() {
    return [{ source: "/ash-resume-2025.pdf", destination: "/ashwin-kumar-uma-sankar-resume.pdf", permanent: true }]
  },
}

export default nextConfig
