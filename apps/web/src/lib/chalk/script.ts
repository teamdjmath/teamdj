// 칠판 해설 영상의 "판서 대본" 형식 — Gemini가 이 JSON을 만들고, 칠판 플레이어가 재생한다.
// 좌표는 픽셀이 아니라 수학 좌표(그래프 영역)로만 받고, 글씨 위치는 플레이어가 자동 배치한다.
// 모델이 가끔 이상한 값을 내도 화면이 깨지지 않게 sanitizeChalkScript로 한 번 정리해서 저장한다.
import { compileExpr } from './math-expr'

export type ChalkColor = 'white' | 'yellow' | 'pink' | 'blue'

export type ChalkItem =
  // 왼쪽 판서 한 줄. $...$ 안은 KaTeX 수식
  | { kind: 'text'; text: string; color?: ChalkColor; size?: 'big' | 'normal' | 'small'; indent?: boolean }
  // 정답 줄 (네모 박스)
  | { kind: 'answer'; text: string }
  // 판서 영역 지우기 (문제와 그래프는 남김)
  | { kind: 'clear' }
  // 그래프 좌표축
  | { kind: 'axes' }
  // y = expr 곡선. from~to는 x 범위
  | { kind: 'curve'; expr: string; from?: number; to?: number; label?: string; color?: ChalkColor }
  // 점
  | { kind: 'point'; x: number; y: number; label?: string; color?: ChalkColor; temporary?: boolean }
  // 선분 (점선 가능)
  | { kind: 'segment'; x1: number; y1: number; x2: number; y2: number; dashed?: boolean; label?: string; color?: ChalkColor }
  // 위아래로 움직이는 가로선 y = k. 다시 나오면 그 위치로 이동하고 temporary 점은 지워진다
  | { kind: 'slider'; y: number; label?: string; color?: ChalkColor }

export type ChalkStep = { narration: string; board: ChalkItem[] }

export type ChalkScript = {
  problem: string[]
  graph: { xMin: number; xMax: number; yMin: number; yMax: number } | null
  steps: ChalkStep[]
}

const COLORS: ChalkColor[] = ['white', 'yellow', 'pink', 'blue']
const MAX_STEPS = 16

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const color = (v: unknown) => (COLORS.includes(v as ChalkColor) ? (v as ChalkColor) : undefined)

function sanitizeItem(raw: unknown, hasGraph: boolean): ChalkItem | null {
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
  }
  if (!hasGraph) return null
  switch (r.kind) {
    case 'axes':
      return { kind: 'axes' }
    case 'curve': {
      const expr = str(r.expr)
      try { compileExpr(expr) } catch { return null }
      return { kind: 'curve', expr, from: num(r.from) ?? undefined, to: num(r.to) ?? undefined, label: str(r.label, 40) || undefined, color: color(r.color) }
    }
    case 'point': {
      const x = num(r.x), y = num(r.y)
      if (x === null || y === null) return null
      return { kind: 'point', x, y, label: str(r.label, 40) || undefined, color: color(r.color), temporary: r.temporary === true }
    }
    case 'segment': {
      const x1 = num(r.x1), y1 = num(r.y1), x2 = num(r.x2), y2 = num(r.y2)
      if (x1 === null || y1 === null || x2 === null || y2 === null) return null
      return { kind: 'segment', x1, y1, x2, y2, dashed: r.dashed === true, label: str(r.label, 40) || undefined, color: color(r.color) }
    }
    case 'slider': {
      const y = num(r.y)
      return y === null ? null : { kind: 'slider', y, label: str(r.label, 40) || undefined, color: color(r.color) }
    }
  }
  return null
}

export function sanitizeChalkScript(raw: unknown): ChalkScript | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const problem = Array.isArray(r.problem) ? r.problem.map((p) => str(p)).filter(Boolean).slice(0, 4) : []

  let graph: ChalkScript['graph'] = null
  const g = r.graph as Record<string, unknown> | null | undefined
  if (g && typeof g === 'object') {
    const xMin = num(g.xMin), xMax = num(g.xMax), yMin = num(g.yMin), yMax = num(g.yMax)
    if (xMin !== null && xMax !== null && yMin !== null && yMax !== null && xMax > xMin && yMax > yMin) {
      graph = { xMin, xMax, yMin, yMax }
    }
  }

  const steps: ChalkStep[] = (Array.isArray(r.steps) ? r.steps : [])
    .slice(0, MAX_STEPS)
    .map((s) => {
      const sr = (s ?? {}) as Record<string, unknown>
      const board = (Array.isArray(sr.board) ? sr.board : [])
        .map((it) => sanitizeItem(it, !!graph))
        .filter((it): it is ChalkItem => it !== null)
        .slice(0, 12)
      return { narration: str(sr.narration, 900), board }
    })
    .filter((s) => s.narration)

  if (steps.length === 0) return null
  return { problem, graph, steps }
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
      },
      required: ['xMin', 'xMax', 'yMin', 'yMax'],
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
                kind: { type: 'string', enum: ['text', 'answer', 'clear', 'axes', 'curve', 'point', 'segment', 'slider'] },
                text: { type: 'string' },
                color: { type: 'string', enum: COLORS },
                size: { type: 'string', enum: ['big', 'normal', 'small'] },
                indent: { type: 'boolean' },
                expr: { type: 'string' },
                from: { type: 'number' }, to: { type: 'number' },
                x: { type: 'number' }, y: { type: 'number' },
                x1: { type: 'number' }, y1: { type: 'number' }, x2: { type: 'number' }, y2: { type: 'number' },
                dashed: { type: 'boolean' },
                temporary: { type: 'boolean' },
                label: { type: 'string' },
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
