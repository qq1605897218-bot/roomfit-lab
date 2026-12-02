import { useId, useRef, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
import {
  clearanceZone,
  doorSector,
  ensuiteDoorSector,
  ensuiteRect,
  balconyRect,
  clampItem,
  mezzanineRect,
  stairGeometry,
  kitchenetteRect,
  STOVE_LABELS,
  notchRect,
  rectOf,
  snap,
  type CatalogItem,
  type FloorLevel,
  type Item,
  type Rect,
  type Report,
  type Room,
} from './model'

type PlanProps = {
  room: Room
  floor?: FloorLevel
  diagnostics: Report
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  onMove?: (id: string, x: number, y: number) => void
  grid?: boolean
  zones?: boolean
  zoom?: number
  centerOffset?: { x: number; y: number }
  svgRef?: Ref<SVGSVGElement>
}

const ink = '#74675a'
const wood = '#d1af85'
const seam = '#a58260'
const linen = '#fcf8f1'
const sage = '#a8aa93'
const outline = '#3d3934'
const metric = 'Consolas, Menlo, monospace'
const font = 'Inter, "Microsoft YaHei", "PingFang SC", sans-serif'

function Grain({ w, h, vertical = false }: { w: number; h: number; vertical?: boolean }) {
  const width = vertical ? h : w
  const height = vertical ? w : h
  return (
    <g
      transform={vertical ? `translate(${w},0) rotate(90)` : undefined}
      stroke={seam}
      opacity=".36"
      strokeWidth=".55"
      fill="none"
    >
      {Array.from({ length: Math.floor(height / 8) }, (_, i) => {
        const y = 5 + 8 * i,
          start = (i * 19 + 6) % Math.max(16, width * 0.4)
        return (
          <path
            key={i}
            d={`M${start} ${y} q${width * 0.12} -1.6 ${width * 0.24} -.25 t${width * 0.19} -.35`}
          />
        )
      })}
    </g>
  )
}

function Bed({ w, h }: { w: number; h: number }) {
  const pad = Math.min(w, h) * 0.036,
    pillowCount = w >= 135 ? 2 : 1
  const pw = (w - 5 * pad) / pillowCount,
    ph = h * 0.155,
    y = h * 0.071
  return (
    <g>
      <rect width={w} height={h} rx="3.5" fill={wood} />
      <rect
        x="1"
        y="1"
        width={w - 2}
        height={h * 0.048}
        rx="2"
        fill="#c9ad86"
        stroke={seam}
        strokeWidth=".9"
      />
      <rect
        x={pad}
        y={h * 0.055}
        width={w - 2 * pad}
        height={h * 0.91}
        rx="5"
        fill={linen}
        stroke="#a69f8b"
      />
      {Array.from({ length: pillowCount }, (_, i) => {
        const x = pad * 1.8 + i * (pw + pad * 0.8)
        return (
          <g key={i} transform={`translate(${x},${y}) rotate(${i % 2 ? 2 : -2} ${pw / 2} ${ph / 2})`}>
            <rect x=".9" y="1.5" width={pw} height={ph} rx="5" fill="#e2dccb" stroke="none" />
            <rect width={pw} height={ph} rx="4.6" fill="#fffcf1" stroke="#aaab98" />
            <rect
              x="2.5"
              y="2.5"
              width={Math.max(1, pw - 5)}
              height={Math.max(1, ph - 5)}
              rx="3.2"
              fill="none"
              stroke="#d9d5c4"
              strokeWidth=".65"
            />
            <path d={`M3 5 l4 3 m${pw - 17} ${ph - 15} l5 4`} stroke="#d1cbb8" fill="none" />
          </g>
        )
      })}
      <path
        d={`M${pad - 1} ${h * 0.263} Q${w * 0.28} ${h * 0.246} ${w * 0.51} ${h * 0.26} T${w - pad + 1} ${h * 0.252} V${h - pad * 1.6} Q${w - pad} ${h - pad} ${w - 2 * pad} ${h - pad} H${2 * pad} Q${pad - 1} ${h - pad} ${pad - 1} ${h - 2 * pad}Z`}
        fill="#eee9d9"
        stroke="#aaa592"
      />
      <path
        d={`M${pad} ${h * 0.302} Q${w * 0.33} ${h * 0.288} ${w * 0.53} ${h * 0.303} T${w - pad} ${h * 0.29}`}
        fill="none"
        stroke="#b8b4a1"
      />
      <path
        d={`M${w * 0.11} ${h * 0.315} q4 11 4 22 m${w * 0.69} ${h * 0.09} q-2 15 -7 22 M${w * 0.11} ${h * 0.81} q5 -13 9 -17`}
        fill="none"
        stroke="#d0cbb9"
        strokeWidth=".85"
      />
      <path
        d={`M${pad - 1} ${h * 0.705} Q${w * 0.3} ${h * 0.694} ${w * 0.52} ${h * 0.711} T${w - pad + 1} ${h * 0.703} V${h * 0.888} Q${w * 0.65} ${h * 0.902} ${w * 0.46} ${h * 0.889} T${pad - 1} ${h * 0.893}Z`}
        fill={sage}
        stroke="#809c83"
      />
      {[0.724, 0.864, 0.878].map((v) => (
        <path
          key={v}
          d={`M${pad} ${h * v} Q${w * 0.3} ${h * (v - 0.01)} ${w * 0.52} ${h * (v + 0.005)} T${w - pad} ${h * v}`}
          fill="none"
          stroke="#d3dfc8"
          strokeWidth="1"
        />
      ))}
      {Array.from({ length: Math.floor(w / 5) - 2 }, (_, i) => (
        <path key={i} d={`M${pad + i * 5} ${h * 0.895} l-.2 2.1`} stroke="#9bad8f" strokeWidth=".8" />
      ))}
    </g>
  )
}

function Desk({ w, h }: { w: number; h: number }) {
  // Stationery and a table lamp provide scale without adding another furniture footprint.
  const s = Math.min(w / 112, h / 56, 1.4)
  return (
    <g>
      <rect width={w} height={h} rx="3.2" fill="#b38b68" />
      <rect x="2" y="2" width={w - 4} height={h - 4} rx="2.3" fill="#bf9877" stroke="#ccad8b" strokeWidth=".8" />
      <Grain w={w} h={h} />
      <path d={`M2 ${h - 3} H${w - 2}`} stroke="#866447" fill="none" />
      <g transform={`translate(${w * 0.36} ${h * 0.42}) scale(${s})`} strokeWidth=".7">
        <rect x="-3" y="-3" width="44" height="18" rx="2.4" fill="#b4bbab" stroke="#9b9e8d" />
        <rect width="29" height="10.5" rx="1.7" fill="#eeeee1" stroke="#92998c" />
        {[2.4, 5, 7.6].map((y, i) => (
          <path
            key={i}
            d={`M2 ${y}h25`}
            stroke="#a2aa9c"
            strokeDasharray={i === 2 ? '5 1.2 13 1.2' : '1.9 1.3'}
            strokeWidth="1.35"
          />
        ))}
        <rect x="32.8" y="1" width="4.9" height="8" rx="2.3" fill="#f0f0e5" stroke="#92998c" />
      </g>
      <g
        transform={`translate(${w * 0.06},${h * 0.15}) scale(${s}) rotate(-7 12 8)`}
        stroke="#79887d"
        strokeWidth=".85"
      >
        <rect y="1.5" width="21" height="15" rx="1.5" fill="#e2e6cc" />
        <rect width="21" height="15" rx="1.4" fill="#b4c7ae" />
        <path d="M3 1v13m3-9h9m-9 3h6" fill="none" stroke="#809a84" />
      </g>
      <g transform={`translate(${w * 0.82},${h * 0.23}) scale(${s})`}>
        <circle r="7.7" fill="#bba886" stroke="#9a8b76" strokeWidth=".8" />
        <circle cx="-1" cy="-1.1" r="6.8" fill="#f4ede1" stroke="#8d9284" strokeWidth=".85" />
        <path d="M-1-1l-4-5 5-4" fill="none" stroke="#676e64" strokeWidth="1.6" />
        <ellipse
          cx="1.6"
          cy="-9.7"
          rx="4.3"
          ry="2.6"
          transform="rotate(-19 1.6 -9.7)"
          fill="#8d9d87"
          stroke="#62765f"
          strokeWidth=".8"
        />
      </g>
    </g>
  )
}

function Chair({ w, h }: { w: number; h: number }) {
  return (
    <g transform={`scale(${w / 64},${h / 64})`} strokeLinejoin="round">
      {[0, 72, 144, 216, 288].map((a) => (
        <g key={a} transform={`rotate(${a} 32 31)`}>
          <path d="M32 30l1 24" stroke="#58605a" strokeWidth="3.2" />
          <rect x="29.5" y="53" width="7" height="3.6" rx="1.8" fill="#525c56" stroke="none" />
        </g>
      ))}
      <path
        d="M14 17Q17 10 30 10h5q12 0 15 8l-1 21q0 7-7 9-10 3-21-1-6-2-7-8Z"
        fill="#94aaa0"
        stroke="#4c665d"
      />
      <path d="M17 19q3-7 14-6m12 30q-11 4-21 0" stroke="#c3d2c7" fill="none" />
      <rect x="8.3" y="19" width="5.2" height="22" rx="2.4" fill="#52665e" />
      <rect x="50.5" y="19" width="5.2" height="22" rx="2.4" fill="#52665e" />
      <path d="M13 47q17 8 37 0l.3 5q-19 10-38-.4Z" fill="#739184" stroke="#4c6559" />
    </g>
  )
}

function FurnitureDrawing({ item }: { item: CatalogItem }) {
  const w = item.width,
    h = item.depth
  if (w < 24 || h < 24) {
    const dw = Math.max(24, w),
      dh = Math.max(24, h)
    return (
      <g transform={`scale(${w / dw} ${h / dh})`}>
        <FurnitureDrawing item={{ ...item, width: dw, depth: dh }} />
      </g>
    )
  }
  switch (item.kind) {
    case 'bed':
      return <Bed w={w} h={h} />
    case 'desk':
      return <Desk w={w} h={h} />
    case 'chair':
      return <Chair w={w} h={h} />
    case 'shelf': {
      const colors = ['#859f94', '#c6ac85', '#e2dac1', '#ab8b77', '#abb5a5']
      return (
        <g>
          <rect width={w} height={h} rx="1.4" fill="#d5ba91" />
          <rect x="2.5" y="2.5" width={w - 5} height={h - 5} fill="#ad9576" stroke={seam} />
          {Array.from({ length: 9 }, (_, i) => {
            const x = w * (0.07 + i * 0.089 + (i > 4 ? 0.05 : 0)),
              y = h * (0.22 + (i % 3) * 0.06)
            return (
              <g key={i} transform={`rotate(${i === 4 ? -9 : 0} ${x} ${h * 0.85})`}>
                <rect
                  x={x}
                  y={y}
                  width={w * 0.074}
                  height={h * 0.84 - y}
                  rx=".5"
                  fill={colors[i % colors.length]}
                  stroke="#857962"
                  strokeWidth=".8"
                />
                <path d={`M${x + 1} ${h * 0.73}h${w * 0.074 - 2}`} stroke="#ece2c5" strokeWidth="1.1" />
              </g>
            )
          })}
          <path d={`M1 ${h - 2}H${w - 1}`} stroke="#e4cdab" strokeWidth="2" />
        </g>
      )
    }
    case 'wardrobe': {
      const sliding = item.catalogId === 'wardrobe-sliding'
      return (
        <g>
          <rect width={w} height={h} rx="1.8" fill="#decaaf" />
          <Grain w={w} h={h} />
          <rect
            x="2.8"
            y="2.8"
            width={w - 5.6}
            height={h - 5.6}
            rx=".8"
            stroke="#b5a28a"
            fill="none"
            strokeWidth=".7"
          />
          <path d={`M${w / 2} 1 V${h - 1} M1 ${h - 5}H${w - 1}`} fill="none" stroke="#9e8970" />
          {sliding && (
            <path
              d={`M2 ${h - 8}H${w * 0.55}v3m-7 1v2h${w * 0.45 + 4}`}
              fill="none"
              stroke="#aa9070"
              strokeWidth="1"
            />
          )}
          <path
            d={`M${w * 0.4} ${h - 7} h${w * 0.064} m${w * 0.075} 0 h${w * 0.064}`}
            fill="none"
            stroke="#746c5c"
            strokeWidth="1.8"
          />
        </g>
      )
    }
    case 'nightstand': {
      const s = Math.min(w, h) / 42
      return (
        <g>
          <rect width={w} height={h} rx="2" fill="#d9bb94" />
          <Grain w={w} h={h} />
          <path d={`M1 ${h - 5}H${w - 1}m${-w * 0.62} 2.2h${w * 0.24}`} fill="none" stroke="#9d8262" />
          <g transform={`translate(${w * 0.52} ${h * 0.43}) scale(${s})`} strokeWidth=".9">
            <circle cx="1" cy="2" r="10" fill="#c2aa86" stroke="none" />
            <circle r="9.4" fill="#ede6cd" stroke="#95967c" />
            <circle r="7.1" fill="#f8f4de" stroke="#bcb79b" />
            <circle r="1.5" stroke="none" fill="#a89f82" />
          </g>
        </g>
      )
    }
    case 'dining':
      return (
        <g transform={`scale(${w / 76} ${h / 76})`} strokeLinejoin="round">
          <circle cx="38" cy="38" r="37" fill="#c6a17a" stroke="#917659" strokeWidth="1.4" />
          <circle cx="38" cy="38" r="35.3" fill="#d9bc96" stroke="#e5cbaa" strokeWidth=".8" />
          <path d="M15 18q20 2 44-1M8 26q22 3 53 1M7 51q23-2 53 1m-39 10q17-2 29-.5" stroke="#b99770" strokeWidth=".7" fill="none" />
          <g transform="translate(44 28)">
            <circle r="10" fill="#f5eee2" stroke="#a39b89" /><circle cx=".3" cy="-.4" r="7.5" stroke="#d9cebb" fill="none" />
            <circle cx="-15" cy="-4" r="3.6" fill="#8c735c" stroke="#fcf3df" strokeWidth="1.5" />
          </g>
          <g transform="translate(25 48) rotate(-15)">
            <rect width="16" height="12" rx=".9" fill="#d1c3a7" stroke="#a6957b" />
            <path d="M4 3h8M4 5h5" stroke="#8b806e" fill="none" strokeWidth=".8" />
          </g>
        </g>
      )
    case 'sofa':
      return (
        <g>
          <rect width={w} height={h} rx="7" fill="#c5b59e" />
          {[0.09, 0.502].map((x) => (
            <rect
              key={x}
              x={w * x}
              y={h * 0.19}
              width={w * 0.405}
              height={h * 0.73}
              rx="5.5"
              fill="#eadfcb"
              stroke="#b5a58d"
            />
          ))}
          <rect x="1.8" y="2" width={w - 3.6} height={h * 0.2} rx="5" fill="#dfd1bb" stroke="#ac9a81" />
          {[0.01, 0.91].map((x) => (
            <rect
              key={x}
              x={w * x}
              y={h * 0.17}
              width={w * 0.08}
              height={h * 0.77}
              rx="4"
              fill="#dfd1bb"
              stroke="#ac9a81"
            />
          ))}
          <g transform={`translate(${w * .25} ${h * .37}) rotate(-13) scale(${Math.min(w / 150, h / 82)})`}>
            <path d="M-12-10Q0-8 12-10q-2 10 0 20-12-2-24 0 2-10 0-20Z" fill="#b39172" stroke="#9f8062" strokeWidth="1" />
            <path d="M-10-8l4 4m12 9 4 3" fill="none" stroke="#ceb396" />
          </g>
        </g>
      )
    case 'monitor':
      return (
        <g>
          <rect x={w * 0.32} y={h * 0.46} width={w * 0.36} height={h * 0.48} rx="2" fill="#a3aba7" />
          <rect x={w * 0.46} y={h * 0.18} width={w * 0.08} height={h * 0.55} rx="1.3" fill="#707e77" />
          <rect
            x=".6"
            y={h * 0.07}
            width={w - 1.2}
            height={h * 0.26}
            rx="2"
            fill="#485655"
            stroke="#37433d"
          />
          <path d={`M3 ${h * 0.29}H${w - 3}`} stroke="#99c2bd" />
        </g>
      )
    case 'mirror':
      return (
        <g>
          <rect width={w} height={h} rx="3" fill="#d5c1a4" />
          <rect x="3" y="3" width={w - 6} height={h - 6} rx="1" fill="#daebe6" stroke="#9eafa7" />
          <path
            d={`M${w * 0.2} ${h * 0.67}l${w * 0.13} ${-h * 0.23}m0 ${h * 0.33}l${w * 0.27} ${-h * 0.49}`}
            stroke="#f5ffff"
            fill="none"
          />
        </g>
      )
    case 'fridge':
      return (
        <g>
          <rect width={w} height={h} rx="3" fill="#d8e1da" />
          <rect x="3" y="2.5" width={w - 6} height={h - 7} rx="2" fill="#eaf0e9" stroke="#a8b8aa" />
          <path d={`M2 ${h - 5}H${w - 2} M${w * 0.19} ${h - 3}h${w * 0.29}`} stroke="#7b8e82" />
        </g>
      )
  }
}

function localTransform(item: Item) {
  const { x, y, width, height } = rectOf(item)
  return `translate(${x + (item.rotation === 90 || item.rotation === 180 ? width : 0)},${y + (item.rotation === 180 || item.rotation === 270 ? height : 0)}) rotate(${item.rotation})`
}

export function FurnitureSwatch({ item }: { item: CatalogItem }) {
  const pad = Math.max(item.width, item.depth) * .1
  return <svg viewBox={`${-pad} ${-pad} ${item.width + 2 * pad} ${item.depth + 2 * pad}`}
    aria-hidden="true" width="100%" height="100%" style={{ display: 'block' }}>
    <g stroke={ink} strokeWidth="1.35" strokeLinejoin="round" strokeLinecap="round"><FurnitureDrawing item={item} /></g>
  </svg>
}

type XY = [number, number]
type Segment = [XY, XY]

// Fixtures follow the exterior wall opposite the bathroom door. Local u measures
// distance away from that wall, v measures distance along it, in centimetres.
export function bathArchitecture(room: Room) {
  const rect = ensuiteRect(room)
  const door = ensuiteDoorSector(room)
  if (!rect || !door) return null
  const { corner, doorSide, hasWindow } = room.ensuite
  const sx = corner.endsWith('left') ? 1 : -1
  const sy = corner.startsWith('top') ? 1 : -1
  const ox = rect.x + (sx > 0 ? 0 : rect.width)
  const oy = rect.y + (sy > 0 ? 0 : rect.height)
  const vertical = doorSide === 'vertical'
  const reach = vertical ? rect.width : rect.height
  const run = vertical ? rect.height : rect.width
  const world = (u: number, v: number): XY =>
    vertical ? [ox + sx * u, oy + sy * v] : [ox + sx * v, oy + sy * u]
  const matrix = vertical ? `matrix(${sx} 0 0 ${sy} ${ox} ${oy})` : `matrix(0 ${sy} ${sx} 0 ${ox} ${oy})`
  const hinge = vertical ? (door.cy - oy) / sy : (door.cx - ox) / sx
  const latch = vertical ? (door.closedY - oy) / sy : (door.closedX - ox) / sx
  const walls: Segment[] = [
    [world(0, run), world(reach, run)],
    [world(reach, 0), world(reach, Math.min(hinge, latch))],
    [world(reach, Math.max(hinge, latch)), world(reach, run)],
  ]
  const shower = { width: Math.min(82, reach * 0.76), length: Math.min(83, run * 0.41), separated: room.ensuite.wetDrySeparated }
  const toilet = { width: Math.min(62, reach * 0.58), length: Math.min(38, run * 0.24), mid: run * 0.6 }
  const vanity = { width: Math.min(40, reach * 0.4), length: Math.min(49, run * 0.255), end: run - 3 }
  const window: Segment | null = hasWindow ? [world(0, run * 0.12), world(0, run * 0.42)] : null
  return { rect, door, matrix, world, reach, run, walls, shower, toilet, vanity, window }
}

export type BathGeometry = NonNullable<ReturnType<typeof bathArchitecture>>

function BathDrawing({
  bath,
  tile,
  blocked = false,
  mini = false,
}: {
  bath: BathGeometry
  tile: string
  blocked?: boolean
  mini?: boolean
}) {
  const { rect: r, door, matrix, shower: s, toilet: t, vanity: v } = bath
  const ink = '#687977'
  const arc = `M${door.closedX} ${door.closedY}A${door.r} ${door.r} 0 0 ${door.sweep} ${door.openX} ${door.openY}`
  const [labelX, labelY] = bath.world(bath.reach * 0.77, bath.run * 0.55)
  return (
    <g data-ensuite="plan" strokeLinejoin="round" strokeLinecap="round" pointerEvents="none">
      <title>独立卫浴 · 马桶、洗手盆和淋浴区</title>
      <rect x={r.x} y={r.y} width={r.width} height={r.height} fill="#d6ddda" />
      <rect x={r.x} y={r.y} width={r.width} height={r.height} fill={tile} />
      <g transform={matrix} fill="#f7fcfa" stroke={ink} strokeWidth={mini ? 2 : 1.1}>
        <g data-fixture="shower">
          <rect x="3" y="3" width={s.width - 3} height={s.length - 3} rx="1.5" fill="#bfceca" />
          <path
            d={`M4 4L${s.width * 0.49} ${s.length * 0.49}L${s.width - 2} 4 M4 ${s.length - 2}L${s.width * 0.49} ${s.length * 0.49}L${s.width - 2} ${s.length - 2}`}
            stroke="#93b9c0"
            fill="none"
            strokeWidth=".8"
          />
          <circle cx={s.width * 0.49} cy={s.length * 0.49} r={Math.min(3.2, s.width * 0.04)} fill="#e9f0ed" />
          {s.separated && <g data-fixture="shower-partition">
            <title>淋浴区黑框玻璃隔断</title>
            <path d={`M2 ${s.length}H${s.width}`} stroke="#283a38" strokeWidth="4.4" />
            <path d={`M4 ${s.length}H${s.width - 2}`} stroke="#bae1da" strokeWidth="1.7" />
          </g>}
          <path d={`M4 ${s.length * 0.32}h6l4 4`} fill="none" strokeWidth="2" />
          <circle cx="15" cy={s.length * 0.32 + 4} r="3.4" fill="#b3c6c5" />
        </g>
        <g
          data-fixture="toilet"
          transform={`translate(3 ${t.mid - t.length / 2}) scale(${t.width / 61} ${t.length / 38})`}
        >
          <path d="M9 7Q24 4 38 4C64 3 67 33 41 34Q22 35 9 30Z" />
          <ellipse cx="39" cy="19" rx="16.6" ry="11.2" fill="#deeaeb" />
          <path d="M29 19c0-7 15-10 19-4" stroke="#b4ccce" fill="none" />
          <rect x="1" y="1" width="13" height="36" rx="3" />
          <circle cx="7.5" cy="19" r="2.1" fill="#b6c8c8" strokeWidth=".65" />
        </g>
        <g
          data-fixture="vanity"
          transform={`translate(2 ${v.end - v.length}) scale(${v.width / 40} ${v.length / 48})`}
        >
          <rect width="40" height="48" rx="1.9" fill="#c0d6d1" />
          <rect x="2" y="2" width="36" height="44" rx="2" />
          <rect x="7" y="7" width="26" height="34" rx="11" fill="#d9e8e7" />
          <circle cx="17" cy="24" r="1.5" fill="#94a9a8" />
          <path d="M4 24h7.5" fill="none" strokeWidth="2.4" />
        </g>
      </g>
      {!mini && bath.run >= 130 && (
        <text
          x={labelX}
          y={labelY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#487077"
          fontSize="13"
          fontWeight="600"
          paintOrder="stroke"
          stroke="#d6ddda"
          strokeWidth="2"
        >
          独卫
        </text>
      )}
      {bath.walls.map(([a, b], i) => (
        <g key={i}>
          <path d={`M${a}L${b}`} stroke="#555953" strokeWidth={mini ? 5 : 4.4} strokeLinecap="butt" />
          <path d={`M${a}L${b}`} stroke="#aab2a9" strokeWidth="1.4" strokeLinecap="butt" />
        </g>
      ))}
      <path d={arc + `L${door.cx} ${door.cy}Z`} fill={blocked ? '#f6c0ae' : '#b5d5d2'} fillOpacity=".34" />
      <path
        d={arc}
        fill="none"
        stroke={blocked ? '#b84e37' : ink}
        strokeWidth={mini ? 2 : 1.15}
        strokeDasharray="3 2"
      />
      <path
        d={`M${door.cx} ${door.cy}L${door.openX} ${door.openY}`}
        stroke={blocked ? '#b84e37' : ink}
        strokeWidth="2.8"
      />
      <circle cx={door.cx} cy={door.cy} r="1.8" fill={ink} />
    </g>
  )
}

function BathWindow({ bath }: { bath: BathGeometry }) {
  if (!bath.window) return null
  const [a, b] = bath.window
  const path = `M${a}L${b}`
  return (
    <g data-fixture="bathroom-window" pointerEvents="none">
      <path d={path} stroke="#537e85" strokeWidth="7" />
      <path d={path} stroke="#e7f6f3" strokeWidth="5" />
      <path d={path} stroke="#94b9bc" strokeWidth="1.2" />
    </g>
  )
}

function TilePattern({ id }: { id: string }) {
  return (
    <pattern id={id} width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M32 0H0V32" stroke="#92a09a" fill="none" strokeWidth="1" />
      <path d="M1 31V1H31" fill="none" stroke="#eff1e9" strokeWidth=".85" />
    </pattern>
  )
}

function OakPlanks({ id }: { id: string }) {
  return <pattern id={id} width="63" height="146" patternUnits="userSpaceOnUse">
    <rect width="63" height="146" fill="#F7F3EB" />
    <rect width="21" height="146" fill="#ecdec8" opacity=".54" />
    <rect x="21" y="40" width="21" height="106" fill="#e9d7bc" opacity=".32" />
    <rect x="42" width="21" height="104" fill="#f1e3cd" opacity=".55" />
    <path d="M.3 0v146M21 0v146M42 0v146M0 .3h21M21 40h21M42 104h21" stroke="#c7ae8c" fill="none" strokeWidth=".7" opacity=".74" />
    <g stroke="#be9c72" strokeWidth=".5" fill="none" opacity=".3">
      <path d="M7 11q2 13 .5 33t1.5 26M15 91q-2 17 0 43M29 48q1 14-1 27t1 25M36 9q-1 12 .5 23M48 17q3 13 1 30t-.5 30M58 110q-2 10-1 24" />
      <path d="M10 61q4 7 1 13-3-6-1-13ZM50 59q1.5 5 .6 9" />
    </g>
  </pattern>
}

function LoftPlan({ room, floor, hatch, mini = false }: {
  room: Room; floor: FloorLevel; hatch?: string; mini?: boolean
}) {
  const deck = mezzanineRect(room)
  const { run, upperLanding, ascendsTo } = stairGeometry(room)
  const up = ascendsTo === 'top'
  const edge = up ? deck.y + deck.height : deck.y
  const voidY = up ? edge : 0
  const voidDepth = room.length - deck.height
  // An L-shaped exterior can shift the stair away from the wall. Keep glass on both sides of its opening.
  const notch = notchRect(room)
  const edgeWidth = notch && edge < notch.height ? notch.x : room.width
  const rails = [[0, run.x], [run.x + run.width, edgeWidth]].filter(([a, b]) => b > a)
  const labelSpan = rails.reduce((longest, span) => span[1] - span[0] > longest[1] - longest[0] ? span : longest, [0, 0])
  const railMid = (labelSpan[0] + labelSpan[1]) / 2
  const railLine = rails.map(([start, end]) => `M${start} ${edge}H${end}`).join(' ')
  const posts = rails.flatMap(([start, end]) => {
    const bays = Math.ceil((end - start) / 62)
    return Array.from({length: bays + 1}, (_, i) => start + (end - start) * i / bays)
  })
  const steps = Math.ceil((room.loft.firstFloorHeight + 15) / 18)
  const tread = run.height / steps
  const stairX = run.x + run.width / 2
  const arrowBase = run.y + run.height * (up ? .77 : .23)
  const arrowTip = run.y + run.height * (up ? .22 : .78)
  const height = (room.loft.totalHeight / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  return <g pointerEvents="none" data-loft-plan={floor} strokeLinejoin="round">
    {floor === 2 && <g data-loft-feature="void">
      <rect x="0" y={voidY} width={room.width} height={voidDepth} fill="#eeeae0" />
      {hatch && <rect x="0" y={voidY} width={room.width} height={voidDepth} fill={hatch} />}
      <text x={railMid} y={voidY + voidDepth / 2 - 2} fill="#787367" textAnchor="middle" fontSize="15" fontWeight="650" letterSpacing="2">挑空区</text>
      <text x={railMid} y={voidY + voidDepth / 2 + 18} fill="#807667" textAnchor="middle" fontSize="12">{height} m 落地窗</text>
    </g>}
    <g data-loft-feature="stairs" opacity={floor === 2 ? .78 : 1}>
      <rect {...run} fill="#cca47e" stroke="#8c7056" strokeWidth="1.4" />
      {Array.from({length: steps}, (_, i) => {
        const y = run.y + i * tread
        return <g key={i}>
          <rect x={run.x + 1} y={y + .75} width={run.width - 2} height={Math.max(.1,tread - 1.2)}
            fill={['#dabc95', '#d8b68d', '#e2c6a4'][i % 3]} />
          <path d={`M${run.x + 1} ${y + 1.25}h${run.width - 2}`} stroke="#f5e2c5" strokeWidth="1.2" />
        </g>
      })}
      <path d={`M${stairX} ${arrowBase}V${arrowTip}m-4 ${up ? 7 : -7} 4 ${up ? -7 : 7} 4 ${up ? 7 : -7}`}
        fill="none" stroke="#63513b" strokeWidth={mini ? 3 : 1.8} strokeLinecap="round" />
      {!mini && <text x={stairX} y={arrowBase + (up ? 13 : -6)} fontSize="11.5" fontWeight="700" fill="#624f3e" textAnchor="middle">UP</text>}
    </g>
    {floor === 1 ? <g data-loft-feature="projection">
      <path d={railLine} stroke="#927857" strokeWidth={mini ? 3 : 1.8} strokeDasharray="6 4" />
      {!mini && <text x={railMid} y={edge + (up ? -7 : 14)} textAnchor="middle" fill="#7d6851" fontSize="12.8" fontWeight="600"
        paintOrder="stroke" stroke="#f6f0e5" strokeWidth="3.2">2F 阁楼投影区</text>}
    </g> : <>
      <g data-loft-feature="glass-rail">
        <path d={railLine} fill="none" stroke="#4e5550" strokeWidth="4.4" />
        <path d={railLine} fill="none" stroke="#d8e3da" strokeWidth="2.1" />
        {posts.map(x => <rect key={x} x={x - 1.75} y={edge - 2.65} width="3.5" height="5.3" rx=".4" fill="#4c4c43" />)}
      </g>
      <g data-loft-feature="landing">
        <rect x={upperLanding.x + 2} y={upperLanding.y + 2} width={Math.max(1,upperLanding.width - 4)} height={Math.max(1,upperLanding.height - 4)}
          rx="2" fill="#fff9eb" fillOpacity=".5" stroke="#a58f71" strokeWidth="1" strokeDasharray="3 3" />
        <text x={upperLanding.x + upperLanding.width / 2} y={upperLanding.y + upperLanding.height / 2 + 4}
          textAnchor="middle" fill="#78654d" fontSize="12" fontWeight="600">楼梯口</text>
      </g>
    </>}
  </g>
}

type Wall = Room['door']['wall']

function wallMatrix(wall: Wall, w: number, h: number) {
  if (wall === 'bottom') return `matrix(1 0 0 -1 0 ${h})`
  if (wall === 'left') return 'matrix(0 1 1 0 0 0)'
  if (wall === 'right') return `matrix(0 1 -1 0 ${w} 0)`
  return ''
}

export type WallRun = { wall: Wall; start: number; end: number; inset: number }

export function wallRuns(room: Room): WallRun[] {
  const { width: w, length: h } = room
  const notch = notchRect(room)
  const runs: WallRun[] = [
    { wall: 'top', start: 0, end: notch?.x ?? w, inset: 0 },
    { wall: 'right', start: notch?.height ?? 0, end: h, inset: 0 },
    { wall: 'bottom', start: 0, end: w, inset: 0 },
    { wall: 'left', start: 0, end: h, inset: 0 },
  ]
  if (notch) runs.push(
    { wall: 'right', start: 0, end: notch.height, inset: notch.width },
    { wall: 'top', start: notch.x, end: w, inset: notch.height },
  )
  return runs
}

export function floorPerimeter(room: Room): XY[] {
  const notch = notchRect(room)
  const { width: w, length: h } = room
  const top: XY[] = notch ? [[notch.x, 0], [notch.x, notch.height], [w, notch.height]] : [[w, 0]]
  return [[0, 0], ...top, [w, h], [0, h]]
}

export function fixtureFrame(wall: Wall, rect: Rect) {
  const horizontal = wall === 'top' || wall === 'bottom'
  const length = horizontal ? rect.width : rect.height
  const depth = horizontal ? rect.height : rect.width
  const ox = wall === 'right' ? rect.x + rect.width : rect.x
  const oy = wall === 'bottom' ? rect.y + rect.height : rect.y
  const ux = horizontal ? 1 : 0, uy = horizontal ? 0 : 1
  const vx = wall === 'left' ? 1 : wall === 'right' ? -1 : 0
  const vy = wall === 'top' ? 1 : wall === 'bottom' ? -1 : 0
  const world = (u: number, v: number): XY => [ox + u * ux + v * vx, oy + u * uy + v * vy]
  return { length, depth, world, matrix: `matrix(${ux} ${uy} ${vx} ${vy} ${ox} ${oy})` }
}

function WallDrawing({ room, run, floor = 1 }: { room: Room; run: WallRun; floor?: FloorLevel }) {
  const { wall, start, end: finish, inset } = run
  const openings = floor === 1 ? [room.door, room.window] : [room.window]
  const holes = inset ? [] : openings.filter((o) => o.wall === wall).sort((a, b) => a.offset - b.offset)
  let end = start - 2.9
  const spans: [number, number][] = []
  for (const hole of holes) {
    if (hole.offset > end) spans.push([end, Math.min(hole.offset, finish + 2.9)])
    end = Math.max(end, hole.offset + hole.width)
  }
  if (end < finish + 2.9) spans.push([end, finish + 2.9])
  return (
    <g transform={`${wallMatrix(wall, room.width, room.length)} translate(0 ${inset})`}>
      {spans.map(([x, r]) => (
        <g key={x}>
          <rect x={x} y="-3.5" width={r - x} height="7" fill="#756e62" stroke="#514b42" strokeWidth=".95" />
          <path d={`M${x + 0.7} -2.15H${r - 0.7}`} stroke="#c2b8a7" strokeWidth=".85" />
        </g>
      ))}
    </g>
  )
}

export function OwnershipBadge({ item, x, y, scale = 1 }: { item: Item; x: number; y: number; scale?: number }) {
  if (!item.locked && item.ownership !== 'landlord') return null
  const label = item.ownership === 'landlord' ? '标配' : '锁定'
  const width = item.locked ? 34 : 24
  return <g transform={`translate(${x} ${y}) scale(${scale})`} pointerEvents="none" data-ownership={item.ownership} data-locked={Boolean(item.locked)}>
    <title>{item.ownership === 'landlord' ? '公寓标配 · ¥0' : '个人添置'}{item.locked ? ' · 锁定' : ''}</title>
    <rect x={-width / 2} y="-6.5" width={width} height="13" rx="4" fill="#f9fbef" fillOpacity=".95" stroke="#779482" strokeWidth=".85"/>
    {item.locked && <g transform={`translate(${-width / 2 + 3.5} -4)`} fill="none" stroke="#537363" strokeWidth="1.15">
      <path d="M1.8 3V2a2.2 2.2 0 014.4 0v1"/><rect y="3" x=".6" width="6.8" height="5" rx="1" fill="#d0dec7"/>
    </g>}
    <text x={item.locked ? 4.3 : 0} y=".4" fill="#456958" textAnchor="middle" dominantBaseline="central" fontFamily={font} fontSize="8.8" fontWeight="650">{label}</text>
  </g>
}

export function cooktopLayout(length: number, depth: number) {
  const x = length * .59, y = depth * .15, width = length * .37, height = depth * .70
  return { x, y, width, height, radius: Math.min(width * .17, height * .27) }
}

function KitchenPlan({ room, zones = false, mini = false }: { room: Room; zones?: boolean; mini?: boolean }) {
  const rect = kitchenetteRect(room)
  if (!rect) return null
  const { matrix, length, depth, world } = fixtureFrame(room.kitchenette.wall, rect)
  const [labelX, labelY] = world(length * .51, depth * .56)
  const [stanceX, stanceY] = world(length * .5, depth + 31)
  const vertical = room.kitchenette.wall === 'left' || room.kitchenette.wall === 'right'
  const hob = cooktopLayout(length, depth)
  const gas = room.kitchenette.stoveType === 'gas'
  return <g data-kitchenette="plan" pointerEvents="none">
    <title>开放厨台 · 水槽、{STOVE_LABELS[room.kitchenette.stoveType]}、台下洗衣机位</title>
    <g transform={matrix} strokeLinejoin="round">
      {zones && <rect x="1" y={depth} width={length - 2} height="60" fill="#ecddb9" fillOpacity=".35" stroke="#ae8c50" strokeWidth="1.1" strokeDasharray="4 3"/>}
      <rect width={length} height={depth} rx="2" fill="#e4ded1" stroke="#9b9181" strokeWidth="1.6"/>
      <path d={`M1 3h${length - 2} M1 ${depth - 3}h${length - 2}`} stroke="#b9ad9c" fill="none"/>
      <path d={`M${length*.4} 3l${length*.07} 7 3 5 8 4m5 -17 7 6 4 8M${length*.07} ${depth*.63}l8 7 10 2 8 6`} stroke="#bcb4a4" strokeWidth=".85" opacity=".68" fill="none" />
      <g data-fixture="kitchen-sink" transform={`translate(${length * .08} ${depth * .18})`}>
        <rect width={length * .24} height={depth * .56} rx="3.4" fill="#d3ded9" stroke="#82958e" strokeWidth="1.1"/>
        <rect x="2.1" y="2.1" width={length * .24 - 4.2} height={depth * .56 - 4.2} rx="3" fill="#afc2bd" stroke="#f7fcf5" strokeWidth="1"/>
        <circle cx={length * .12} cy={depth * .33} r="1.9" fill="#7b938d"/>
        <path d={`M${length * .12 - 2} 1v-4q0-3 4-3t3 3v9`} fill="none" stroke="#5f7771" strokeWidth="2"/>
      </g>
      <g data-fixture={room.kitchenette.stoveType} transform={`translate(${hob.x} ${hob.y})`}>
        <rect width={hob.width} height={hob.height} rx="2.5" fill={gas ? '#b6c1b9' : '#304244'} stroke="#60716c" strokeWidth="1"/>
        {gas ? [.26, .74].map(f => <g key={f} transform={`translate(${hob.width * f} ${hob.height * .45})`}>
          <circle r={hob.radius} fill="#596560" stroke="#303936" strokeWidth="1.5"/>
          <circle r={hob.radius * .55} fill="#9d9d84" stroke="#39433e" strokeWidth="1"/>
          <path d={`M${-hob.radius - 1} 0h${hob.radius * .59}M${hob.radius + 1} 0h${-hob.radius * .59}M0 ${-hob.radius - 1}v${hob.radius * .59}M0 ${hob.radius + 1}v${-hob.radius * .59}`} stroke="#242e29" strokeWidth="2.3"/>
          <circle cy={hob.height * .4} r="1.8" fill="#515b52"/>
        </g>) : <g fill="none" stroke="#b4c8bb">
          <circle cx={hob.width / 2} cy={hob.height * .44} r={Math.min(hob.width, hob.height) * .32}/>
          <circle cx={hob.width / 2} cy={hob.height * .44} r={Math.min(hob.width, hob.height) * .24} strokeWidth=".5"/>
          <path d={`M${hob.width * .39} ${hob.height * .85}h${hob.width * .22}`} strokeWidth="1.6"/>
        </g>}
        {room.kitchenette.hasExhaust && <path data-fixture="range-hood" d={`M-2 -2v-4H${hob.width + 2}v4`} fill="none" stroke="#6c766b" strokeWidth="1.2" strokeDasharray="3 1.3"/>}
      </g>
      <g data-fixture="washer-slot" transform={`translate(${length * .36} ${depth - 8.5})`} fill="none" stroke="#9c947d" strokeWidth="1" strokeDasharray="2 1">
        <rect width={length * .28} height="7" rx="1"/>
        <ellipse cx={length * .14} cy="3.5" rx={length * .05} ry="2.2" strokeDasharray="none"/>
      </g>
    </g>
    {!mini && <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central" fill="#685a41" fontSize={Math.min(12, length * .083)} fontWeight="650" transform={vertical ? `rotate(-90 ${labelX} ${labelY})` : undefined}>开放厨台</text>}
    {zones && <text x={stanceX} y={stanceY} textAnchor="middle" dominantBaseline="central" fill="#856d3b" fontSize="11.5" transform={vertical ? `rotate(-90 ${stanceX} ${stanceY})` : undefined}>备餐 60 cm</text>}
  </g>
}

function BalconyPlan({ room, mini = false }: { room: Room; mini?: boolean }) {
  const rect = balconyRect(room)
  if (!rect) return null
  const { length, depth, matrix, world } = fixtureFrame(room.balcony.wall, rect)
  const [labelX, labelY] = world(length * .54, depth * .52)
  const rackWidth = Math.min(65, length * .26)
  return <g data-balcony="plan" pointerEvents="none">
    <title>{room.balcony.enclosed ? '封闭' : '开放'}生活阳台 · 推拉玻璃门与晾衣架</title>
    <g transform={matrix}>
      <rect width={length} height={depth} fill="#e8e6cd"/>
      {Array.from({length: Math.ceil(depth / 13)}, (_, i) => <g key={i} fill="none" stroke="#bfba96" strokeWidth=".85">
        <path d={`M0 ${i * 13}h${length}`}/>
        {Array.from({length:Math.ceil(length / 72)},(_, j) => 18 + (i % 2) * 33 + j * 72).filter(x => x < length).map(x =>
          <path key={x} d={`M${x} ${i * 13}v${Math.min(13, depth - i * 13)}`}/>)}
      </g>)}
      <g transform={`translate(${length * .12} ${depth * .29})`} stroke="#788d7d" fill="none" strokeWidth="1.35" strokeLinecap="round">
        {[0,4,8,12].map(y => <path key={y} d={`M0 ${y}h${rackWidth}`}/>)}
        <path d={`M4 -3v18m${rackWidth - 8} -18v18`}/>
      </g>
      <g data-fixture="sliding-glass" stroke="#454e49" strokeWidth="1.4">
        <rect y={depth - 4} width={length * .51} height="3.4" fill="#d4eddf"/>
        <rect x={length * .49} y={depth - .4} width={length * .51} height="3.4" fill="#e1f3e9"/>
        <path d={`M${length * .49 - 8} ${depth - 5}h5m9 9h6`} strokeWidth="2"/>
      </g>
      {room.balcony.enclosed && <path d={`M1 5h${length - 2}`} stroke="#9cbfb3" strokeWidth="1.8"/>}
    </g>
    {!mini && <text x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central" fill="#4e6556" fontSize="14" fontWeight="650" paintOrder="stroke" stroke="#e8e6cd" strokeWidth="3">生活阳台</text>}
  </g>
}

function Dimensions({ w, h }: { w: number; h: number }) {
  function rail(size: number) {
    return (
      <g stroke="#9b9181" strokeWidth=".85" fill="none">
        <path d={`M0 -9V-26 M${size} -9V-26 M0 -20H${size}`} />
        <path d={`M-2.6 -17.2l5.2-5.6 M${size - 2.6} -17.2l5.2-5.6`} stroke="#71685b" strokeWidth="1.3" />
        <rect x={size / 2 - 34} y="-29" width="68" height="17" rx="4" stroke="none" fill="#f7f6f2" />
        <text
          x={size / 2}
          y="-16.5"
          textAnchor="middle"
          fontFamily={metric}
          fontSize="14"
          fontWeight="600"
          fill="#615a50"
          stroke="none"
        >
          {size} cm
        </text>
      </g>
    )
  }
  return (
    <g>
      {rail(w)}
      <g transform={`translate(0,${h}) rotate(-90)`}>{rail(h)}</g>
    </g>
  )
}

export function PlanMiniature({ room }: { room: Room }) {
  const id = 'tile' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const bath = bathArchitecture(room)
  const door = doorSector(room)
  const win = room.window
  const { width: w, length: h } = room
  const items = room.items.filter(i => !room.loft.enabled || i.floor === 1).sort((a, b) => Number(a.kind === 'monitor') - Number(b.kind === 'monitor'))
  const floor = floorPerimeter(room).join(' ')
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="100%"
      height="100%"
      viewBox={`-12 -12 ${w + 24} ${h + 24}`}
      role="img"
      aria-label={`${room.name} 房型缩略图`}
      style={{ display: 'block' }}
    >
      <defs>
        <TilePattern id={id} />
        <OakPlanks id={id + '-oak'} />
      </defs>
      <polygon points={floor} transform="translate(2 4)" fill="#a6a896" opacity=".32" />
      <polygon points={floor} fill={`url(#${id}-oak)`} />
      <BalconyPlan room={room} mini />
      <KitchenPlan room={room} mini />
      {bath && <BathDrawing bath={bath} tile={`url(#${id})`} mini />}
      {room.loft.enabled && <LoftPlan room={room} floor={1} mini />}
      {items.map((item) => (
        <g key={item.id} transform={localTransform(item)} stroke={ink} strokeWidth="2" strokeLinejoin="round">
          <FurnitureDrawing item={item} />
        </g>
      ))}
      {wallRuns(room).map((run) => (
        <WallDrawing key={run.wall + run.inset} run={run} room={room} />
      ))}
      <path
        d={`M${door.closedX} ${door.closedY}A${door.r} ${door.r} 0 0 ${door.sweep} ${door.openX} ${door.openY}`}
        stroke="#7d8a7b"
        fill="none"
        strokeWidth="2"
      />
      <path d={`M${door.cx} ${door.cy}L${door.openX} ${door.openY}`} stroke="#758072" strokeWidth="4" />
      <g transform={wallMatrix(win.wall, w, h)}>
        <rect
          x={win.offset}
          y="-3"
          width={win.width}
          height="6"
          fill="#d5e1db"
          stroke="#4c534c"
          strokeWidth="1.5"
        />
      </g>
      {bath && <BathWindow bath={bath} />}
    </svg>
  )
}

function AisleDim({ aisle }: { aisle: NonNullable<Report['aisle']> }) {
  const { x1, y1, x2, y2, value } = aisle,
    vertical = Math.abs(y2 - y1) > Math.abs(x2 - x1)
  const color = value < 60 ? '#ba4b40' : value < 75 ? '#a57024' : '#218063'
  const x = (x1 + x2) / 2,
    y = (y1 + y2) / 2,
    length = Math.hypot(x2 - x1, y2 - y1)
  return (
    <g transform={`translate(${x} ${y}) rotate(${vertical ? -90 : 0})`}>
      <g stroke={color} strokeWidth="1">
        <path d={`M${-length / 2} 0H${length / 2} M${-length / 2} -3V3 M${length / 2} -3V3`} />
      </g>
      <rect
        x="-26"
        y="-9"
        width="52"
        height="18"
        rx="3"
        fill="#fffaf0"
        stroke={color}
        strokeWidth=".65"
      />
      <text textAnchor="middle" y="4.4" fontSize="12.7" fontWeight="600" fontFamily={metric} fill={color}>
        {value} cm
      </text>
    </g>
  )
}

export function Plan({
  room,
  floor: requestedFloor = 1,
  diagnostics: d,
  selectedId,
  onSelect,
  onMove,
  grid = true,
  zones = true,
  zoom = 1,
  centerOffset = { x: 0, y: 0 },
  svgRef,
}: PlanProps) {
  const uid = 'p' + useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const id = (s: string) => `${uid}-${s}`
  const url = (s: string) => `url(#${id(s)})`
  const drag = useRef<{ id: string; px: number; py: number; x: number; y: number; pointer: number } | null>(
    null,
  )
  const svg = useRef<SVGSVGElement | null>(null)
  const level = room.loft.enabled ? requestedFloor : 1
  const ground = level === 1
  const w = room.width,
    h = room.length,
    win = room.window,
    sector = doorSector(room)
  const bath = ground ? bathArchitecture(room) : null
  const floor = floorPerimeter(room).join(' ')
  const vw = w + 83,
    vh = h + 81,
    cx = w / 2 - 5,
    cy = h / 2 - 4
  const makeBox = (factor: number, dx = 0, dy = 0) =>
    `${cx + dx - vw / 2 / factor} ${cy + dy - vh / 2 / factor} ${vw / factor} ${vh / factor}`
  const lx = win.offset,
    lw = win.width,
    rayLength = Math.min(room.loft.enabled ? 200 : 136, (win.wall === 'top' || win.wall === 'bottom' ? h : w) * 0.5)
  const doorBlocked = d.entryDoorIds.length > 0
  const pointer = (e: ReactPointerEvent<SVGElement>) => {
    const matrix = svg.current?.getScreenCTM()
    return matrix ? new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()) : null
  }
  const start = (e: ReactPointerEvent<SVGGElement>, item: Item) => {
    if (e.button !== 0 || !onSelect || drag.current) return
    e.stopPropagation()
    onSelect(item.id)
    svg.current?.focus({ preventScroll: true })
    const p = pointer(e)
    if (p && onMove && svg.current && !item.locked) {
      drag.current = { id: item.id, px: p.x, py: p.y, x: item.x, y: item.y, pointer: e.pointerId }
      svg.current.setPointerCapture(e.pointerId)
    }
  }
  const move = (e: ReactPointerEvent<SVGSVGElement>) => {
    const s = drag.current,
      p = pointer(e)
    if (!s || !p || s.pointer !== e.pointerId || !onMove) return
    const item = room.items.find((it) => it.id === s.id)
    if (!item || item.locked) return
    const { x, y } = clampItem({ ...item, x: snap(s.x + p.x - s.px), y: snap(s.y + p.y - s.py) }, room)
    if (x !== item.x || y !== item.y) onMove(item.id, x, y)
  }
  const stop = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== drag.current?.pointer) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }
  const ordered = room.items.filter(item => !room.loft.enabled || item.floor === level)
    .sort((a, b) => Number(a.kind === 'monitor') - Number(b.kind === 'monitor'))
  const aisle = d.aisles[level]
  return (
    <svg
      ref={(node) => {
        svg.current = node
        if (typeof svgRef === 'function') svgRef(node)
        else if (svgRef) svgRef.current = node
      }}
      xmlns="http://www.w3.org/2000/svg"
      role={onSelect ? 'group' : 'img'}
      aria-label="二维家具平面布局图"
      data-floor={level}
      tabIndex={onSelect ? -1 : undefined}
      viewBox={makeBox(zoom, centerOffset.x, centerOffset.y)}
      data-export-viewbox={makeBox(1)}
      width="100%"
      height="100%"
      style={{ display: 'block', touchAction: 'none', outline: 'none', userSelect: 'none' }}
      fontFamily={font}
      onPointerDown={(e) => {
        if (e.button === 0) {
          onSelect?.(null)
          svg.current?.focus({ preventScroll: true })
        }
      }}
      onPointerMove={move}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={() => {
        drag.current = null
      }}
    >
      <defs>
        <TilePattern id={id('bath-tile')} />
        <OakPlanks id={id('oak')} />
        {onSelect && (
          <style>{`.${id('item')}:focus-visible .${id('focus')}{stroke:#0f766e;stroke-width:2.5;stroke-dasharray:3 2}`}</style>
        )}
        <pattern id={id('major')} width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M22.5 25h5m-2.5-2.5v5" fill="none" stroke="#9f8b70" strokeWidth=".8" opacity=".55" />
        </pattern>
        <pattern id={id('void')} width="13" height="13" patternUnits="userSpaceOnUse">
          <path d="M-1 1l2-2M0 13 13 0m-1 14 2-2" fill="none" stroke="#b9b4a9" strokeWidth=".8" opacity=".65" />
          <path d="M0 0l13 13" fill="none" stroke="#d5cfc2" strokeWidth=".65" opacity=".6" />
        </pattern>
        <pattern
          id={id('conflict')}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(40)"
        >
          <rect width="7" height="7" fill="#fbe1d8" fillOpacity=".38" />
          <path d="M0 0V7" stroke="#C94A3F" strokeOpacity=".72" strokeWidth="1.4" />
        </pattern>
        <linearGradient id={id('light')} x1="0" y1="0" x2=".14" y2="1">
          <stop stopColor="#ffedc1" stopOpacity=".86" />
          <stop offset=".56" stopColor="#fff4ce" stopOpacity=".46" />
          <stop offset="1" stopColor="#fffbe8" stopOpacity=".05" />
        </linearGradient>
        <filter id={id('ground-shadow')} x="-18%" y="-18%" width="145%" height="150%"><feGaussianBlur stdDeviation="2.5" /></filter>
        <clipPath id={id('floor')}>
          <polygon points={floor} />
        </clipPath>
      </defs>
      <polygon points={floor} transform="translate(2.5 4.5)" fill="#615347" opacity=".22" filter={url('ground-shadow')} />
      <polygon points={floor} fill={url('oak')} />
      {grid && <polygon points={floor} fill={url('major')} />}
      <g clipPath={url('floor')}>
        {ground && <BalconyPlan room={room} />}
        <g transform={wallMatrix(win.wall, w, h)}>
          {[0,1,2].map(i => <path key={i}
            d={`M${lx + i * lw / 3 + 1} 0h${lw / 3 - 2.5}l${rayLength * .33} ${rayLength}h${-lw / 3 + 2.5}Z`} fill={url('light')} />)}
        </g>
        {ground && <KitchenPlan room={room} zones={zones}/>}
        {room.loft.enabled && <LoftPlan room={room} floor={level} hatch={url('void')} />}
        {zones &&
          ordered.map((item) => {
            const z = clearanceZone(item)
            if (!z) return null
            const isChair = item.kind === 'chair',
              labelX = z.x + z.width / 2,
              labelY = z.y + z.height / 2
            return (
              <g key={item.id}>
                <rect
                  x={z.x}
                  y={z.y}
                  width={z.width}
                  height={z.height}
                  fill={isChair ? '#e7ede2' : '#e7deca'}
                  fillOpacity=".46"
                  stroke={isChair ? '#809d88' : '#b69a70'}
                  strokeWidth="1.05"
                  strokeDasharray="4 3"
                />
                {z.width >= 42 && z.height >= 18 && (
                  <text
                    x={labelX}
                    y={labelY + 2.8}
                    textAnchor="middle"
                    fontFamily={font}
                    fontSize="10.5"
                    fill={isChair ? '#62806c' : '#927950'}
                  >
                    {z.width >= 66 ? (isChair ? '后撤 ' : '开门 ') : ''}
                    {isChair ? '75' : '50'} cm
                  </text>
                )}
              </g>
            )
          })}
        {ground && <path
          d={`M${sector.cx} ${sector.cy}L${sector.closedX} ${sector.closedY}A${sector.r} ${sector.r} 0 0 ${sector.sweep} ${sector.openX} ${sector.openY}Z`}
          fill={doorBlocked ? '#fbe3d8' : '#d9e4d7'}
          fillOpacity=".53"
          stroke="none"
        />}
      </g>
      {bath && <BathDrawing bath={bath} tile={url('bath-tile')} blocked={d.ensuiteDoorIds.length > 0} />}
      {ordered.map((item) => {
        const rect = rectOf(item),
          bad = d.collisionIds.includes(item.id) || d.doorIds.includes(item.id) || d.stairIds.includes(item.id),
          sel = selectedId === item.id
        const label = ['bed', 'desk', 'wardrobe', 'sofa', 'shelf'].includes(item.kind)
        const labelName = item.name.replace(/^\d+(\.\d+)?m\s*/i, '').replace('平开门衣柜', '平开衣柜').replace('推拉门衣柜', '推拉衣柜')
        return (
          <g
            key={item.id}
            onPointerDown={(e) => start(e, item)}
            className={onSelect ? id('item') : undefined}
            style={{ cursor: onMove && !item.locked ? 'grab' : onSelect ? 'pointer' : 'default', outline: 'none' }}
            data-item-id={item.id}
            data-item-floor={level}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            aria-label={onSelect ? `选择${item.name}，${item.width} × ${item.depth} 厘米，${item.ownership === 'landlord' ? '公寓标配' : '个人添置'}${item.locked ? '，锁定' : ''}` : undefined}
            aria-pressed={onSelect ? sel : undefined}
            onKeyDown={
              onSelect
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      onSelect(item.id)
                    }
                  }
                : undefined
            }
          >
            <title>
              {item.name} · {item.width} × {item.depth} cm
            </title>
            <rect
              x={rect.x + 2}
              y={rect.y + 3}
              width={rect.width}
              height={rect.height}
              rx={item.kind === 'dining' ? '50%' : 3}
              fill="#756048"
              filter={url('ground-shadow')}
              opacity={item.kind === 'chair' || item.kind === 'monitor' ? 0 : 0.25}
            />
            <g
              transform={localTransform(item)}
              stroke={ink}
              strokeWidth="1.12"
              strokeLinejoin="round"
              strokeLinecap="round"
            >
              <FurnitureDrawing item={item} />
            </g>
            {label && rect.width >= 40 && rect.height >= 30 && (
              <text
                x={rect.x + rect.width / 2}
                y={rect.y + rect.height * (item.kind === 'desk' ? 0.8 : 0.52)}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={Math.min(14, (rect.width / Math.max(2.5, Math.min(8, labelName.length))) * 0.91)}
                fontWeight="550"
                fill="#594e40"
                paintOrder="stroke"
                stroke="#fffaf1"
                strokeOpacity=".66"
                strokeWidth="2.5"
                pointerEvents="none"
              >
                {labelName.length > 8 ? labelName.slice(0, 7) + '…' : labelName}
              </text>
            )}
            <rect
              x={rect.x}
              y={rect.y}
              width={rect.width}
              height={rect.height}
              rx="1.4"
              fill={bad ? url('conflict') : 'transparent'}
              stroke={bad ? '#C94A3F' : 'none'}
              strokeWidth="1.8"
            />
            <OwnershipBadge item={item} x={rect.x + rect.width / 2}
              y={rect.y + Math.min(rect.height - 6, (label ? .7 : .59) * rect.height)}
              scale={Math.min(1.16, rect.width / 36, rect.height / 25)}/>
            {sel && (
              <g pointerEvents="none">
                <rect
                  x={rect.x - 1.8}
                  y={rect.y - 1.8}
                  width={rect.width + 3.6}
                  height={rect.height + 3.6}
                  rx="2"
                  fill="none"
                  stroke="#0f8178"
                  strokeWidth="1.65"
                />
                {[rect.x - 1.8, rect.x + rect.width + 1.8].flatMap((x) =>
                  [rect.y - 1.8, rect.y + rect.height + 1.8].map((y) => (
                    <rect
                      key={`${x}-${y}`}
                      x={x - 2}
                      y={y - 2}
                      width="4"
                      height="4"
                      fill="#fff"
                      stroke="#0f8178"
                      strokeWidth="1"
                    />
                  )),
                )}
              </g>
            )}
            {onSelect && (
              <rect
                className={id('focus')}
                x={rect.x - 3.6}
                y={rect.y - 3.6}
                width={rect.width + 7.2}
                height={rect.height + 7.2}
                rx="2.5"
                fill="none"
                pointerEvents="none"
              />
            )}
          </g>
        )
      })}
      <g pointerEvents="none">
        {wallRuns(room).map((run) => (
          <WallDrawing key={run.wall + run.inset} room={room} run={run} floor={level} />
        ))}
        <g transform={wallMatrix(win.wall, w, h)} stroke="#454b45" strokeWidth="1.25" data-fixture="exterior-window">
          <rect x={lx} y="-3.4" width={lw} height="6.8" fill="#d3e3dc" />
          <path d={`M${lx} -.25h${lw}`} stroke="#8a9e94" strokeWidth="1.1" />
          {[1/3, 2/3].map(f => <path key={f} d={`M${lx + lw * f} -3.4v6.8`} strokeWidth="2.2" />)}
          <path d={`M${lx - 2} 4.6h${lw + 4}`} stroke="#b6ad9d" />
        </g>
        {bath && <BathWindow bath={bath} />}
        {ground && <g data-fixture="entry-door"><path
          d={`M${sector.closedX} ${sector.closedY} A${sector.r} ${sector.r} 0 0 ${sector.sweep} ${sector.openX} ${sector.openY}`}
          fill="none"
          stroke={doorBlocked ? '#ca6151' : '#82978a'}
          strokeWidth="1.25"
          strokeDasharray="4 2.5"
        />
        <path
          d={`M${sector.cx} ${sector.cy}L${sector.openX} ${sector.openY}`}
          stroke="#6c7a6f"
          strokeWidth="3.3"
        />
        <path
          d={`M${sector.cx} ${sector.cy}L${sector.openX} ${sector.openY}`}
          stroke="#c6cdba"
          strokeWidth="1.4"
        />
        <circle cx={sector.cx} cy={sector.cy} r="2.3" fill={outline} />
        {doorBlocked && (
          <g
            transform={`translate(${sector.cx + (sector.closedX - sector.cx + sector.openX - sector.cx) * 0.29} ${sector.cy + (sector.closedY - sector.cy + sector.openY - sector.cy) * 0.29})`}
          >
            <rect x="-13" y="-7" width="26" height="13" rx="3" fill="#c84938" />
            <text y="2.7" textAnchor="middle" fontSize="8.3" fontWeight="bold" fill="white">
              挡门!
            </text>
          </g>
        )}
        </g>}
        {aisle && <AisleDim aisle={aisle} />}
        <Dimensions w={w} h={h} />
      </g>
    </svg>
  )
}
