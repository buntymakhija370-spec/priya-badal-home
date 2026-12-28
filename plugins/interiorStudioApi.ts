/**
 * Interior AI studio: read a room photo, plan the design, render it,
 * answer follow-up questions, and collect order requests for the team.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, resolve } from 'node:path'
import { falChat, falConfigured, falEditImage, getFalChatModel, getFalCreateModel, resolveFalImageUrl } from './falAi.ts'
import { geminiChat, geminiEditImage, getGeminiKey, loadInlineImage, type GeminiInlineImage } from './geminiAi.ts'
import { openaiChat, openaiConfigured, openaiInteriorLook } from './openaiAi.ts'

type Provider = 'openai' | 'gemini' | 'fal' | 'none'

function provider(): Provider {
  if (openaiConfigured()) return 'openai'
  if (getGeminiKey()) return 'gemini'
  if (falConfigured()) return 'fal'
  return 'none'
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(data))
}

async function readJson<T>(req: IncomingMessage, limit = 24_000_000): Promise<T> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buf.length
    if (size > limit) throw new Error('Photo is too large. Please try a smaller image.')
    chunks.push(buf)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as T
}

const str = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10
}
const list = (v: unknown, count: number, max = 160) =>
  Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, count) : []

function isPhoto(v: unknown): v is string {
  return typeof v === 'string' && /^data:image\/(jpeg|jpg|png|webp);base64,/.test(v) && v.length < 8_000_000
}

/* ---------- Spend guard for the free studio ---------- */

const usage = new Map<string, number[]>()
const HOUR = 60 * 60 * 1000

function clientId(req: IncomingMessage) {
  const cf = req.headers['cf-connecting-ip']
  return (Array.isArray(cf) ? cf[0] : cf) || req.socket.remoteAddress || 'unknown'
}

function allow(req: IncomingMessage, kind: 'text' | 'image' | 'order') {
  const limits = {
    text: Number(process.env.STUDIO_TEXT_PER_HOUR) || 60,
    image: Number(process.env.STUDIO_IMAGES_PER_HOUR) || 12,
    order: 10,
  }
  const key = `${kind}:${clientId(req)}`
  const now = Date.now()
  const recent = (usage.get(key) || []).filter((t) => now - t < HOUR)
  if (recent.length >= limits[kind]) {
    usage.set(key, recent)
    return false
  }
  recent.push(now)
  usage.set(key, recent)
  if (usage.size > 5000) {
    for (const [k, v] of usage) if (!v.some((t) => now - t < HOUR)) usage.delete(k)
  }
  return true
}

/* ---------- Provider helpers ---------- */

async function ask(opts: {
  system: string
  prompt: string
  images?: GeminiInlineImage[]
  history?: Array<{ role: 'user' | 'assistant'; text: string }>
  json?: boolean
}) {
  const p = provider()
  if (p === 'openai') return (await openaiChat(opts)).reply
  if (p === 'gemini') return (await geminiChat(opts)).reply
  const history = (opts.history || []).map((h) => `${h.role}: ${h.text}`).join('\n')
  return (await falChat({ system: opts.system, prompt: `${history}\n${opts.prompt}`, model: getFalChatModel() })).reply
}

const RENDER_STYLE =
  'Professional photorealistic 3D interior visualisation for Priyabadal Homes (India). Realistic Indian residential scale, correct perspective, soft natural lighting, contact shadows, believable materials. No people, text, logos, arrows, or watermarks.'

async function render(sources: string[], prompt: string) {
  const p = provider()
  if (p === 'fal') {
    const imageUrls = await Promise.all(sources.map((s, i) => resolveFalImageUrl(s, `studio-${i}.jpg`)))
    return (await falEditImage({ imageUrls, prompt: `${RENDER_STYLE} ${prompt}`, model: getFalCreateModel() })).imageUrl
  }
  const images = await Promise.all(sources.map((s) => loadInlineImage(s)))
  if (p === 'openai') return (await openaiInteriorLook({ images, prompt: `${RENDER_STYLE} ${prompt}` })).dataUrl
  return (await geminiEditImage({ images, prompt, system: RENDER_STYLE })).dataUrl
}

