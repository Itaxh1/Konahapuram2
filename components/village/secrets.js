// Small things to find: walk up to one and press E. Some are inside the buildings, some are out
// in the village. The scene draws each one where it says; the page shows its message.

import { ROOMS } from "./interior-state"

const FORTUNES = [
  "大吉, great blessing: your next deploy goes green on the first try.",
  "中吉, middle blessing: the bug is in the last place you look. Look there first.",
  "小吉, small blessing: a user will reply to your cold email. Be ready.",
  "吉, blessing: the docs are wrong, but the SDK source is right.",
  "末吉, future blessing: ship it on Friday. Just this once.",
]

// [room id, x across, z deep] relative to the room's centre, so the rooms and this list agree
export const ROOM_SPOTS = {
  cat: ["konohaVillage", 5.8, 5.4],
  globe: ["education", 4.6, 1.2],
  anvil: ["skills", 2.4, 0.6],
  omikuji: ["certifications", -3.8, 1.6],
  miniature: ["projects", 0, 0.4],
  dewby: ["projects", -5.6, 2.6],
  note: ["hiringbae", -3.6, 1.8],
  pendant: ["omi", 0, 0.6],
  window: ["omi", 5.4, -0.6],
  plush: ["atigercub", 5.4, -1.0],
  beaver: ["oregonState", -4.2, 2.4],
  fields: ["agrosperity", -5.2, 0.6],
  gong: ["konohaVillage", -8.4, 0.8],
  tea: ["konohaVillage", 4.2, 3.2],
  whiteboard: ["hiringbae", 5.2, -2.6],
  mountains: ["oregonState", -5.8, -1.6],
  book: ["education", -6.5, 0],
  cap: ["education", 0.7, -0.4],
  bellows: ["skills", -4.4, 3.4],
  bell: ["certifications", 3.8, 1.6],
  phone: ["projects", 6.3, 2.2],
}

const at = (key) => {
  const [room, x, z] = ROOM_SPOTS[key]
  return { room, x: ROOMS[room].x + x, z: ROOMS[room].z + z }
}

