// 대본의 그래프가 말하는 교점을 실제로 보여 주는지 확인한다.
// 예: 곡선을 x=5.5에서 끊었는데 y=8과는 x=6에서 만나면, 말로는 "세 점"인데 그림에는 한 점만 보인다.
import { texToPlain } from './auto-math'
import { compileExpr } from './math-expr'
import type { ChalkScript } from './script'

export function findCutCurves(script: ChalkScript): string[] {
  const found = new Set<string>()
  for (const panel of [1, 2] as const) {
    const g = panel === 2 ? script.graph2 : script.graph
    if (!g) continue
    const items = script.steps.flatMap((s) => s.board).filter((b) => 'panel' in b && (b.panel === 2 ? 2 : 1) === panel)
    const lines = [...new Set(items.flatMap((b) => (b.kind === 'slider' ? [b.y] : [])))]
    const curves = items.flatMap((b) => {
      if (b.kind !== 'curve') return []
      try {
        return [{ f: compileExpr(b.expr), from: Math.max(g.xMin, b.from ?? g.xMin), to: Math.min(g.xMax, b.to ?? g.xMax) }]
      } catch { return [] }
    })
    const width = g.xMax - g.xMin
    const eps = width / 1000
    for (const c of curves) {
      for (const [end, dir] of [[c.from, -1], [c.to, 1]] as const) {
        // 다른 곡선과 이어지는 끝(절댓값 그래프의 꺾인 점 등)은 끊긴 것이 아니다
        if (curves.some((o) => o !== c && (Math.abs(o.from - end) < eps || Math.abs(o.to - end) < eps))) continue
        const start = c.f(end)
        if (!Number.isFinite(start)) continue
        for (const y of lines) {
          for (let i = 1; i <= 20; i++) {
            const v = c.f(end + (dir * width * 0.15 * i) / 20)
            if (!Number.isFinite(v)) break
            if (start !== y && (start - y) * (v - y) <= 0) { found.add(`y=${y}`); break }
          }
        }
      }
    }
  }
  return [...found]
}