function friendlyError(err: unknown) {
  const raw = err instanceof Error ? err.message : 'Something went wrong'
  if (/insufficient_quota|quota|billing|balance|credit/i.test(raw)) {
    return { status: 429, code: 'AI_QUOTA', error: 'The design AI is temporarily out of credit. Our team can still help you directly.' }
  }
  if (/verif/i.test(raw)) {
    return { status: 503, code: 'AI_VERIFY', error: 'Image creation needs OpenAI organisation verification on the owner account.' }
  }
  if (/rate[- ]?limit/i.test(raw)) {
    return { status: 429, code: 'AI_BUSY', error: 'The design AI is busy. Please try again in a minute.' }
  }
  if (/timeout|aborted/i.test(raw)) {
    return { status: 504, code: 'AI_TIMEOUT', error: 'The design took too long. Please try again.' }
  }
  console.error('[interior-studio]', raw)
  return { status: 500, code: 'SERVER_ERROR', error: 'The design AI could not finish this request. Please try again.' }
}

/* ---------- Planning ---------- */

type CatalogItem = {
  id?: string
  name?: string
  category?: string
  sub?: string
  style?: string
  rooms?: string
  w?: number
  h?: number
  d?: number
}

type PlanBody = {
  photo?: string
  mode?: string
  room?: string
  style?: string
  notes?: string
  wallWidthFt?: number
  catalog?: CatalogItem[]
}

const PLAN_SYSTEM = [
  'You are the senior interior designer at Priyabadal Homes, an Indian maker of modular kitchens, wardrobes, wall panels, temples, doors and furniture.',
  'Study the customer photo and propose one complete, buildable design for that space.',
  'Choose 1 to 4 products from the CATALOG using exact ids. Pick only items that suit this room and fit the visible walls.',
  'Estimate dimensions in feet from visible cues such as doors (about 7 ft tall), ceiling height (about 9-10 ft), sockets and windows.',
  'Never mention prices or costs. The website calculates the tentative price.',
  'Write in simple, warm English for a homeowner.',
  'Return only a JSON object with these keys:',
  'room (string), summary (2-3 sentences describing the proposed design), existing (1 sentence about the current space),',
  'spaceWidthFt, spaceLengthFt, ceilingFt (numbers), style (string), palette (string[] max 4), materials (string[] max 5),',
  'suggestions (string[] max 5 practical layout, lighting and storage ideas),',
  'items (array of { productId, placement, widthFt, heightFt, depthFt, reason }),',
  'renderBrief (string, precise visual instructions for an image model).',
].join('\n')

async function plan(body: PlanBody) {
  const catalog = (body.catalog || []).filter((c) => c.id && c.name).slice(0, 120)
  const ids = new Set(catalog.map((c) => c.id))
  const lines = catalog
    .map((c) => [c.id, str(c.name, 80), str(c.category, 40), str(c.sub, 40), str(c.style, 60), str(c.rooms, 60), `${c.w}x${c.h}x${c.d}ft`].join(' | '))
    .join('\n')
  const mode = body.mode === 'renovate' ? 'renovate' : 'empty'
  const known = Number(body.wallWidthFt) > 0 ? num(body.wallWidthFt, 3, 40, 0) : 0
  const prompt = [
    mode === 'renovate'
      ? 'Project: RENOVATION of this existing furnished space. Replace or refresh what is there.'
      : 'Project: EMPTY SPACE. Furnish this bare area.',
    `Room type: ${str(body.room, 40) || 'detect from the photo'}`,
    `Preferred style: ${str(body.style, 60) || 'designer choice'}`,
    known ? `Customer measured the main wall as ${known} ft wide. Use this as the scale reference.` : '',
    body.notes ? `Customer wishes: ${str(body.notes, 600)}` : '',
    '',
    'CATALOG (id | name | category | type | style | rooms | typical size):',
    lines,
  ].filter(Boolean).join('\n')

  const reply = await ask({ system: PLAN_SYSTEM, prompt, images: [await loadInlineImage(body.photo!)], json: true })
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(reply.match(/\{[\s\S]*\}/)?.[0] || reply) as Record<string, unknown>
  } catch {
    throw new Error('Plan was not valid JSON')
  }

  const seen = new Set<string>()
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter((i): i is Record<string, unknown> => Boolean(i) && typeof i === 'object')
    .filter((i) => {
      const id = str(i.productId, 120)
      if (!ids.has(id) || seen.has(id)) return false
      seen.add(id)
      return true
    })
    .slice(0, 4)
    .map((i) => {
      const id = str(i.productId, 120)
      const c = catalog.find((x) => x.id === id)!
      return {
        productId: id,
        placement: str(i.placement, 140),
        reason: str(i.reason, 200),
        widthFt: num(i.widthFt, 0.5, 30, c.w || 6),
        heightFt: num(i.heightFt, 0.5, 14, c.h || 7),
        depthFt: num(i.depthFt, 0.1, 6, c.d || 2),
      }
    })

  return {
    mode,
    room: str(raw.room, 60) || str(body.room, 40) || 'Your space',
    summary: str(raw.summary, 700),
    existing: str(raw.existing, 300),
    spaceWidthFt: known || num(raw.spaceWidthFt, 3, 40, 10),
    spaceLengthFt: num(raw.spaceLengthFt, 3, 40, 12),
    ceilingFt: num(raw.ceilingFt, 6, 16, 10),
    style: str(raw.style, 80),
    palette: list(raw.palette, 4, 40),
    materials: list(raw.materials, 5, 60),
    suggestions: list(raw.suggestions, 5, 220),
    items,
    renderBrief: str(raw.renderBrief, 1500),
  }
}

