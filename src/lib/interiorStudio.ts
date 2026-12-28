import { categories, isProductCustomizable, type CategoryId, type Product } from '../data/catalog'
import { formatPrice } from './currency'
import { quoteDesignSpace } from './designSpace'
import { getSizeLimits } from './pricing'
import { productReferencePaths, urlToDataUrl } from './visualise'
import { WHATSAPP_QUOTE_NUMBER } from './whatsapp'

export type StudioMode = 'empty' | 'renovate'

export const STUDIO_ROOMS = ['Auto detect', 'Living room', 'Bedroom', 'Kitchen', 'Dining room', 'Puja room', 'Entrance / foyer', 'Study / office']
export const STUDIO_STYLES = ['Designer choice', 'Modern minimal', 'Warm Indian', 'Luxury classic', 'Natural wood', 'Contemporary']

export type StudioItem = {
  productId: string
  placement: string
  reason: string
  widthFt: number
  heightFt: number
  depthFt: number
}

export type StudioPlan = {
  mode: StudioMode
  room: string
  summary: string
  existing: string
  spaceWidthFt: number
  spaceLengthFt: number
  ceilingFt: number
  style: string
  palette: string[]
  materials: string[]
  suggestions: string[]
  items: StudioItem[]
  renderBrief: string
}

const STUDIO_CATEGORIES: CategoryId[] = [
  'wardrobe',
  'kitchmock',
  'wall-panels',
  'temple',
  'doors',
  'leather-shutters',
  'sculpted-furniture',
  'live-edge-furniture',
]

const ROOM_FOCUS: Record<string, CategoryId[]> = {
  Kitchen: ['kitchmock', 'wall-panels', 'doors'],
  Bedroom: ['wardrobe', 'leather-shutters', 'wall-panels', 'doors', 'sculpted-furniture'],
  'Living room': ['wall-panels', 'live-edge-furniture', 'sculpted-furniture', 'doors', 'temple'],
  'Dining room': ['sculpted-furniture', 'live-edge-furniture', 'wall-panels', 'kitchmock'],
  'Puja room': ['temple', 'wall-panels', 'doors'],
  'Entrance / foyer': ['doors', 'wall-panels', 'live-edge-furniture', 'sculpted-furniture'],
  'Study / office': ['wall-panels', 'live-edge-furniture', 'wardrobe', 'doors'],
}

export function categoryName(id: string) {
  return categories.find((c) => c.id === id)?.name || id
}

export function isFixedPiece(product: Product) {
  return !isProductCustomizable(product)
}

export function studioLimits(product: Product) {
  const l = getSizeLimits(product.categoryId)
  if (product.categoryId === 'kitchmock') {
    const island = product.subcategoryId === 'island'
    return {
      ...l,
      defaultWidth: island ? 6 : 8,
      defaultHeight: island ? 3 : 6,
      defaultDepth: island ? 2.5 : 2,
      maxHeight: island ? 3.5 : 9,
    }
  }
  return l
}

const clamp = (v: number, min: number, max: number) =>
  Math.round(Math.min(max, Math.max(min, Number.isFinite(v) ? v : min)) * 10) / 10

export function fitItem(item: StudioItem, product: Product): StudioItem {
  const l = studioLimits(product)
  if (isFixedPiece(product)) {
    return { ...item, widthFt: l.defaultWidth, heightFt: l.defaultHeight, depthFt: l.defaultDepth }
  }
  return {
    ...item,
    widthFt: clamp(item.widthFt, l.minWidth, l.maxWidth),
    heightFt: clamp(item.heightFt, l.minHeight, l.maxHeight),
    depthFt: l.usesDepth ? clamp(item.depthFt, l.minDepth, l.maxDepth) : l.defaultDepth,
  }
}

export function studioCatalog(products: Product[], room: string) {
  const focus = ROOM_FOCUS[room] || STUDIO_CATEGORIES
  const perCategory = ROOM_FOCUS[room] ? 14 : 8
  return focus.flatMap((cat) => {
    const all = products.filter((p) => p.categoryId === cat && p.price > 0 && p.image)
    const step = Math.max(1, all.length / perCategory)
    const picked: Product[] = []
    for (let i = 0; i < all.length && picked.length < perCategory; i += step) picked.push(all[Math.floor(i)]!)
    return picked.map((p) => {
      const l = studioLimits(p)
      return {
        id: p.id,
        name: p.name,
        category: categoryName(p.categoryId),
        sub: p.subcategoryId,
        style: (p.style || []).slice(0, 3).join(', '),
        rooms: (p.rooms || []).slice(0, 3).join(', '),
        w: l.defaultWidth,
        h: l.defaultHeight,
        d: l.defaultDepth,
      }
    })
  })
}

export function itemPrice(product: Product, item: StudioItem) {
  if (isFixedPiece(product)) return product.price
  return quoteDesignSpace({
    product,
    width: item.widthFt,
    height: item.heightFt,
    depth: item.depthFt,
    buildScope: 'with-carcass',
  }).unitPrice
}

function roundMoney(n: number) {
  const step = n >= 50_000 ? 5000 : n >= 10_000 ? 1000 : 100
  return Math.max(step, Math.round(n / step) * step)
}

export function tentativeRange(amount: number) {
  if (amount <= 0) return null
  const low = roundMoney(amount * 0.9)
  const high = Math.max(roundMoney(amount * 1.15), low + (low >= 50_000 ? 5000 : 1000))
  return { low, high }
}

