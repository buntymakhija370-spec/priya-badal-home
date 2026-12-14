import type { Product } from '../data/catalog'
import type { ReferenceInsight } from './designConsult'
import { productReferencePaths, urlToDataUrl } from './visualise'

export type DesignConsultStatus = {
  configured: boolean
  provider: 'openai' | 'gemini' | 'fal' | 'none'
  free: boolean
  chatModel?: string | null
  imageModel?: string | null
}

export async function fetchDesignConsultStatus(): Promise<DesignConsultStatus> {
  try {
    const res = await fetch('/api/design-consult')
    if (!res.ok) {
      return { configured: false, provider: 'none', free: true }
    }
    return (await res.json()) as DesignConsultStatus
  } catch {
    return { configured: false, provider: 'none', free: true }
  }
}

export async function analyzeDesignReference(input: {
  referenceDataUrl: string
  spaceDataUrl?: string
  prefer: string
  catalog: Array<{ id: string; name: string; subcategoryId: string; tagline?: string }>
}): Promise<ReferenceInsight | null> {
  try {
    const res = await fetch('/api/design-consult', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'analyze',
        referenceDataUrl: input.referenceDataUrl,
        spaceDataUrl: input.spaceDataUrl,
        prefer: input.prefer,
        catalog: input.catalog,
      }),
    })
    const data = (await res.json()) as { insight?: ReferenceInsight; error?: string }
    if (!res.ok || !data.insight) return null
    return data.insight
  } catch {
    return null
  }
}

export async function generateFreeDesignLooks(input: {
  spaceDataUrl: string
  dreamDataUrl?: string
  product: Product
  widthFt: number
  heightFt: number
  depthFt: number
  colourHex: string
  colourLabel: string
  notes?: string
}): Promise<{ lookA?: string; lookB?: string; error?: string; code?: string }> {
  try {
    const refs = productReferencePaths(input.product)
    const [productDataUrl, ...extraDataUrls] = await Promise.all([
      urlToDataUrl(refs.primary),
      ...refs.extras.slice(0, 1).map((src) => urlToDataUrl(src)),
    ])

    const res = await fetch('/api/design-consult', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'dual-visualise',
        spaceDataUrl: input.spaceDataUrl,
        dreamDataUrl: input.dreamDataUrl,
        productImageUrl: productDataUrl,
        productImageUrls: extraDataUrls,
        productName: input.product.name,
        categoryName: 'Preferred Wardrobe',
        colour: input.colourHex,
        colourLabel: input.colourLabel,
        widthFt: input.widthFt,
        heightFt: input.heightFt,
        depthFt: input.depthFt,
        notes: input.notes,
      }),
    })

    const data = (await res.json()) as {
      lookA?: string
      lookB?: string
      error?: string
      code?: string
    }
    if (!res.ok) {
      return { error: data.error || 'Visualise failed', code: data.code }
    }
    return { lookA: data.lookA, lookB: data.lookB }
  } catch {
    return { error: 'Network error while generating looks' }
  }
}