/* ---------- Rendering jobs ---------- */

type RenderBody = {
  photo?: string
  mode?: string
  brief?: string
  change?: string
  view?: string
  products?: Array<{ name?: string; image?: string; placement?: string; size?: string }>
}

type Job = { status: 'pending' | 'done' | 'error'; image?: string; error?: string; code?: string; at: number }
const jobs = new Map<string, Job>()

function renderPrompt(body: RenderBody, products: NonNullable<RenderBody['products']>) {
  const refs = products
    .map((p, i) => `IMAGE ${i + 2} = "${str(p.name, 80)}" (${str(p.size, 60)}). Place it: ${str(p.placement, 140) || 'where it fits naturally'}. Match its design, finish and proportions.`)
    .join(' ')
  const change = str(body.change, 500)
  if (change) {
    return `IMAGE 1 is the current interior visualisation. Apply only this change: ${change}. Keep the same camera, room and remaining furniture. ${refs}`
  }
  if (body.view === 'overview') {
    return `IMAGE 1 is the customer's room. Create a 3D isometric cutaway overview of this same room, viewed from above at a 45 degree angle with the ceiling removed, showing the full layout and furniture placement. ${str(body.brief, 2000)} ${refs}`
  }
  const task =
    body.mode === 'renovate'
      ? 'IMAGE 1 is the customer\'s existing room. Renovate it: remove the old furniture and dated finishes that are being replaced, and install the new design.'
      : 'IMAGE 1 is the customer\'s empty space. Furnish and finish it with the new design.'
  return `${task} Keep the exact camera angle, walls, windows, doors and room proportions of IMAGE 1. ${str(body.brief, 2000)} ${refs} Add only subtle complementary decor.`
}

function startRender(body: RenderBody) {
  const now = Date.now()
  for (const [id, job] of jobs) if (now - job.at > 15 * 60 * 1000) jobs.delete(id)
  const products = (body.products || []).filter((p) => isPhoto(p.image)).slice(0, 3)
  const id = randomUUID()
  const job: Job = { status: 'pending', at: now }
  jobs.set(id, job)
  render([body.photo!, ...products.map((p) => p.image!)], renderPrompt(body, products))
    .then((image) => Object.assign(job, { status: 'done', image }))
    .catch((err) => {
      const e = friendlyError(err)
      Object.assign(job, { status: 'error', error: e.error, code: e.code })
    })
  return id
}

/* ---------- Chat ---------- */

type ChatBody = {
  message?: string
  context?: string
  history?: Array<{ role?: string; text?: string }>
}

const CHAT_SYSTEM = [
  'You are the Priyabadal Homes interior design consultant (India).',
  'Help the customer with layout, materials, finishes, colours, lighting and dimensions for their space.',
  'Reply in the customer\'s language in under 120 words.',
  'Only repeat the tentative price range given in the context. Never invent other prices or production costs.',
  'If the customer wants to buy or confirm, tell them to use the Confirm order button so our team can contact them.',
  'If the customer asks to change the look of the visualisation, end with a final line "RENDER: <short visual instruction>". Otherwise do not add that line.',
].join(' ')

/* ---------- Order requests ---------- */

export type StudioOrder = {
  id: string
  createdAt: string
  name: string
  email: string
  phone: string
  city: string
  callTime: string
  notes: string
  brief: string
}

const ORDER_PATH = resolve(process.cwd(), 'data/design-orders.json')

