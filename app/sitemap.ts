import type { MetadataRoute } from "next"
import { SITEMAP_PAGES, SITE_URL } from "@/lib/site"
import { ALL_PHOTOS } from "@/lib/photos"

// The home page lists its photos too, so image search can find them.
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()
  return SITEMAP_PAGES.map((page) => ({
    url: `${SITE_URL}${page.path === "/" ? "" : page.path}`,
    lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
    ...(page.path === "/" ? { images: ALL_PHOTOS.map((photo) => `${SITE_URL}${photo.src}`) } : {}),
  }))
}