// 찍은 점이 그래프와 맞는지 확인한다(OMEGA 대수 1강 6번: 풀이는 y=x³과 y=x⁵를 비교하는데 그래프는 y=x⁴를 그려,
// y=x⁴ 위에 없는 (-1, -1)에 "교점"이 붙었다). 이름표는 정리 단계에서 한글이 떨어지므로 모델이 쓴 원본(raw)으로 본다.
// - 어떤 곡선·선분·가로선·축 위에도 없는 점
// - 이름표에 "교점·만나는 점"이라 했는데 곡선·선분 중 두 개 위에 있지 않은 점(가로선과의 교점은 temporary로 찍는다)
export function findPointProblems(raw: unknown, script: ChalkScript): string[] {
  const out = new Set<string>()
  const r = (raw ?? {}) as { steps?: Array<{ board?: unknown[] }> }
  const rawPoints = (r.steps ?? []).flatMap((s) => (Array.isArray(s?.board) ? s.board : [])).filter(
    (b): b is { kind: 'point'; x: number; y: number; label?: unknown; temporary?: unknown; panel?: unknown } =>
      !!b && typeof b === 'object' && (b as { kind?: unknown }).kind === 'point' && Number.isFinite((b as { x?: unknown }).x) && Number.isFinite((b as { y?: unknown }).y),
  )
  for (const panel of [1, 2] as const) {
    const g = panel === 2 ? script.graph2 : script.graph
    if (!g) continue
    const items = script.steps.flatMap((s) => s.board).filter((b) => 'panel' in b && (b.panel === 2 ? 2 : 1) === panel)
    const tol = Math.max(g.xMax - g.xMin, g.yMax - g.yMin) * 0.02
    const onThings: Array<(x: number, y: number) => boolean> = []
    const onLines: Array<(x: number, y: number) => boolean> = [] // 곡선·선분만
    for (const b of items) {
      if (b.kind === 'curve') {
        try {
          const f = compileExpr(b.expr)
          const from = b.from ?? g.xMin, to = b.to ?? g.xMax
          const fn = (x: number, y: number) => x >= from - tol && x <= to + tol && Math.abs(f(x) - y) <= tol
          onThings.push(fn); onLines.push(fn)
        } catch { /* 그리지 못하는 곡선은 건너뛴다 */ }
      } else if (b.kind === 'segment') {
        const fn = (x: number, y: number) => {
          const dx = b.x2 - b.x1, dy = b.y2 - b.y1, len2 = dx * dx + dy * dy
          const t = len2 ? Math.max(0, Math.min(1, ((x - b.x1) * dx + (y - b.y1) * dy) / len2)) : 0
          return Math.hypot(b.x1 + t * dx - x, b.y1 + t * dy - y) <= tol
        }
        onThings.push(fn); onLines.push(fn)
      } else if (b.kind === 'slider') onThings.push((_x, y) => Math.abs(y - b.y) <= tol)
      else if (b.kind === 'axes') onThings.push((x, y) => Math.abs(x) <= tol || Math.abs(y) <= tol)
    }
    if (!onLines.length) continue
    for (const p of rawPoints) {
      if ((p.panel === 2 ? 2 : 1) !== panel) continue
      const name = `(${p.x}, ${p.y})`
      if (!onThings.some((f) => f(p.x, p.y))) { out.add(`점 ${name}이 그린 곡선·선 어디에도 없다`); continue }
      const label = typeof p.label === 'string' ? p.label : ''
      // 곡선 하나 위에만 있고 축·가로선·다른 선과는 만나지 않는, 이름 없는 점은 무슨 점인지 알 수 없다
      // (6번 다시 만든 영상: y=x^a 위에 y=b 직선 없이 점만 여러 개). 이름 붙인 꼭짓점 등은 그대로 둔다
      if (!label.trim() && onThings.filter((f) => f(p.x, p.y)).length < 2) {
        out.add(`점 ${name}이 곡선 하나 위에만 있고 무엇과 만나는 점인지 그림에 없다`)
        continue
      }
      if (p.temporary !== true && /교점|만나는/.test(label) && onLines.filter((f) => f(p.x, p.y)).length < 2) {
        out.add(`점 ${name}을 교점이라 했는데 그린 곡선 중 하나 위에만 있다`)
      }
    }
  }
  return [...out]
}

