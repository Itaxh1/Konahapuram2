/**
 * The chat on ashwin.fyi.
 *
 * A visitor writes in the chat box; the message is stored and emailed to Ashwin from chat@ashwin.fyi.
 * Every chat is one email thread. When Ashwin replies to that thread, Email Routing hands the reply to
 * this Worker, which stores it so it shows up in the visitor's chat (and, on Workers Paid, emails it to them).
 */
import PostalMime, { type Email, type Header } from "postal-mime"
import { EmailMessage } from "cloudflare:email"

type Sender = "visitor" | "ashwin"
type Conversation = {
  id: string
  tag: string
  created_at: number
  updated_at: number
  visitor_email: string | null
  page: string | null
  country: string | null
  thread_message_id: string | null
}
type MessageRow = { id: number; sender: Sender; body: string; created_at: number }

const MAX_LENGTH = 2000 // characters in one chat message
const DAILY_CAP = 50 // visitor messages per chat per day
const DAY = 24 * 60 * 60 * 1000
const TAG_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O or 1/I, so a tag reads cleanly in a subject line

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const cors = corsHeaders(request, env)
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors })

    try {
      if (url.pathname === "/config" && request.method === "GET") {
        return json({ emailsVisitors: emailsVisitors(env) }, 200, cors)
      }
      if (url.pathname === "/messages" && request.method === "GET") return await listMessages(url, env, cors)
      if (url.pathname === "/messages" && request.method === "POST") return await postMessage(request, env, cors)
      return json({ error: "Not found." }, 404, cors)
    } catch (err) {
      console.error("chat request failed", err)
      return json({ error: "Something went wrong. Please try again." }, 500, cors)
    }
  },

  async email(message, env) {
    const mail = await PostalMime.parse(await new Response(message.raw).arrayBuffer())
    const convo = await findConversation(env, mail, message.to)
    // mail to chat@ that isn't about a chat is passed on, so nothing is lost
    if (!convo) {
      await message.forward(env.OWNER_EMAIL)
      return
    }

    const from = (mail.from?.address ?? message.from).toLowerCase()
    const trusted = dmarcPassed(mail.headers)
    const body = replyText(mail)
    if (!body) return

    if (trusted && from === env.OWNER_EMAIL.toLowerCase()) {
      await addMessage(env, convo, "ashwin", body)
      if (emailsVisitors(env) && convo.visitor_email) {
        await emailVisitor(env, convo, body).catch((err) => console.error("email to visitor failed", err))
      }
      return
    }
    if (trusted && convo.visitor_email && from === convo.visitor_email) {
      // the visitor answered by email instead of in the chat
      await addMessage(env, convo, "visitor", body)
      await emailOwner(env, convo, body)
      return
    }
    // about a chat, but not from someone we can vouch for: let Ashwin judge it
    await message.forward(env.OWNER_EMAIL)
  },
} satisfies ExportedHandler<Env>

// ---------- HTTP ----------

async function listMessages(url: URL, env: Env, cors: Record<string, string>) {
  const id = url.searchParams.get("conversation") ?? ""
  const after = Number(url.searchParams.get("after")) || 0
  const convo = isId(id) ? await getConversation(env, id) : null
  if (!convo) return json({ error: "This chat has ended." }, 404, cors)
  const { results } = await env.DB.prepare(
    "SELECT id, sender, body, created_at FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id LIMIT 200",
  )
    .bind(id, after)
    .all<MessageRow>()
  return json({ messages: results.map(shape), email: convo.visitor_email }, 200, cors)
}

