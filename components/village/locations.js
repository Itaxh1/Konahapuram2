// What each building in the village says about Ashwin's work, and where it stands.
// One source for the info panel, the player's location zones and the signposts.

export const LOCATION_INFO = {
  konohaVillage: {
    title: "The Summary Hall",
    description:
      "Co-Founder & Product Engineer at HiringBae, building Oz (tryoz.dev): AI agents that debug SDK and API integrations for developers.\nAlso: Product AI Engineer Intern at Omi, backend developer at A Tiger Cub, web developer at Oregon State, and founding engineer at Agrosperity Kivi.\nContributor to Dewby. Walk to each building to read more.",
    skills: ["AI Agents", "Go", "Python", "TypeScript", "Swift"],
  },
  hiringbae: {
    title: "HiringBae",
    description:
      "Co-Founder & Product Engineer (2026 - Present): Building Oz, two AI agents used by 200+ developers across Claude Code, Cursor, Codex and Copilot, with 10,000+ CLI installs and enterprise evaluations at Wells Fargo and Adyen.\n🛠️ Coding Agent: debugs live SDK and API failures against version-specific docs, with MCP tools and human approval gates\n📦 Solutions Engineer Agent: generates, tests and publishes SDKs in 7+ languages\n🔎 Version-aware retrieval over 10,000+ SDK and API doc sources on Go, NATS, S3, PostgreSQL and Qdrant\n⚡ Self-hosted Qwen embeddings and Jina reranking: 200 concurrent requests under 10s\n🌐 hiringbae.com · tryoz.dev",
    skills: ["AI Agents", "MCP", "Go", "Qdrant", "Kubernetes", "OpenTelemetry"],
  },
  atigercub: {
    title: "A Tiger Cub",
    description:
      "Backend Developer (Sep 2025 - Jan 2026): Built the Go and gRPC backend for Kintact, a private family social app.\n🔐 Signal Protocol end-to-end encryption, 2FA and secure media uploads\n🙂 Face tagging on the phone, so photo grouping never left the device\n📱 Shipped the React Native iOS client to App Store readiness\n💳 Stripe paid storage, with Redis-backed sync and rate limits on GCP\n🌐 atigercub.com",
    skills: ["Go", "gRPC", "Signal Protocol", "Redis", "React Native", "GCP"],
  },
  education: {
    title: "Education Pagoda",
    description:
      "🟧 Oregon State University - M.Eng in Computer Science (2023–2025) – GPA: 3.7\n🟦 Hindustan Institute of Technology and Science - BTech in Computer Science (2018–2022) – CGPA: 8.6",
    skills: ["Computer Science", "Oregon State University", "Hindustan Institute of Technology"],
  },
  oregonState: {
    title: "Oregon State University",
    description:
      "Web Developer (2024 - 2025): Angular 14 & Drupal 10 web revamp. Improved load times by 40%, session durations by 50%. Reduced bounce rate by 25% using Monsido.\n🔬 Research Assistant to Professor Vincent Immler (PACIFIC Lab): worked on SCARR, an open-source side-channel analysis framework, moving its LRA and cache-analysis paths to C++ and JIT-compiled Python over 300 GB+ traces, later used in an Intel collaboration.",
    skills: ["Angular 14", "Drupal 10", "Web Performance", "C++", "Python", "Numba"],
  },
  agrosperity: {
    title: "Agrosperity Kivi",
    description:
      "Founding Engineer (Jun 2022 - Aug 2023): Built 16 Java, Spring Boot, PostgreSQL and Kafka modules behind a farmer-lending platform with 20,000+ monthly users and 5,000+ daily transactions.\n🛰️ NDVI satellite pipeline on Google Earth Engine that fed the Kivi credit score\n🔗 Integrations: Equifax, Razorpay, DocuSign and SSO\n🌐 agrosperity.com",
    skills: ["Java", "Spring Boot", "Kafka", "PostgreSQL", "Google Earth Engine"],
  },
  omi: {
    title: "Omi",
    description:
      "Product AI Engineer Intern (Sep - Nov 2026): Python backend, Flutter app and native iOS for Omi, an open-source AI wearable with 100,000+ users.\n🎙️ Traced three ways recordings were lost, and kept audio on the device until the saved transcript confirms it\n💸 Cut repeated LLM spend by running recurring tasks in code\n🤖 AI code review harness for every contributor PR\n📊 Used PostHog to find churn (Tasks drove 25% of exits) and rebuilt Tasks, Conversations and Ask Omi\n📱 Lock Screen Live Activity, Home Screen widgets and map previews\n🌐 omi.me",
    skills: ["Python", "Flutter", "Swift", "PostHog", "LLM evals"],
  },
  projects: {
    title: "Projects Market",
    description:
      "🤝 Dewby (Contributor): A wearable that remembers what you say you'll do and gets it ready in the apps you already use. I work on its iPhone app and Go backend. heydewby.com\n🐾 CLAW Code: Open-source platform that turns prompts into playable 2D and 3D games. github.com/Claw-Code\n📈 Rexy: npm CLI that tracks Claude Code and Codex sessions to show why an agent run went wrong.\n💳 HivePay: A virtual card per AI agent, with SMS approval before any charge. Under review by Stripe.\n📞 HVAC Calling Solutions: a calling-agent pilot with 3 HVAC companies in Phoenix.",
    skills: ["SwiftUI", "Go", "TypeScript", "Three.js", "LangGraph", "Stripe"],
  },
  skills: {
    title: "Skill Forge",
    description:
      "Languages: Python, Go, TypeScript, SQL, C++, Swift, Dart\nAgents: LLM agents, MCP, tool calling, multi-step orchestration, evals\nRetrieval: Qdrant, embeddings, reranking, hybrid search, citations\nServing & ML: vLLM, Triton, Ray Serve, PyTorch, CUDA\nInfrastructure: AWS, GCP, Kubernetes, Docker, NATS, Kafka, PostgreSQL, Redis\nObservability: OpenTelemetry, Prometheus, Grafana",
    skills: ["Python", "Go", "TypeScript", "MCP", "Kubernetes", "PostgreSQL"],
  },
  certifications: {
    title: "Certification Shrine",
    description:
      "🎓 Cyber Security & Forensics (Wireshark, QRadar, SolarWinds) – 2022\n☁️ Google Cloud Essentials – Kubernetes, WAF, Monitoring – 2022",
    skills: ["Cyber Security", "Google Cloud", "Kubernetes", "Cloud Monitoring"],
  },
}

// x, z of each building's zone centre, and how close the player must be to read it
export const LOCATIONS = [
  { id: "konohaVillage", name: "Summary Hall", x: 0, z: 0, radius: 13 },
  { id: "hiringbae", name: "HiringBae", x: 50, z: 0, radius: 11 },
  { id: "omi", name: "Omi", x: -50, z: 50, radius: 11 },
  { id: "atigercub", name: "A Tiger Cub", x: 28, z: -28, radius: 10 },
  { id: "oregonState", name: "Oregon State", x: 50, z: -50, radius: 11 },
  { id: "agrosperity", name: "Agrosperity", x: 50, z: 50, radius: 11 },
  { id: "education", name: "Education", x: -50, z: -50, radius: 11 },
  { id: "skills", name: "Skill Forge", x: 8, z: -58, radius: 10 },
  { id: "projects", name: "Projects Market", x: 0, z: 50, radius: 13 },
  { id: "certifications", name: "Certifications", x: -46, z: 0, radius: 11 },
]
