import { ALSO_KNOWN_AS, DESCRIPTION, NAME, PROFILES, SITE_URL } from "@/lib/site"
import { ALL_PHOTOS, PORTRAIT_PHOTO, type Photo } from "@/lib/photos"

// Tells search engines who this site is about (schema.org Person, WebSite and ProfilePage),
// so a search for "Ashwin Kumar" or "Ashwin Kumar Uma Sankar" can show the right person and links.
// Every photo on the page is described too, credited to Ashwin, for image search and AI answers.

const imageObject = (photo: Photo) => ({
  "@type": "ImageObject",
  "@id": `${SITE_URL}${photo.src}`,
  contentUrl: `${SITE_URL}${photo.src}`,
  width: photo.width,
  height: photo.height,
  caption: photo.caption,
  description: photo.alt,
  creditText: NAME,
  creator: { "@id": `${SITE_URL}/#person` },
  copyrightNotice: NAME,
})
const person = {
  "@type": "Person",
  "@id": `${SITE_URL}/#person`,
  name: NAME,
  alternateName: ALSO_KNOWN_AS,
  url: SITE_URL,
  image: imageObject(PORTRAIT_PHOTO),
  description: DESCRIPTION,
  jobTitle: "Co-Founder & Product Engineer",
  worksFor: { "@type": "Organization", name: "HiringBae", url: "https://hiringbae.com" },
  alumniOf: [
    { "@type": "CollegeOrUniversity", name: "Oregon State University", url: "https://oregonstate.edu" },
    { "@type": "CollegeOrUniversity", name: "Hindustan Institute of Technology and Science", url: "https://hindustanuniv.ac.in" },
  ],
  hasCredential: [
    {
      "@type": "EducationalOccupationalCredential",
      name: "Master of Engineering in Computer Science",
      credentialCategory: "degree",
      recognizedBy: { "@type": "CollegeOrUniversity", name: "Oregon State University" },
    },
    {
      "@type": "EducationalOccupationalCredential",
      name: "Bachelor of Technology in Computer Science",
      credentialCategory: "degree",
      recognizedBy: { "@type": "CollegeOrUniversity", name: "Hindustan Institute of Technology and Science" },
    },
  ],
  homeLocation: { "@type": "Place", name: "Phoenix, Arizona" },
  knowsAbout: ["AI agents", "Model Context Protocol", "Retrieval", "Go", "Python", "TypeScript", "Swift", "Kubernetes", "PostgreSQL"],
  sameAs: [PROFILES.github, PROFILES.linkedin],
}

const graph = {
  "@context": "https://schema.org",
  "@graph": [
    person,
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: NAME,
      alternateName: ALSO_KNOWN_AS,
      inLanguage: "en",
      author: { "@id": `${SITE_URL}/#person` },
      publisher: { "@id": `${SITE_URL}/#person` },
    },
    {
      "@type": "ProfilePage",
      "@id": `${SITE_URL}/#profile`,
      url: SITE_URL,
      name: `${NAME}, portfolio`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      mainEntity: { "@id": `${SITE_URL}/#person` },
      primaryImageOfPage: { "@id": `${SITE_URL}${PORTRAIT_PHOTO.src}` },
      image: ALL_PHOTOS.map(imageObject),
    },
  ],
}

export function StructuredData() {
  return (
    <script
      type="application/ld+json"
      // the JSON is built from constants above; escaping "<" keeps it from ever closing the script tag
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, "\\u003c") }}
    />
  )
}