async function postMessage(request: Request, env: Env, cors: Record<string, string>) {
  const origin = request.headers.get("origin")
  if (!origin || !allowedOrigins(env).includes(origin)) return json({ error: "Not allowed." }, 403, cors)

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown"
  const { success } = await env.LIMIT.limit({ key: ip })
  if (!success) return json({ error: "That's a lot of messages at once. Give it a minute." }, 429, cors)

  let input: Record<string, unknown>
  try {
    input = (await request.json()) as Record<string, unknown>
  } catch {
    return json({ error: "Couldn't read that message." }, 400, cors)
  }
  // a hidden field people never fill in; bots do, and get a polite nothing
  if (typeof input.website === "string" && input.website.trim()) return json({ conversation: null, message: null }, 200, cors)

  const body = cleanText(typeof input.body === "string" ? input.body : "")
  if (!body) return json({ error: "Write a message first." }, 400, cors)
  if (body.length > MAX_LENGTH) return json({ error: `Keep it under ${MAX_LENGTH} characters.` }, 400, cors)

  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : ""
  if (email && !looksLikeEmail(email)) return json({ error: "That email doesn't look right." }, 400, cors)
  const page = typeof input.page === "string" ? input.page.slice(0, 300) : null

  const now = Date.now()
  let convo = typeof input.conversation === "string" && isId(input.conversation) ? await getConversation(env, input.conversation) : null

  if (convo) {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND sender = 'visitor' AND created_at > ?",
    )
      .bind(convo.id, now - DAY)
      .first<{ n: number }>()
    if ((recent?.n ?? 0) >= DAILY_CAP) return json({ error: "That's the limit for today. Email me instead?" }, 429, cors)
    if (email && email !== convo.visitor_email) {
      await env.DB.prepare("UPDATE conversations SET visitor_email = ? WHERE id = ?").bind(email, convo.id).run()
      convo.visitor_email = email
    }
  } else {
    convo = await createConversation(env, {
      visitor_email: email || null,
      page,
      country: typeof request.cf?.country === "string" ? request.cf.country : null,
    })
  }

  const saved = await addMessage(env, convo, "visitor", body)
  let emailed = true
  try {
    await emailOwner(env, convo, body)
  } catch (err) {
    // the message is saved either way; this only means Ashwin's inbox didn't get it
    emailed = false
    console.error("email to owner failed", err)
  }
  return json({ conversation: convo.id, message: shape(saved), emailed }, 200, cors)
}

// ---------- storage ----------

async function getConversation(env: Env, id: string) {
  return env.DB.prepare("SELECT * FROM conversations WHERE id = ?").bind(id).first<Conversation>()
}

