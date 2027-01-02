// 칠판 해설 영상의 "판서 대본" 형식 — Gemini가 이 JSON을 만들고, 칠판 플레이어가 재생한다.
// 좌표는 픽셀이 아니라 수학 좌표(그래프 영역)로만 받고, 글씨 위치는 플레이어가 자동 배치한다.
// 모델이 가끔 이상한 값을 내도 화면이 깨지지 않게 sanitizeChalkScript로 한 번 정리해서 저장한다.
import { compileExpr } from './math-expr'
import { cleanPointLabel, restoreTexEscapes } from './auto-math'
import { replaceOffCurriculum } from './curriculum'
import { addFootOfPerpendicular } from './named-points'

export type ChalkColor = 'white' | 'yellow' | 'pink' | 'blue'

// 좌표평면 하나의 범위. title은 경우를 나눠 두 개 그릴 때 위에 쓰는 제목("$n$이 홀수일 때")
export type ChalkGraph = { xMin: number; xMax: number; yMin: number; yMax: number; title?: string }

// 그래프 항목의 panel: 두 번째 좌표평면(graph2)에 그릴 때만 2
export type ChalkItem =
  // 왼쪽 판서 한 줄. $...$ 안은 KaTeX 수식
  | { kind: 'text'; text: string; color?: ChalkColor; size?: 'big' | 'normal' | 'small'; indent?: boolean }
  // 정답 줄 (네모 박스)
  | { kind: 'answer'; text: string }
  // 판서 영역에 그리는 표. 여러 수·경우를 하나씩 판별할 때 한 칸에 하나씩 (선생님 요청)
  | { kind: 'table'; header?: string[]; rows: string[][]; color?: ChalkColor }
  // 판서 영역 지우기 (문제와 그래프는 남김)
  | { kind: 'clear' }
  // 그래프 좌표축
  | { kind: 'axes'; panel?: 2 }
  // y = expr 곡선. from~to는 x 범위
  | { kind: 'curve'; expr: string; from?: number; to?: number; label?: string; color?: ChalkColor; panel?: 2 }
  // 점
  | { kind: 'point'; x: number; y: number; label?: string; color?: ChalkColor; temporary?: boolean; panel?: 2 }
  // 선분 (점선 가능)
  | { kind: 'segment'; x1: number; y1: number; x2: number; y2: number; dashed?: boolean; label?: string; color?: ChalkColor; panel?: 2 }
  // 위아래로 움직이는 가로선 y = k. 다시 나오면 그 위치로 이동하고 temporary 점은 지워진다
  | { kind: 'slider'; y: number; label?: string; color?: ChalkColor; panel?: 2 }

export type ChalkStep = { narration: string; board: ChalkItem[] }

export type ChalkScript = {
  problem: string[]
  graph: ChalkGraph | null
  // 홀수·짝수처럼 경우마다 그래프가 다를 때만 쓰는 두 번째 좌표평면
  graph2?: ChalkGraph | null
  steps: ChalkStep[]
}

const COLORS: ChalkColor[] = ['white', 'yellow', 'pink', 'blue']
const MAX_STEPS = 16

const str = (v: unknown, max = 200) => (typeof v === 'string' ? replaceOffCurriculum(restoreTexEscapes(v).trim().slice(0, max)) : '')
// 그래프 이름표 — TeX를 중간에서 자르면 수식이 깨져 "y=(1)/(a)_a(x-" 같은 글자가 나온다(OMEGA 대수 2강 32번).
// 넉넉히 받고, 그래도 너무 길면 자르지 않고 이름표를 뺀다(식은 판서에 있다)
const label = (v: unknown) => {
  const s = str(v, 400)
  return s.length <= 100 ? s : ''
}
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const color = (v: unknown) => (COLORS.includes(v as ChalkColor) ? (v as ChalkColor) : undefined)

const MAX_TABLE_ROWS = 8
const MAX_TABLE_COLS = 7

function sanitizeTable(r: Record<string, unknown>): ChalkItem | null {
  const cells = (v: unknown) => (Array.isArray(v) ? v.slice(0, MAX_TABLE_COLS).map((c) => (typeof c === 'number' ? String(c) : str(c, 40))) : [])
  const header = cells(r.header)
  const rows = (Array.isArray(r.rows) ? r.rows : []).map(cells).filter((row) => row.some(Boolean)).slice(0, MAX_TABLE_ROWS)
  if (rows.length === 0) return null
  // 칸 수가 행마다 다르면 가장 긴 행에 맞춰 빈칸을 채운다
  const width = Math.max(header.length, ...rows.map((row) => row.length))
  const pad = (row: string[]) => [...row, ...Array<string>(width - row.length).fill('')]
  return { kind: 'table', ...(header.some(Boolean) ? { header: pad(header) } : {}), rows: rows.map(pad), color: color(r.color) }
}

