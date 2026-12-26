// 문제에 이름이 나온 점이 그림에서 빠지지 않게 한다.
// 예: "점 P에서 준선에 내린 수선의 발을 H라 하자" — 대본이 P에서 준선까지 점선만 긋고 H는 찍지 않던 문제(2026-12-26).
import type { ChalkItem, ChalkStep } from './script'

type Point = Extract<ChalkItem, { kind: 'point' }>
type Segment = Extract<ChalkItem, { kind: 'segment' }>

const plain = (t: string) => t.replace(/\\(?:mathrm|text|rm)\b/g, '').replace(/[${}]/g, '')
const NAMES = "[A-Z]'?(?![A-Za-z])(?:\\s*,\\s*[A-Z]'?(?![A-Za-z]))*"
const labelName = (label?: string) => plain(label ?? '').trim().match(/^([A-Z]'?)(?![A-Za-z'])/)?.[1]

const labelledNames = (steps: ChalkStep[]) =>
  new Set(steps.flatMap((s) => s.board).flatMap((b) => (b.kind === 'point' ? labelName(b.label) ?? [] : [])))

// 문제에 "점 P", "수선의 발을 H", "초점을 F, F'"처럼 이름이 나왔는데 그림에 없는 점 (원점 O는 축에 이미 있다)
export function findMissingPoints(problem: string[], steps: ChalkStep[]): string[] {
  const text = plain(problem.join(' '))
  const named = [...text.matchAll(new RegExp(`(?:점|발)(?:을|를|이|은|는)?\\s*(?:각각\\s*)?(${NAMES})`, 'g'))].flatMap((m) => m[1].split(/\s*,\s*/))
  const drawn = labelledNames(steps)
  return [...new Set(named)].filter((n) => n !== 'O' && !drawn.has(n))
}

// 수선의 발은 이미 그은 선에서 자리가 정해지므로, 빠졌으면 직접 찍는다(저장된 영상에도 적용된다).
// 자리가 하나로 정해지지 않으면 틀린 곳에 찍지 않도록 그대로 둔다.
export function addFootOfPerpendicular(problem: string[], steps: ChalkStep[]) {
  const items = steps.flatMap((s) => s.board)
  const text = plain([...problem, ...items.map((b) => (b.kind === 'text' ? b.text : ''))].join(' '))
  const names = new Set([...text.matchAll(new RegExp(`수선의\\s*발을?\\s*(${NAMES})`, 'g'))].map((m) => m[1]))
  if (names.size !== 1) return
  const [name] = names
  if (name.includes(',') || labelledNames(steps).has(name)) return

  const segments = items.filter((b): b is Segment => b.kind === 'segment')
  const points = items.filter((b): b is Point => b.kind === 'point')
  const span = Math.max(1, ...segments.flatMap((s) => [Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1)]))
  const eps = span / 200
  const at = (x: number, y: number, panel?: 2) => points.filter((p) => p.panel === panel && Math.hypot(p.x - x, p.y - y) < eps)

  type Foot = { seg: Segment; x: number; y: number; fromNamed: boolean }
  const feet: Foot[] = []
  for (const seg of segments) {
    const ends = [[seg.x1, seg.y1, seg.x2, seg.y2], [seg.x2, seg.y2, seg.x1, seg.y1]]
    for (const [x, y, ox, oy] of ends) {
      if (at(x, y, seg.panel).some((p) => p.label)) continue
      const dx = ox - x, dy = oy - y, len = Math.hypot(dx, dy)
      if (len < eps) continue
      const onLine = segments.some((l) => {
        if (l === seg || l.panel !== seg.panel) return false
        const lx = l.x2 - l.x1, ly = l.y2 - l.y1, ll = Math.hypot(lx, ly)
        if (ll < eps || Math.abs(dx * lx + dy * ly) / (len * ll) > 0.02) return false
        const t = ((x - l.x1) * lx + (y - l.y1) * ly) / (ll * ll)
        return t > 0.001 && t < 0.999 && Math.hypot(x - l.x1 - t * lx, y - l.y1 - t * ly) < eps
      })
      // 축까지 그은 점선은 좌표를 읽는 보조선일 때가 많아, 축에 내린 수선이라고 쓴 문제에서만 인정한다
      const onAxis = (/x\s*축에\s*내린/.test(text) && Math.abs(y) < eps && Math.abs(dx) < eps)
        || (/y\s*축에\s*내린/.test(text) && Math.abs(x) < eps && Math.abs(dy) < eps)
      if (onLine || onAxis) feet.push({ seg, x, y, fromNamed: at(ox, oy, seg.panel).some((p) => labelName(p.label)) })
    }
  }
  const named = feet.filter((f) => f.fromNamed)
  const pool = named.length ? named : feet
  if (!pool.length || pool.some((f) => f.seg.panel !== pool[0].seg.panel || Math.hypot(f.x - pool[0].x, f.y - pool[0].y) > eps)) return

  const { seg, x, y } = pool[0]
  const dot = at(x, y, seg.panel).find((p) => !p.temporary)
  if (dot) { dot.label = name; return }
  const board = steps.find((s) => s.board.includes(seg))!.board
  board.splice(board.indexOf(seg) + 1, 0, { kind: 'point', x, y, label: name, color: seg.color, panel: seg.panel })
}