async function createConversation(env: Env, fields: Pick<Conversation, "visitor_email" | "page" | "country">) {
  const now = Date.now()
  for (let attempt = 0; ; attempt++) {
    const convo: Conversation = { id: randomId(), tag: randomTag(), created_at: now, updated_at: now, thread_message_id: null, ...fields }
    try {
      await env.DB.prepare(
        "INSERT INTO conversations (id, tag, created_at, updated_at, visitor_email, page, country) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(convo.id, convo.tag, now, now, convo.visitor_email, convo.page, convo.country)
        .run()
      return convo
    } catch (err) {
      // a tag collision is one in a billion; try again once, then give up
      if (attempt >= 1) throw err
    }
  }
}

async function addMessage(env: Env, convo: Conversation, sender: Sender, body: string) {
  const now = Date.now()
  const row = await env.DB.prepare("INSERT INTO messages (conversation_id, sender, body, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(convo.id, sender, body, now)
    .first<{ id: number }>()
  await env.DB.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").bind(now, convo.id).run()
  return { id: row!.id, sender, body, created_at: now }
}

/** Remember an email we sent, so a reply to it can be matched back to its chat. */
async function rememberEmail(env: Env, convo: Conversation, messageId: string | undefined) {
  const id = bareId(messageId)
  if (!id) return
  await env.DB.prepare("INSERT OR IGNORE INTO email_ids (message_id, conversation_id) VALUES (?, ?)").bind(id, convo.id).run()
  if (!convo.thread_message_id) {
    await env.DB.prepare("UPDATE conversations SET thread_message_id = ? WHERE id = ? AND thread_message_id IS NULL").bind(id, convo.id).run()
    convo.thread_message_id = id
  }
}

async function findConversation(env: Env, mail: Email, to: string) {
  const ids = [mail.inReplyTo, mail.references]
    .flatMap((value) => (value ?? "").split(/\s+/))
    .map(bareId)
    .filter((id): id is string => Boolean(id))
  if (ids.length) {
    const marks = ids.map(() => "?").join(", ")
    const hit = await env.DB.prepare(`SELECT conversation_id FROM email_ids WHERE message_id IN (${marks}) LIMIT 1`)
      .bind(...ids)
      .first<{ conversation_id: string }>()
    if (hit) return getConversation(env, hit.conversation_id)
  }
  // otherwise the tag: in the subject ("… #K7Q2MX") or a plus address (chat+K7Q2MX@)
  const tag = /#([A-Z2-9]{6})\b/.exec(mail.subject ?? "")?.[1] ?? /\+([A-Za-z2-9]{6})@/.exec(to)?.[1]?.toUpperCase()
  if (!tag) return null
  return env.DB.prepare("SELECT * FROM conversations WHERE tag = ?").bind(tag).first<Conversation>()
}

// ---------- email ----------

function subjectFor(env: Env, convo: Conversation) {
  return `Chat on ${env.SITE} #${convo.tag}`
}

async function emailOwner(env: Env, convo: Conversation, body: string) {
  const who = convo.visitor_email ?? "A visitor"
  const where = [convo.country, convo.page].filter(Boolean).join(" · ")
  const tail = convo.visitor_email
    ? emailsVisitors(env)
      ? "Reply to this email and your answer appears in their chat, and in their inbox."
      : `Reply to this email and your answer appears in their chat. To write to them directly, email ${convo.visitor_email}.`
    : "Reply to this email and your answer appears in their chat."

  const text = `${body}\n\n— ${who}${where ? ` (${where})` : ""}\n\n${tail}\n`
  const html = page(`
    <p style="margin:0 0 18px;white-space:pre-wrap">${escapeHtml(body)}</p>
    <p style="margin:0;color:#6b6b66;font-size:13px">— ${escapeHtml(who)}${where ? ` · ${escapeHtml(where)}` : ""}</p>
    <p style="margin:6px 0 0;color:#6b6b66;font-size:13px">${escapeHtml(tail)}</p>`)

  await sendMail(env, convo, {
    to: env.OWNER_EMAIL,
    fromName: convo.visitor_email ? `${convo.visitor_email} via ${env.SITE}` : `Chat on ${env.SITE}`,
    subject: subjectFor(env, convo),
    text,
    html,
    owner: true,
  })
}

async function emailVisitor(env: Env, convo: Conversation, body: string) {
  const link = `https://${env.SITE}`
  const text = `${body}\n\n— Ashwin\n\nReply to this email, or carry on the chat at ${link}.\n`
  const html = page(`
    <p style="margin:0 0 18px;white-space:pre-wrap">${escapeHtml(body)}</p>
    <p style="margin:0;color:#6b6b66;font-size:13px">— Ashwin</p>
    <p style="margin:6px 0 0;color:#6b6b66;font-size:13px">Reply to this email, or carry on the chat at <a href="${link}" style="color:#191919">${env.SITE}</a>.</p>`)
  await sendMail(env, convo, {
    to: convo.visitor_email!,
    fromName: "Ashwin Kumar",
    subject: `Ashwin replied on ${env.SITE} #${convo.tag}`,
    text,
    html,
    owner: false,
  })
}

type Outgoing = { to: string; fromName: string; subject: string; text: string; html: string; owner: boolean }

/**
 * Sends one email in a chat's thread. Tries the structured Email Sending API first; for mail to Ashwin it falls back to
 * a raw MIME message, the original Email Routing way, so his copy still arrives on accounts without Email Sending.
 */
async function sendMail(env: Env, convo: Conversation, mail: Outgoing) {
  const thread = convo.thread_message_id ? `<${convo.thread_message_id}>` : null
  try {
    const result = await env.EMAIL.send({
      to: mail.to,
      from: { email: env.FROM_EMAIL, name: mail.fromName },
      replyTo: env.FROM_EMAIL,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      headers: thread ? { "In-Reply-To": thread, References: thread } : {},
    })
    await rememberEmail(env, convo, result?.messageId)
    return
  } catch (err) {
    if (!mail.owner) throw err
    console.warn("structured send failed, trying raw MIME", err)
  }
  const messageId = `<${crypto.randomUUID()}@${env.SITE}>`
  const raw = mime({ ...mail, from: env.FROM_EMAIL, messageId, thread })
  await env.EMAIL.send(new EmailMessage(env.FROM_EMAIL, mail.to, raw))
  await rememberEmail(env, convo, messageId)
}

function mime(m: Outgoing & { from: string; messageId: string; thread: string | null }) {
  const boundary = `chat_${crypto.randomUUID().replace(/-/g, "")}`
  const lines = [
    `From: ${encodeWord(m.fromName)} <${m.from}>`,
    `To: ${m.to}`,
    `Reply-To: ${m.from}`,
    `Subject: ${encodeWord(m.subject)}`,
    `Message-ID: ${m.messageId}`,
    `Date: ${new Date().toUTCString()}`,
  ]
  if (m.thread) lines.push(`In-Reply-To: ${m.thread}`, `References: ${m.thread}`)
  lines.push(
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(m.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64Lines(m.html),
    `--${boundary}--`,
    "",
  )
  return lines.join("\r\n")
}

/** Only trust a sender when Cloudflare's own check, the first Authentication-Results header, says DMARC passed. */
function dmarcPassed(headers: Header[]) {
  const first = headers.find((h) => h.key.toLowerCase() === "authentication-results")
  return Boolean(first && /^\s*mx\.cloudflare\.net\b/i.test(first.value) && /\bdmarc=pass\b/i.test(first.value))
}

/** The new part of an email reply: everything above the quoted message and the signature. */
function replyText(mail: Email) {
  const source = mail.text ?? htmlToText(mail.html ?? "")
  const text = "\n" + source.replace(/\r\n?/g, "\n")
  const cuts = [
    /\n[ \t]*On [^\n]*(\n[^\n]*)?\bwrote:[ \t]*\n/, // Gmail and Apple Mail, sometimes wrapped onto a second line
    /\n[ \t]*-{2,}\s*Original Message\s*-{2,}/i,
    /\n[ \t]*From: [^\n]+\n(?:[^\n]+\n)?[ \t]*(?:Sent|Date): /i, // Outlook
    /\n[ \t]*>/,
    /\n-- \n/,
  ]
  let end = text.length
  for (const cut of cuts) {
    const hit = cut.exec(text)
    if (hit && hit.index < end) end = hit.index
  }
  return cleanText(text.slice(0, end).replace(/\n\s*Sent from my \w+\s*$/i, "")).slice(0, 4000)
}

// ---------- helpers ----------

function page(inner: string) {
  return `<div style="font:15px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#191919">${inner}</div>`
}

function shape(row: MessageRow) {
  return { id: row.id, from: row.sender, body: row.body, at: row.created_at }
}

function cleanText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function htmlToText(html: string) {
  return html
    .replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, "\n")
    .replace(/<blockquote[\s\S]*$/i, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

function looksLikeEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{24}$/.test(value)
}

function randomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_")
}

function randomTag() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (b) => TAG_ALPHABET[b % TAG_ALPHABET.length]).join("")
}

function bareId(value: string | null | undefined) {
  const id = (value ?? "").trim().replace(/^<|>$/g, "")
  return id.includes("@") ? id : null
}

function emailsVisitors(env: Env) {
  return String(env.EMAIL_VISITORS) === "true"
}

function toBase64(value: string) {
  const bytes = new TextEncoder().encode(value)
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function encodeWord(value: string) {
  return /^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${toBase64(value)}?=`
}

function base64Lines(value: string) {
  return (toBase64(value).match(/.{1,76}/g) ?? []).join("\r\n")
}

function allowedOrigins(env: Env) {
  return env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim())
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("origin") ?? ""
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  }
  if (allowedOrigins(env).includes(origin)) headers["Access-Control-Allow-Origin"] = origin
  return headers
}

function json(data: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}
