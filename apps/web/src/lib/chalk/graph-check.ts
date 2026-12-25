// 대본의 그래프가 말하는 교점을 실제로 보여 주는지 확인한다.
// 예: 곡선을 x=5.5에서 끊었는데 y=8과는 x=6에서 만나면, 말로는 "세 점"인데 그림에는 한 점만 보인다.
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
