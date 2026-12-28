import type { Product } from '../data/catalog'
import { formatPrice } from './currency'
import { quoteDesignSpace } from './designSpace'
import { getFinish, getThickness, type BuildScopeId } from './pricing'
import { WHATSAPP_QUOTE_NUMBER } from './whatsapp'

export type DesignLead = {
  name: string
  email: string
  phone: string
  savedAt: string
}

const LEAD_KEY = 'pbh-design-consult-lead'

export function loadDesignLead(): DesignLead | null {
  try {
    const raw = localStorage.getItem(LEAD_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DesignLead
    if (!parsed?.email || !parsed?.phone) return null
    return parsed
  } catch {
    return null
  }
}

export function saveDesignLead(lead: Omit<DesignLead, 'savedAt'>): DesignLead {
  const next: DesignLead = { ...lead, savedAt: new Date().toISOString() }
  try {
    localStorage.setItem(LEAD_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

export function clearDesignLead() {
  try {
    localStorage.removeItem(LEAD_KEY)
  } catch {
    /* ignore */
  }
}

export type PreferredWardrobeKind = 'hinged' | 'bifold' | 'walk-in' | 'any'

export const PREFERRED_WARDROBE_OPTIONS: {
  id: PreferredWardrobeKind
  label: string
  blurb: string
}[] = [
  {
    id: 'hinged',
    label: 'Hinged shutters',
    blurb: 'Classic openable doors — PU, laminate, or leatherite façades',
  },
  {
    id: 'bifold',
    label: 'Bifold',
    blurb: 'Folding shutters for tighter bedrooms',
  },
  {
    id: 'walk-in',
    label: 'Open / walk-in',
    blurb: 'Open wardrobe, dressing, LED niches',
  },
  {
    id: 'any',
    label: 'Not sure yet',
    blurb: 'AI will suggest from your Instagram / dream screenshot',
  },
]

export function wardrobeProductsForPrefer(
  products: Product[],
  prefer: PreferredWardrobeKind,
): Product[] {
  const wardrobes = products.filter((p) => p.categoryId === 'wardrobe')
  if (prefer === 'any') return wardrobes
  const matched = wardrobes.filter((p) => p.subcategoryId === prefer)
  return matched.length ? matched : wardrobes
}

export function roughWardrobeEstimate(input: {
  product: Product
  widthFt: number
  heightFt: number
  depthFt?: number
  finishId?: string
  thicknessId?: string
  buildScope?: BuildScopeId
}) {
  return quoteDesignSpace({
    product: input.product,
    width: input.widthFt,
    height: input.heightFt,
    depth: input.depthFt ?? 2,
    finishId: input.finishId,
    thicknessId: input.thicknessId,
    buildScope: input.buildScope ?? 'with-carcass',
  })
}

export type ReferenceInsight = {
  materials: string[]
  shutterType: string
  finishGuess: string
  styleNotes: string
  suggestedProductIds: string[]
  suggestedWidthFt?: number
  suggestedHeightFt?: number
  openOrClosed: 'open' | 'closed' | 'mixed' | 'unknown'
  summary: string
}

export function buildDesignerWhatsApp(input: {
  lead: DesignLead
  product?: Product
  prefer: PreferredWardrobeKind
  widthFt: number
  heightFt: number
  depthFt: number
  estimateInr?: number
  materials?: string[]
  shutterType?: string
  insightSummary?: string
  lookA?: string | null
  lookB?: string | null
}) {
  const preferLabel =
    PREFERRED_WARDROBE_OPTIONS.find((o) => o.id === input.prefer)?.label ||
    input.prefer
  const lines = [
    'Hi Priyabadal Homes — Talk to designer / Design Consult',
    '',
    `Name: ${input.lead.name}`,
    `Email: ${input.lead.email}`,
    `Phone: ${input.lead.phone}`,
    '',
    `Preferred wardrobe: ${preferLabel}`,
    input.product ? `Matched style: ${input.product.name}` : null,
    `Size (rough): ${input.widthFt} × ${input.heightFt} × ${input.depthFt} ft`,
    input.shutterType ? `Seen on reference: ${input.shutterType}` : null,
    input.materials?.length
      ? `Materials guessed: ${input.materials.join(', ')}`
      : null,
    input.estimateInr != null
      ? `Rough estimate (catalog guide): ${formatPrice(input.estimateInr, 'INR')}`
      : null,
    input.insightSummary ? `AI note: ${input.insightSummary}` : null,
    input.lookA?.startsWith('http') ? `Look A: ${input.lookA}` : null,
    input.lookB?.startsWith('http') ? `Look B: ${input.lookB}` : null,
    input.lookA?.startsWith('data:') ? 'I created two AI looks on the website.' : null,
    '',
    'I want to consult a designer and make this dream look real. Please call / WhatsApp me.',
  ].filter(Boolean) as string[]

  return `https://wa.me/${WHATSAPP_QUOTE_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`
}

export function estimateLineLabel(product: Product, unitPrice: number) {
  const finish = getFinish(product.defaultFinishId || 'pu')
  const thickness = getThickness(product.defaultThicknessId || '25')
  return `${product.name} · ${finish.name} · ${thickness.label} · guide ${formatPrice(unitPrice, 'INR')}`
}
