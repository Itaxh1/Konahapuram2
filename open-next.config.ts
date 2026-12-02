import { defineCloudflareConfig } from "@opennextjs/cloudflare"

export default {
  ...defineCloudflareConfig(),
  // `npm run build` runs OpenNext, so OpenNext must call Next directly rather than the build script, or it would loop
  buildCommand: "npx next build",
}
