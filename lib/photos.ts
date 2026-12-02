// Every photo on the home page and what it shows. The page draws them; the sitemap and the structured
// data list them, so search engines and image search know what each one is and whose it is.

export type Photo = { src: string; width: number; height: number; alt: string; caption: string }

export const PORTRAIT_PHOTO: Photo = {
  src: "/photos/portrait.jpg",
  width: 1050,
  height: 1400,
  alt: "Ashwin Kumar Uma Sankar, smiling, sitting on a lawn under a blue sky",
  caption: "Ashwin Kumar Uma Sankar, AI engineer and co-founder of HiringBae",
}

export const PHOTOS = {
  nycView: {
    src: "/photos/nyc-view.jpg",
    width: 1290,
    height: 710,
    alt: "Sunset over the Manhattan skyline and the East River, seen through an apartment window",
    caption: "Manhattan at sunset, from the window in New York.",
  },
  omiPendant: {
    src: "/photos/omi-pendant.jpg",
    width: 1400,
    height: 933,
    alt: "The white Omi pendant worn on a chain, by the water at sunset",
    caption: "The Omi pendant.",
  },
  team: {
    src: "/photos/team.jpg",
    width: 1290,
    height: 960,
    alt: "Ashwin taking a selfie with two HiringBae teammates in matching hoodies",
    caption: "Team HiringBae.",
  },
  booth: {
    src: "/photos/booth.jpg",
    width: 1290,
    height: 953,
    alt: "Ashwin and his teammates behind the HiringBae booth table",
    caption: "Behind the HiringBae booth.",
  },
  pitchWin: {
    src: "/photos/pitch-win.jpg",
    width: 1080,
    height: 810,
    alt: "Ashwin, right, holding a large Pitch to Win cheque made out to Agrosperity Tech Solutions",
    caption: "Winning Pitch to Win with Agrosperity, Umagine Chennai 2023.",
  },
  multnomah: {
    src: "/photos/wander-1.jpg",
    width: 1050,
    height: 1400,
    alt: "Ashwin on the stone bridge in front of Multnomah Falls in Oregon",
    caption: "Multnomah Falls, Oregon",
  },
  awsTalk: {
    src: "/photos/aws-talk.jpg",
    width: 1400,
    height: 787,
    alt: "Ashwin holding a microphone and talking to a room of people with laptops",
    caption: "AWS Loft SFO",
  },
  ride: {
    src: "/photos/ride.jpg",
    width: 1105,
    height: 1113,
    alt: "Ashwin sitting on a motorcycle on a misty road",
    caption: "On the road",
  },
  silverFalls: {
    src: "/photos/wander-2.jpg",
    width: 1050,
    height: 1400,
    alt: "Ashwin beside a waterfall in the green forest at Silver Falls, Oregon",
    caption: "Silver Falls, Oregon",
  },
  sunsetRide: {
    src: "/photos/sunset-ride.jpg",
    width: 933,
    height: 1400,
    alt: "Ashwin in a helmet on a sport bike at the side of a road at sunset near Carmel-by-the-Sea, California",
    caption: "Carmel-by-the-Sea, California",
  },
  yc: {
    src: "/photos/yc.jpg",
    width: 1290,
    height: 903,
    alt: "Ashwin and two friends standing beside a Y Combinator sign",
    caption: "At Y Combinator",
  },
  dewbyBand: {
    src: "/photos/dewby-band.webp",
    width: 1000,
    height: 1000,
    alt: "The Dewby band in black knit, with its ring of light on",
    caption: "Dewby, the wearable Ashwin contributes to",
  },
} satisfies Record<string, Photo>

/** The portrait first, then every other photo on the home page. */
export const ALL_PHOTOS: Photo[] = [PORTRAIT_PHOTO, ...Object.values(PHOTOS)]
