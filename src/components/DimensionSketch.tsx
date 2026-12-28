/** Isometric sketch of the planned space with each item drawn to scale. */
type Block = { label: string; w: number; h: number; d: number }

const COLOURS = ['#a8714c', '#6f7f6a', '#c49a6c', '#7d6b8a']

export function DimensionSketch({
  width,
  length,
  ceiling,
  blocks,
}: {
  width: number
  length: number
  ceiling: number
  blocks: Block[]
}) {
  const iso = (x: number, y: number, z: number) => [(x - y) * 0.866, (x + y) * 0.5 - z] as const
  const poly = (pts: Array<readonly [number, number, number]>) =>
    pts.map(([x, y, z]) => iso(x, y, z).join(',')).join(' ')

  const corners = [
    iso(0, 0, ceiling),
    iso(width, 0, ceiling),
    iso(0, length, ceiling),
    iso(width, length, 0),
    iso(0, length, 0),
    iso(width, 0, 0),
  ]
  const xs = corners.map((c) => c[0])
  const ys = corners.map((c) => c[1])
  const pad = Math.max(width, length) * 0.16
  const minX = Math.min(...xs) - pad
  const minY = Math.min(...ys) - pad
  const vbW = Math.max(...xs) - minX + pad
  const vbH = Math.max(...ys) - minY + pad
  const font = vbW / 34

  // Lay items along the back wall, then the side wall.
  let alongBack = 0.3
  let alongSide = 0.3
  const placed = blocks.map((b, i) => {
    const w = Math.min(b.w, width)
    const h = Math.min(b.h, ceiling)
    const d = Math.max(0.15, Math.min(b.d, length))
    if (alongBack + w <= width || i === 0) {
      const x = Math.min(alongBack, Math.max(0, width - w))
      alongBack += w + 0.4
      return { ...b, x, y: 0, sx: w, sy: d, sz: h, colour: COLOURS[i % COLOURS.length]!, n: i + 1 }
    }
    const sw = Math.min(w, length)
    const y = Math.min(alongSide + 2.5, Math.max(0, length - sw))
    alongSide += sw + 0.4
    return { ...b, x: 0, y, sx: d, sy: sw, sz: h, colour: COLOURS[i % COLOURS.length]!, n: i + 1 }
  })

  const label = (x: number, y: number, z: number, text: string) => {
    const [px, py] = iso(x, y, z)
    return (
      <text x={px} y={py} fontSize={font} textAnchor="middle" fill="#3b3128" fontWeight={600}>
        {text}
      </text>
    )
  }

  return (
    <svg
      className="is-sketch"
      viewBox={`${minX} ${minY} ${vbW} ${vbH}`}
      role="img"
      aria-label={`3D dimension sketch of a ${width} by ${length} ft space`}
    >
      <polygon points={poly([[0, 0, 0], [width, 0, 0], [width, length, 0], [0, length, 0]])} fill="#efe5d8" stroke="#b9a894" strokeWidth={font / 10} />
      <polygon points={poly([[0, 0, 0], [width, 0, 0], [width, 0, ceiling], [0, 0, ceiling]])} fill="#f8f3ec" stroke="#b9a894" strokeWidth={font / 10} />
      <polygon points={poly([[0, 0, 0], [0, length, 0], [0, length, ceiling], [0, 0, ceiling]])} fill="#f3ece2" stroke="#b9a894" strokeWidth={font / 10} />
      {[...placed]
        .sort((a, b) => a.x + a.y - (b.x + b.y))
        .map((b) => {
          const { x, y, sx, sy, sz } = b
          const [tx, ty] = iso(x + sx / 2, y + sy / 2, sz)
          return (
            <g key={b.n} stroke="#fff" strokeWidth={font / 12}>
              <title>{`${b.label}: ${b.w} × ${b.h} × ${b.d} ft`}</title>
              <polygon points={poly([[x, y + sy, 0], [x + sx, y + sy, 0], [x + sx, y + sy, sz], [x, y + sy, sz]])} fill={b.colour} />
              <polygon points={poly([[x + sx, y, 0], [x + sx, y + sy, 0], [x + sx, y + sy, sz], [x + sx, y, sz]])} fill={b.colour} opacity={0.8} />
              <polygon points={poly([[x, y, sz], [x + sx, y, sz], [x + sx, y + sy, sz], [x, y + sy, sz]])} fill={b.colour} opacity={0.65} />
              <circle cx={tx} cy={ty - font} r={font * 0.8} fill="#1a1612" />
              <text x={tx} y={ty - font * 0.65} fontSize={font} textAnchor="middle" fill="#fff" stroke="none" fontWeight={700}>
                {b.n}
              </text>
            </g>
          )
        })}
      {label(width / 2, length + pad * 0.5, 0, `${width} ft`)}
      {label(width + pad * 0.5, length / 2, 0, `${length} ft`)}
      {label(0, length, ceiling + font * 0.6, `${ceiling} ft high`)}
    </svg>
  )
}