export function listStudioOrders(): StudioOrder[] {
  try {
    if (!existsSync(ORDER_PATH)) return []
    const rows = JSON.parse(readFileSync(ORDER_PATH, 'utf8')) as StudioOrder[]
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

function saveOrder(body: Partial<StudioOrder>) {
  const name = str(body.name, 80)
  const phone = str(body.phone, 20).replace(/[\s-]/g, '')
  const email = str(body.email, 120)
  if (name.length < 2 || !/^\+?\d{10,13}$/.test(phone)) return null
  const order: StudioOrder = {
    id: `PBH-${randomUUID().slice(0, 6).toUpperCase()}`,
    createdAt: new Date().toISOString(),
    name,
    email,
    phone,
    city: str(body.city, 80),
    callTime: str(body.callTime, 40),
    notes: str(body.notes, 800),
    brief: str(body.brief, 4000),
  }
  mkdirSync(dirname(ORDER_PATH), { recursive: true })
  writeFileSync(ORDER_PATH, JSON.stringify([order, ...listStudioOrders()].slice(0, 500), null, 2), 'utf8')
  return order
}

/* ---------- Router ---------- */

export async function handleInteriorStudio(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url || '/').split('?')[0] || '/'
  try {
    if (req.method === 'GET' && path === '/') {
      const p = provider()
      send(res, 200, { configured: p === 'openai' || p === 'gemini', provider: p })
      return
    }
    if (req.method === 'GET' && path.startsWith('/render/')) {
      const job = jobs.get(path.slice('/render/'.length))
      if (!job) {
        send(res, 404, { error: 'This render has expired. Please create it again.' })
        return
      }
      send(res, 200, { status: job.status, image: job.image, error: job.error, code: job.code })
      return
    }
    if (req.method !== 'POST') {
      send(res, 405, { error: 'Method not allowed' })
      return
    }

    if (path === '/order') {
      if (!allow(req, 'order')) {
        send(res, 429, { error: 'Too many requests. Please message us on WhatsApp.' })
        return
      }
      const order = saveOrder(await readJson<Partial<StudioOrder>>(req, 50_000))
      if (!order) {
        send(res, 400, { error: 'Please enter your name and a valid mobile number.' })
        return
      }
      send(res, 200, { ok: true, id: order.id })
      return
    }

    const p = provider()
    if (p !== 'openai' && p !== 'gemini') {
      send(res, 503, { error: 'The design AI is not connected yet.', code: 'MISSING_AI_KEY' })
      return
    }

    const tooMany = () =>
      send(res, 429, { error: 'You have reached the hourly limit for free designs. Our team can continue with you directly.', code: 'LIMIT' })

    if (path === '/plan') {
      const body = await readJson<PlanBody>(req)
      if (!isPhoto(body.photo)) {
        send(res, 400, { error: 'Please upload a JPG or PNG photo of your space.' })
        return
      }
      if (!allow(req, 'text')) return tooMany()
      send(res, 200, { plan: await plan(body), provider: p })
      return
    }

    if (path === '/render') {
      const body = await readJson<RenderBody>(req)
      if (!isPhoto(body.photo)) {
        send(res, 400, { error: 'Please upload a JPG or PNG photo of your space.' })
        return
      }
      if (!allow(req, 'image')) return tooMany()
      send(res, 202, { jobId: startRender(body) })
      return
    }

    if (path === '/chat') {
      const body = await readJson<ChatBody>(req, 100_000)
      const message = str(body.message, 1000)
      if (!message) {
        send(res, 400, { error: 'Please type a message.' })
        return
      }
      if (!allow(req, 'text')) return tooMany()
      const history = (body.history || []).slice(-12).map((h) => ({
        role: h.role === 'user' ? ('user' as const) : ('assistant' as const),
        text: str(h.text, 1200),
      }))
      const reply = await ask({
        system: `${CHAT_SYSTEM}\n\nCONTEXT:\n${str(body.context, 5000)}`,
        prompt: message,
        history,
      })
      const change = reply.match(/^\s*RENDER:\s*(.+)$/m)?.[1]?.trim()
      send(res, 200, { reply: reply.replace(/^\s*RENDER:.*$/m, '').trim(), change })
      return
    }

    send(res, 404, { error: 'Not found' })
  } catch (err) {
    const e = friendlyError(err)
    send(res, e.status, { error: e.error, code: e.code })
  }
}