function sanitizeItem(raw: unknown, graphCount: number): ChalkItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  switch (r.kind) {
    case 'text': {
      const text = str(r.text)
      if (!text) return null
      const size = r.size === 'big' || r.size === 'small' ? r.size : 'normal'
      return { kind: 'text', text, color: color(r.color), size, indent: r.indent === true }
    }
    case 'answer': {
      const text = str(r.text)
      return text ? { kind: 'answer', text } : null
    }
    case 'clear':
      return { kind: 'clear' }
    case 'table':
      return sanitizeTable(r)
  }
  if (graphCount === 0) return null
  // 좌표평면이 하나뿐이면 panel 지시를 무시하고 거기에 그린다(버리면 그래프가 통째로 빈다)
  const panel = r.panel === 2 && graphCount === 2 ? 2 as const : undefined
  switch (r.kind) {
    case 'axes':
      return { kind: 'axes', panel }
    case 'curve': {
      const expr = str(r.expr)
      try { compileExpr(expr) } catch { return null }
      return { kind: 'curve', expr, from: num(r.from) ?? undefined, to: num(r.to) ?? undefined, label: label(r.label) || undefined, color: color(r.color), panel }
    }
    case 'point': {
      const x = num(r.x), y = num(r.y)
      if (x === null || y === null) return null
      return { kind: 'point', x, y, label: cleanPointLabel(label(r.label)) || undefined, color: color(r.color), temporary: r.temporary === true, panel }
    }
    case 'segment': {
      const x1 = num(r.x1), y1 = num(r.y1), x2 = num(r.x2), y2 = num(r.y2)
      if (x1 === null || y1 === null || x2 === null || y2 === null) return null
      return { kind: 'segment', x1, y1, x2, y2, dashed: r.dashed === true, label: label(r.label) || undefined, color: color(r.color), panel }
    }
    case 'slider': {
      const y = num(r.y)
      return y === null ? null : { kind: 'slider', y, label: label(r.label) || undefined, color: color(r.color), panel }
    }
  }
  return null
}

function sanitizeGraph(raw: unknown): ChalkGraph | null {
  if (!raw || typeof raw !== 'object') return null
  const g = raw as Record<string, unknown>
  const xMin = num(g.xMin), xMax = num(g.xMax), yMin = num(g.yMin), yMax = num(g.yMax)
  if (xMin === null || xMax === null || yMin === null || yMax === null || xMax <= xMin || yMax <= yMin) return null
  const title = str(g.title, 40)
  return { xMin, xMax, yMin, yMax, ...(title ? { title } : {}) }
}