export function formatRange(amount: number, inr = false) {
  const r = tentativeRange(amount)
  if (!r) return '—'
  const f = (n: number) => (inr ? formatPrice(n, 'INR') : formatPrice(n))
  return `${f(r.low)} – ${f(r.high)}`
}

export function sizeLabel(item: Pick<StudioItem, 'widthFt' | 'heightFt' | 'depthFt'>) {
  return `${item.widthFt} × ${item.heightFt} × ${item.depthFt} ft`
}

/* ---------- API ---------- */

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/interior-studio${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error || 'The design service is unavailable right now.')
  return data
}

export async function studioStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/interior-studio')
    const data = (await res.json()) as { configured?: boolean }
    return Boolean(data.configured)
  } catch {
    return false
  }
}

export async function planSpace(input: {
  photo: string
  mode: StudioMode
  room: string
  style: string
  notes: string
  wallWidthFt?: number
  products: Product[]
}) {
  const { products, ...rest } = input
  const data = await post<{ plan: StudioPlan }>('/plan', {
    ...rest,
    room: input.room === STUDIO_ROOMS[0] ? '' : input.room,
    style: input.style === STUDIO_STYLES[0] ? '' : input.style,
    catalog: studioCatalog(products, input.room),
  })
  return data.plan
}

export async function renderSpace(input: {
  photo: string
  plan: StudioPlan
  products: Array<{ product: Product; item: StudioItem }>
  view?: 'photo' | 'overview'
  change?: string
}) {
  const refs = input.change
    ? []
    : (
        await Promise.all(
          input.products.slice(0, 3).map(async ({ product, item }) => {
            try {
              return {
                name: product.name,
                image: await urlToDataUrl(productReferencePaths(product).primary),
                placement: item.placement,
                size: sizeLabel(item),
              }
            } catch {
              return null
            }
          }),
        )
      ).filter(Boolean)
  const { plan } = input
  const brief = [
    `Room: ${plan.room}. Style: ${plan.style}.`,
    plan.palette.length ? `Palette: ${plan.palette.join(', ')}.` : '',
    plan.materials.length ? `Materials: ${plan.materials.join(', ')}.` : '',
    plan.renderBrief || plan.summary,
  ].join(' ')
  const { jobId } = await post<{ jobId: string }>('/render', {
    photo: input.photo,
    mode: plan.mode,
    brief,
    view: input.view || 'photo',
    change: input.change,
    products: refs,
  })
  const started = Date.now()
  while (Date.now() - started < 240_000) {
    await new Promise((r) => setTimeout(r, 2500))
    let data: { status?: string; image?: string; error?: string }
    try {
      const res = await fetch(`/api/interior-studio/render/${jobId}`)
      data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Render failed')
    } catch (err) {
      if (err instanceof SyntaxError || err instanceof TypeError) continue
      throw err
    }
    if (data.status === 'done' && data.image) return data.image
    if (data.status === 'error') throw new Error(data.error || 'Render failed')
  }
  throw new Error('The design took too long. Please try again.')
}

export function studioChat(input: {
  message: string
  context: string
  history: Array<{ role: 'user' | 'assistant'; text: string }>
}) {
  return post<{ reply: string; change?: string }>('/chat', input)
}

/* ---------- Order handoff ---------- */

export type OrderDraft = {
  source: string
  title: string
  summary: string
  lines: Array<{ name: string; size: string; range: string; productId?: string }>
  total: string
  details: string[]
}

const DRAFT_KEY = 'pbh-order-draft'
const DRAFT_IMAGE_KEY = 'pbh-order-draft-image'

export function saveOrderDraft(draft: OrderDraft, image?: string | null) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    sessionStorage.removeItem(DRAFT_IMAGE_KEY)
    if (image) sessionStorage.setItem(DRAFT_IMAGE_KEY, image)
  } catch {
    /* storage full: the text brief is enough */
  }
}

export function loadOrderDraft(): { draft: OrderDraft | null; image: string | null } {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    return {
      draft: raw ? (JSON.parse(raw) as OrderDraft) : null,
      image: sessionStorage.getItem(DRAFT_IMAGE_KEY),
    }
  } catch {
    return { draft: null, image: null }
  }
}

export function draftText(draft: OrderDraft | null) {
  if (!draft) return ''
  return [
    draft.title,
    draft.summary,
    ...draft.lines.map((l) => `• ${l.name} (${l.size}) — ${l.range}`),
    draft.total ? `Tentative total: ${draft.total}` : '',
    ...draft.details,
  ]
    .filter(Boolean)
    .join('\n')
}

export type OrderRequest = {
  name: string
  email: string
  phone: string
  city: string
  callTime: string
  notes: string
  brief: string
}

export async function submitOrder(req: OrderRequest): Promise<string | null> {
  try {
    const data = await post<{ id: string }>('/order', req)
    return data.id
  } catch {
    return null
  }
}

export function orderWhatsApp(req: OrderRequest, id?: string | null) {
  const text = [
    `Hi Priyabadal Homes, I want to confirm my order${id ? ` (${id})` : ''}.`,
    '',
    `Name: ${req.name}`,
    `Phone: ${req.phone}`,
    req.email ? `Email: ${req.email}` : '',
    req.city ? `City: ${req.city}` : '',
    req.callTime ? `Best time to call: ${req.callTime}` : '',
    '',
    req.brief,
    req.notes ? `\nNotes: ${req.notes}` : '',
  ]
    .filter((l, i, a) => l || (i > 0 && a[i - 1]))
    .join('\n')
  return `https://wa.me/${WHATSAPP_QUOTE_NUMBER}?text=${encodeURIComponent(text)}`
}