export const SECRETS = [
  { id: "cat", ...at("cat"), r: 2.2, label: "Pet the cat", message: "The cat purrs and rolls over. It has guarded the summary since day one." },
  { id: "globe", ...at("globe"), r: 2.2, label: "Spin the globe", message: "You spin it from Chennai to Oregon. A long way to go for a Master's, and worth it." },
  { id: "anvil", ...at("anvil"), r: 2.4, label: "Strike the anvil", message: "Sparks fly. +1 Go. +1 patience." },
  { id: "omikuji", ...at("omikuji"), r: 2.2, label: "Draw a fortune", message: () => FORTUNES[Math.floor(Math.random() * FORTUNES.length)] },
  { id: "miniature", ...at("miniature"), r: 2.6, label: "Look closer", message: "It's a model of Konahapuram. There's a tiny traveller in it, standing at this very table." },
  { id: "dewby", ...at("dewby"), r: 2.2, label: "Try on the band", message: "The Dewby band's ring lights up: it remembers what you say you'll do." },
  { id: "note", ...at("note"), r: 2.2, label: "Read the sticky note", message: "\"Ask before changing anything.\" The first rule of Oz." },
  { id: "pendant", ...at("pendant"), r: 2.2, label: "Tap the pendant", message: "The Omi pendant blinks: listening. The audio stays on the phone until its transcript is saved." },
  { id: "window", ...at("window"), r: 2.2, label: "Look outside", message: "Manhattan at sunset, from the window in New York." },
  { id: "plush", ...at("plush"), r: 2.2, label: "Hug the tiger cub", message: "Squeak. Even this is end-to-end encrypted." },
  { id: "beaver", ...at("beaver"), r: 2.2, label: "Wave the pennant", message: "Go Beavs!" },
  { id: "fields", ...at("fields"), r: 2.4, label: "Study the map", message: "Every green field here was scored from space for the Kivi credit score." },
  { id: "gong", ...at("gong"), r: 2.4, label: "Strike the gong", sound: "gong", message: "BWONGGG. Every villager turns to look. Ashwin's here." },
  { id: "tea", ...at("tea"), r: 1.7, label: "Sip the tea", message: "Still warm. Someone was reading a stack trace here a minute ago." },
  { id: "whiteboard", ...at("whiteboard"), r: 2.2, label: "Read the whiteboard", message: "\"1. Reproduce it. 2. Read the source. 3. Fix it. 4. Tell the customer before they ask.\" Step 4 is underlined twice." },
  { id: "mountains", ...at("mountains"), r: 2.0, label: "Look at the painting", message: "The Cascades, painted on the one clear day of winter term." },
  { id: "book", ...at("book"), r: 2.0, label: "Pull out the book", message: "A worn SDK manual. In the margins, in pencil: \"wrong, read the source.\"" },
  { id: "cap", ...at("cap"), r: 1.6, label: "Try on the cap", message: "M.Eng in Computer Science, Oregon State, 2025. It still fits." },
  { id: "bellows", ...at("bellows"), r: 1.9, label: "Pump the bellows", sound: "fire", message: "The fire roars. It's been burning since the first hello world." },
  { id: "bell", ...at("bell"), r: 2.0, label: "Ring the bell", sound: "bell", message: "You ring it and clap twice. Wish made: no flaky tests this week." },
  { id: "phone", ...at("phone"), r: 1.8, label: "Answer the phone", message: "It's Hana: \"Lost? Press Q and I'll walk you anywhere.\"" },
  // out in the village
  { id: "postbox", x: 10.8, z: -76.5, r: 2.4, label: "Open the postbox", message: "A letter, addressed to you: \"Say hi: ufoundashwin@gmail.com\"" },
  { id: "vending", x: 5.6, z: 33, r: 2.4, label: "Buy a drink", message: "Ka-chunk. A cold can of matcha. Run speed feels higher already." },
  { id: "tanuki", x: -19.5, z: -21.5, r: 2.4, label: "Rub the tanuki's belly", message: "The tanuki grins. Good luck for the next pitch." },
  { id: "pondcat", x: 33.5, z: 31.5, r: 2.4, label: "Wake the cat", message: "It opens one eye, judges you, and goes back to sleep." },
  { id: "ramen", x: -8.2, z: -36, r: 2.6, label: "Order a bowl", message: "Miso ramen, extra egg, extra chashu. The chef says it's on the house for anyone who's read every building." },
  { id: "jizo", x: -4.4, z: -57.8, r: 2.8, label: "Leave a flower", message: "You leave a flower for the three Jizo. They watch over travellers, and now over you." },
  { id: "koi", x: 16.6, z: 26, r: 3.4, label: "Look for the golden koi", message: "It surfaces just once, gold as a coin, and winks. Make a wish." },
  // things you do rather than find: no place, counted when they happen
  { id: "jumper", achievement: true, message: "Twenty jumps. The villagers are impressed, and a little worried." },
  { id: "bow", achievement: true, message: "You bow, and they bow back. Good manners cost nothing here." },
  { id: "guest", achievement: true, message: "You've been inside every building. You know this village better than its villagers do." },
  { id: "owl", achievement: true, message: "Day, night, day, night. The lanterns are getting dizzy." },
  { id: "spar", achievement: true, message: "\"Hey! I'm on a customer call!\" The villager dusts off and forgives you. Mostly." },
  { id: "bandits", achievement: true, message: "The bandit camp is quiet. The village sleeps easy tonight. (They'll be back, they always are.)" },
  { id: "trained", achievement: true, message: "Twelve hits on the straw dummies. Your training is complete. For today." },
]

export const SECRET_COUNT = SECRETS.length + 1 // and the Konami code

export function secretMessage(secret) {
  return typeof secret.message === "function" ? secret.message() : secret.message
}