// 문제 요약에서 근호가 빠져 "5√2"가 "52"로 적히는 경우를 판서로 바로잡는다 (OMEGA 대수 2강 31번:
// 요약은 "반지름 52", 풀이 판서는 5\sqrt{2}). 판서에 a\sqrt{b}가 있고 숫자 "ab"는 판서 어디에도 없을 때만,
// 요약의 수식 밖 "ab"를 $a\sqrt{b}$로 바꾼다. 저장된 대본도 불러올 때 고쳐진다.
export function fixDroppedRoots(problem: string[], steps: ChalkStep[]): string[] {
  const board = steps.flatMap((st) => st.board.flatMap((b) => (b.kind === 'text' || b.kind === 'answer' ? [b.text] : b.kind === 'table' ? [...(b.header ?? []), ...b.rows.flat()] : []))).join(' ')
  const roots = new Map<string, string>()
  const add = (a: number, b: number) => { if (a > 1 && b > 1) roots.set(`${a}${b}`, `${a}\\sqrt{${b}}`) }
  for (const m of board.matchAll(/(\d+)\s*\\sqrt\s*\{?\s*(\d+)\s*\}?/g)) add(Number(m[1]), Number(m[2]))
  // 판서에 \sqrt{50}만 있어도 5\sqrt{2}로 줄여 본다
  for (const m of board.matchAll(/(?<!\d\s*)\\sqrt\s*\{?\s*(\d+)\s*\}?/g)) {
    const n = Number(m[1])
    for (let a = Math.floor(Math.sqrt(n)); a > 1; a--) if (n % (a * a) === 0) { add(a, n / (a * a)); break }
  }
  // 말(narration)로 "오 루트 이", "5 루트 2"라고 읽은 것도 본다
  const KO: Record<string, number> = { 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 }
  const num = (w: string) => (/^\d+$/.test(w) ? Number(w) : KO[w] ?? 0)
  // 판서에 유니코드 √로 쓴 것(5√2, √50)
  for (const m of board.matchAll(/(\d+)\s*√\s*\(?(\d+)/g)) add(Number(m[1]), Number(m[2]))
  const simplify = (n: number) => { for (let a = Math.floor(Math.sqrt(n)); a > 1; a--) if (n % (a * a) === 0) { add(a, n / (a * a)); return } }
  for (const m of board.matchAll(/(?<!\d\s*)√\s*\(?(\d+)/g)) simplify(Number(m[1]))
  for (const st of steps) for (const m of st.narration.matchAll(/(?<![가-힣\d])루트\s*(\d+)/g)) simplify(Number(m[1]))
  for (const st of steps) for (const m of st.narration.matchAll(/(?<![가-힣\d])(\d+|[이삼사오육칠팔구])\s*루트\s*(\d+|[이삼사오육칠팔구])(?![\d])/g)) add(num(m[1]), num(m[2]))
  if (roots.size === 0) return problem
  const boardWithoutRoots = board.replace(/(\d+)\s*\\sqrt\s*\{?\s*(\d+)\s*\}?/g, ' ').replace(/(\d+)\s*√\s*\(?(\d+)/g, ' ')
  return problem.map((line) =>
    line.split(/(\$[^$]*\$)/g).map((part) => {
      if (part.startsWith('$')) return part
      let out = part
      for (const [digits, tex] of roots) {
        if (new RegExp(`(?<![\\d.])${digits}(?![\\d.])`).test(boardWithoutRoots)) continue
        out = out.replace(new RegExp(`(?<![\\d.])${digits}(?![\\d.])`, 'g'), `$${tex}$`)
      }
      return out
    }).join(''),
  )
}

// 풀이는 "y=n"인데 가로선 이름표는 "y=k"로 나오던 문제 — 판서에 나온 문자에 맞춘다.
// 판서에 y=k가 실제로 있거나, 후보 문자가 여러 개라 확실하지 않으면 그대로 둔다.
function fixSliderLabels(problem: string[], steps: ChalkStep[]) {
  const texts = [...problem, ...steps.flatMap((s) => s.board.map((b) => (b.kind === 'text' || b.kind === 'answer' ? b.text : '')))]
  const letters = new Set(texts.flatMap((t) => [...t.matchAll(/(?<![a-zA-Z])y\s*=\s*([a-wz])(?![a-zA-Z0-9(^_'])/g)].map((m) => m[1])))
  if (letters.size !== 1 || letters.has('k')) return
  const [letter] = letters
  for (const item of steps.flatMap((s) => s.board)) {
    if (item.kind === 'slider' && (!item.label || /^\$?y\s*=\s*k\$?$/.test(item.label))) item.label = `y=${letter}`
  }
}

// 곡선을 from/to로 좌표평면 안쪽에서 끊어 중간에 허공에서 끝나면 좌표평면 끝까지 이어 그린다
// (OMEGA 대수 2강 42번: 두 포물선을 교점 근처만 그려 한쪽 팔이 중간에 끊김, 선생님 "그래프 다 그려줘").
// 그대로 두는 끝: 다른 곡선과 이어지는 끝(구간별로 정의된 함수), 그 너머에서 정의되지 않는 끝(로그·루트),
// 끝점이 이미 세로 범위 밖인 끝, 직선(접선 일부 등은 일부러 짧게 그린다).
function extendCutCurves(g: { xMin: number; xMax: number; yMin: number; yMax: number } | null, panel: 1 | 2, steps: ChalkStep[]) {
  if (!g) return
  const curves = steps.flatMap((s) => s.board).filter((b): b is Extract<ChalkItem, { kind: 'curve' }> => b.kind === 'curve' && (b.panel === 2 ? 2 : 1) === panel)
  const w = g.xMax - g.xMin
  const eps = w / 1000
  const ends = curves.map((c) => [c.from, c.to])
  for (const c of curves) {
    if (c.from === undefined && c.to === undefined) continue
    let f: (x: number) => number
    try { f = compileExpr(c.expr) } catch { continue }
    const [a, m, b] = [g.xMin, (g.xMin + g.xMax) / 2, g.xMax].map(f)
    if ([a, m, b].every(Number.isFinite) && Math.abs(a + b - 2 * m) < 1e-9 * (1 + Math.abs(m))) continue
    const joined = (x: number) => curves.some((o, i) => o !== c && ends[i].some((e) => e !== undefined && Math.abs(e - x) < eps))
    const inside = (y: number) => Number.isFinite(y) && y > g.yMin && y < g.yMax
    const finiteTo = (x0: number, x1: number) => Array.from({ length: 41 }, (_, i) => f(x0 + ((x1 - x0) * i) / 40)).every(Number.isFinite)
    if (c.from !== undefined && c.from > g.xMin + w * 0.02 && !joined(c.from) && inside(f(c.from)) && finiteTo(g.xMin, c.from)) c.from = undefined
    if (c.to !== undefined && c.to < g.xMax - w * 0.02 && !joined(c.to) && inside(f(c.to)) && finiteTo(c.to, g.xMax)) c.to = undefined
  }
}

export function sanitizeChalkScript(raw: unknown): ChalkScript | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const problem = Array.isArray(r.problem) ? r.problem.map((p) => str(p)).filter(Boolean).slice(0, 4) : []

  const graph = sanitizeGraph(r.graph)
  const graph2 = graph ? sanitizeGraph(r.graph2) : null
  const graphCount = graph2 ? 2 : graph ? 1 : 0

  const rawSteps: unknown[] = Array.isArray(r.steps) ? r.steps : []
  // 단계가 너무 많으면 가운데를 버리고 마지막 단계(답·요약)는 남긴다
  const steps: ChalkStep[] = (rawSteps.length > MAX_STEPS ? [...rawSteps.slice(0, MAX_STEPS - 1), rawSteps[rawSteps.length - 1]] : rawSteps)
    .map((s) => {
      const sr = (s ?? {}) as Record<string, unknown>
      const board = (Array.isArray(sr.board) ? sr.board : [])
        .map((it) => sanitizeItem(it, graphCount))
        .filter((it): it is ChalkItem => it !== null)
      const limit = graphCount === 2 ? 20 : 12
      // 항목이 너무 많으면 뒤를 자르되, 최종 답(answer)은 보통 맨 끝에 있으므로 잘리지 않게 남긴다
      // (OMEGA 대수 2강 17번: 마지막 단계에 그래프 항목이 많아 답 상자가 잘린 것으로 보임)
      const kept = board.length <= limit ? board : [...board.filter((b) => b.kind !== 'answer').slice(0, limit - board.filter((b) => b.kind === 'answer').length), ...board.filter((b) => b.kind === 'answer')]
      return { narration: str(sr.narration, 900), board: kept }
    })
    .filter((s) => s.narration)

  if (steps.length === 0) return null
  const fixedProblem = fixDroppedRoots(problem, steps)
  fixSliderLabels(problem, steps)
  addFootOfPerpendicular(problem, steps)
  extendCutCurves(graph, 1, steps)
  if (graph2) extendCutCurves(graph2, 2, steps)
  return { problem: fixedProblem, graph, ...(graph2 ? { graph2 } : {}), steps }
}

// Gemini responseJsonSchema — 유니온 대신 kind + 선택 필드로 평평하게 둔다(구조화 출력이 안정적).
export const CHALK_SCRIPT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    problem: { type: 'array', items: { type: 'string' }, description: '칠판 맨 위에 쓸 문제 요약 1~3줄' },
    graph: {
      type: ['object', 'null'],
      description: '그래프를 쓸 때 좌표 범위. 그래프가 필요 없으면 null',
      properties: {
        xMin: { type: 'number' }, xMax: { type: 'number' }, yMin: { type: 'number' }, yMax: { type: 'number' },
        title: { type: 'string', description: 'graph2도 쓸 때만: 이 그래프가 어떤 경우인지' },
      },
      required: ['xMin', 'xMax', 'yMin', 'yMax'],
    },
    graph2: {
      type: ['object', 'null'],
      description: '경우를 나눠 그래프를 두 개 그릴 때만 두 번째 좌표평면의 범위. 아니면 null',
      properties: {
        xMin: { type: 'number' }, xMax: { type: 'number' }, yMin: { type: 'number' }, yMax: { type: 'number' },
        title: { type: 'string' },
      },
      required: ['xMin', 'xMax', 'yMin', 'yMax', 'title'],
    },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          narration: { type: 'string', description: '이 단계에서 선생님이 말하는 내용(소리 내어 읽을 문장)' },
          board: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['text', 'answer', 'table', 'clear', 'axes', 'curve', 'point', 'segment', 'slider'] },
                text: { type: 'string' },
                color: { type: 'string', enum: COLORS },
                size: { type: 'string', enum: ['big', 'normal', 'small'] },
                indent: { type: 'boolean' },
                header: { type: 'array', items: { type: 'string' }, description: 'table의 머리 행(칸 이름)' },
                rows: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'table의 행들. 한 칸에 값 하나' },
                expr: { type: 'string' },
                from: { type: 'number' }, to: { type: 'number' },
                x: { type: 'number' }, y: { type: 'number' },
                x1: { type: 'number' }, y1: { type: 'number' }, x2: { type: 'number' }, y2: { type: 'number' },
                dashed: { type: 'boolean' },
                temporary: { type: 'boolean' },
                label: { type: 'string' },
                panel: { type: 'integer', enum: [1, 2], description: '그래프 항목을 그릴 좌표평면. graph2에 그릴 때만 2' },
              },
              required: ['kind'],
            },
          },
        },
        required: ['narration', 'board'],
      },
    },
  },
  required: ['problem', 'graph', 'steps'],
} as const