// 풀이에 쓴 함수와 그래프에 그린 함수가 다른지 본다(6번: 풀이엔 y=x⁵, 그래프엔 y=x⁴).
// 판서에 적은 y=… 식 중 그래프에 없는 식이 있고, 동시에 그래프에는 판서 어디에도 안 적힌 곡선이 있을 때만 알린다
// (그리지 않은 식을 말로만 다루는 경우는 흔하므로, 둘이 함께 있을 때만 바뀐 것으로 본다)
export function findFunctionMismatch(script: ChalkScript): string[] {
  if (!script.graph && !script.graph2) return []
  const texts = [
    ...script.problem,
    ...script.steps.flatMap((s) => s.board.flatMap((b) => {
      if (b.kind === 'text' || b.kind === 'answer') return [b.text]
      if (b.kind === 'table') return [...(b.header ?? []), ...b.rows.flat()]
      return []
    })),
  ]
  type Eq = { src: string; f: (x: number) => number }
  const written: Eq[] = []
  for (const t of texts) {
    const plain = texToPlain(t.replace(/\$/g, ' ')).replace(/·/g, '*').replace(/√/g, 'sqrt')
    for (const m of plain.matchAll(/(?:^|[^a-zA-Z])y\s*=\s*([-+*/^().\dx sqrt]+)/g)) {
      const src = m[1].replace(/[\s+\-*/^(]+$/, '').trim()
      if (!/x/.test(src)) continue
      try { written.push({ src, f: compileExpr(src) }) } catch { /* 해석 못 하는 식은 건너뛴다 */ }
    }
  }
  if (!written.length) return []
  const drawn: Eq[] = script.steps.flatMap((s) => s.board).flatMap((b) => {
    if (b.kind !== 'curve') return []
    try { return [{ src: b.expr, f: compileExpr(b.expr) }] } catch { return [] }
  })
  if (!drawn.length) return []
  const xs = [-2.3, -1.7, -0.6, 0.4, 0.9, 1.3, 2.1, 3.7]
  const same = (a: Eq, b: Eq) => {
    let n = 0
    for (const x of xs) {
      const u = a.f(x), v = b.f(x)
      if (!Number.isFinite(u) || !Number.isFinite(v)) continue
      if (Math.abs(u - v) > 1e-6 * Math.max(1, Math.abs(u))) return false
      n++
    }
    return n >= 3
  }
  const undrawn = written.filter((w) => !drawn.some((d) => same(w, d)))
  const unwritten = drawn.filter((d) => !written.some((w) => same(w, d)))
  if (!undrawn.length || !unwritten.length) return []
  return [`풀이에 쓴 y=${undrawn.map((w) => w.src).join(', y=')}은 그래프에 없고, 그래프의 곡선 ${unwritten.map((d) => d.src).join(', ')}은 풀이에 없다`]
}

// 지수함수처럼 x축을 점근선으로 갖는 곡선이 x축에 거의 붙어(세로 범위의 2.5% 이내) 그려지면 선 두께에 묻혀
// x축과 구분이 안 된다(OMEGA 대수 2강 21번: y=b(1/3)^x와 점 C(·, 1/40)가 x축에 붙어 보임, 선생님 지적).
// 곡선이 x축을 넘지 않으면서 가로폭의 15% 이상 그렇게 붙어 있거나, 이름 붙은 점이 그렇게 붙어 있으면 알려 준다.
export function findAsymptoteHugging(script: ChalkScript): string[] {
  const out = new Set<string>()
  for (const panel of [1, 2] as const) {
    const g = panel === 2 ? script.graph2 : script.graph
    if (!g || !(g.yMin <= 0 && g.yMax >= 0)) continue
    const items = script.steps.flatMap((s) => s.board).filter((b) => 'panel' in b && (b.panel === 2 ? 2 : 1) === panel)
    const near = (g.yMax - g.yMin) * 0.025
    for (const b of items) {
      if (b.kind === 'curve') {
        let f: (x: number) => number
        try { f = compileExpr(b.expr) } catch { continue }
        const from = Math.max(g.xMin, b.from ?? g.xMin), to = Math.min(g.xMax, b.to ?? g.xMax)
        const N = 200
        let hug = 0, pos = 0, neg = 0
        for (let i = 0; i <= N; i++) {
          const y = f(from + ((to - from) * i) / N)
          if (!Number.isFinite(y)) continue
          if (y > 1e-9) pos++
          else if (y < -1e-9) neg++
          if (y !== 0 && Math.abs(y) < near) hug++
        }
        // x축을 가로지르는 곡선(직선·다항식)은 잠깐 지나갈 뿐이라 제외
        if (pos > 0 && neg > 0) continue
        if (hug / (N + 1) >= 0.15 * ((to - from) / (g.xMax - g.xMin))) {
          out.add(`곡선 ${b.label ? texToPlain(b.label) : b.expr}이 x축(점근선)에 거의 붙어 x축과 구분이 안 된다`)
        }
      } else if (b.kind === 'point' && b.label && b.y !== 0 && Math.abs(b.y) < near) {
        out.add(`점 ${b.label}의 y좌표가 0에 너무 가까워 x축 위에 있는 것처럼 보인다`)
      }
    }
  }
  return [...out]
}

// 포물선처럼 양쪽이 위(또는 아래)로 뻗는 다항함수가 좌표평면 옆 끝에서 잘려 한쪽이 안 보이면 알려 준다
// (OMEGA 대수 2강 42번: y=2x²-7/2x+3을 x=0에서 끊어 꼭짓점 왼쪽이 사라짐, 선생님 지적).
// 지수·로그·무리함수는 옆으로 뻗는 게 자연스러워 빼고, from/to로 정의역을 정한 곡선도 뺀다.
export function findSideCutPolynomials(script: ChalkScript): string[] {
  const out = new Set<string>()
  for (const panel of [1, 2] as const) {
    const g = panel === 2 ? script.graph2 : script.graph
    if (!g) continue
    const items = script.steps.flatMap((s) => s.board).filter((b) => 'panel' in b && (b.panel === 2 ? 2 : 1) === panel)
    const margin = (g.yMax - g.yMin) * 0.03
    for (const b of items) {
      if (b.kind !== 'curve' || b.from !== undefined || b.to !== undefined) continue
      const e = b.expr.replace(/\s/g, '')
      if (!/^[0-9x+\-*/^().]+$/.test(e) || /\^x|\^\([^)]*x/.test(e)) continue
      let f: (x: number) => number
      try { f = compileExpr(b.expr) } catch { continue }
      const xs = [g.xMin, (g.xMin + g.xMax) / 2, g.xMax]
      const [a, m, c] = xs.map(f)
      if (![a, m, c].every(Number.isFinite)) continue
      // 직선(일차함수)은 옆 끝으로 나가는 게 정상
      if (Math.abs(a + c - 2 * m) < 1e-9 * (1 + Math.abs(m))) continue
      for (const y of [a, c]) {
        if (y > g.yMin + margin && y < g.yMax - margin) { out.add(b.label ? texToPlain(b.label) : b.expr); break }
      }
    }
  }
  return [...out]
}

// 문제에 "y = (x의 식)"으로 나온 곡선이 그래프에 다 그려졌는지 센다(OMEGA 대수 2강 42번: 곡선 네 개 중
// 밑이 문자 a인 y=a^x, y=log_a(…)를 빼고 포물선 두 개만 그림, 선생님 "그래프 다 그려줘").
// 그린 곡선(서로 다른 식)·이름 붙은 선분 수가 문제 속 곡선 수보다 적을 때만 문제 속 곡선 식 목록을 돌려준다.
export function findMissingProblemCurves(script: ChalkScript): string[] {
  if (!script.graph) return []
  const wanted = new Set<string>()
  for (const line of script.problem) {
    for (const [, math] of line.matchAll(/\$([^$]+)\$/g)) {
      const parts = math.split(/(?<![a-zA-Z])y\s*=/).slice(1)
      for (const part of parts) {
        let depth = 0
        let end = part.length
        for (let i = 0; i < part.length; i++) {
          const ch = part[i]
          if (ch === '{' || ch === '(') depth++
          else if (ch === '}' || ch === ')') depth--
          else if ((ch === ',' || ch === '<' || ch === '>') && depth <= 0) { end = i; break }
          else if (part.startsWith('\\quad', i) && depth <= 0) { end = i; break }
        }
        const rhs = part.slice(0, end).replace(/\s+/g, '').replace(/\\[,;!]/g, '')
        // x가 들어 있는 식만(y=k 같은 가로선은 뺀다). \max 같은 명령어 속 x는 세지 않는다
        if (rhs && /x/.test(rhs.replace(/\\[a-zA-Z]+/g, ''))) wanted.add(rhs)
      }
    }
  }
  if (wanted.size === 0) return []
  const items = script.steps.flatMap((s) => s.board)
  const drawn = new Set(items.flatMap((b) => (b.kind === 'curve' ? [b.expr.replace(/\s+/g, '')] : [])))
  const lines = items.filter((b) => b.kind === 'segment' && !!b.label && /y\s*=/.test(b.label)).length
  return drawn.size + lines < wanted.size ? [...wanted].map((r) => `y=${r}`) : []
}
