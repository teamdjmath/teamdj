import { describe, expect, it } from 'vitest'
import { findMissingProblemCurves } from '@/lib/chalk/graph-check'
import { sanitizeChalkScript, type ChalkScript } from '@/lib/chalk/script'

// OMEGA 대수 2강 42번: a = (3/2)^(4/3), A(3/4, 3/2), B(3/2, 9/4), C(5/2, 5/4), D(7/4, 1/2)
const A = '1.7171'
const problem42 = [
  '두 곡선 $y=a^x, y=2x^2-\\frac{7}{2}x+3$은 점 A, B를 지나고',
  '두 곡선 $y=\\log_a(x-\\frac{1}{4})-\\frac{1}{4}, y=2x^2-\\frac{15}{2}x+\\frac{15}{2}$는 점 C, D를 지난다.',
  '$a^3=\\frac{q}{p}$일 때, $p+q$의 값을 구하시오.',
]
const graph = { xMin: -0.2, xMax: 3.4, yMin: -0.3, yMax: 4 }

const step = (board: unknown[]) => ({ narration: '가', board })

describe('findMissingProblemCurves', () => {
  it('flags 42번 when only the two parabolas are drawn', () => {
    const s = sanitizeChalkScript({
      problem: problem42, graph,
      steps: [step([{ kind: 'axes' }, { kind: 'curve', expr: '2*x^2-3.5*x+3', label: 'y=f(x)' }, { kind: 'curve', expr: '2*x^2-7.5*x+7.5', label: 'y=g(x)' }])],
    }) as ChalkScript
    const out = findMissingProblemCurves(s)
    expect(out).toHaveLength(4)
    expect(out[0]).toBe('y=a^x')
  })
  it('accepts 42번 when all four curves are drawn', () => {
    const s = sanitizeChalkScript({
      problem: problem42, graph,
      steps: [step([
        { kind: 'axes' },
        { kind: 'curve', expr: `${A}^x`, label: 'y=a^x' },
        { kind: 'curve', expr: '2*x^2-3.5*x+3', label: 'y=f(x)' },
        { kind: 'curve', expr: `ln(x-0.25)/ln(${A})-0.25`, label: 'y=\\log_a(x-\\frac14)-\\frac14' },
        { kind: 'curve', expr: '2*x^2-7.5*x+7.5', label: 'y=g(x)' },
      ])],
    }) as ChalkScript
    expect(findMissingProblemCurves(s)).toEqual([])
  })
  it('ignores horizontal lines like y=k and problems without a graph', () => {
    const s = sanitizeChalkScript({
      problem: ['곡선 $y=x^2$와 직선 $y=k$'], graph,
      steps: [step([{ kind: 'axes' }, { kind: 'curve', expr: 'x^2' }])],
    }) as ChalkScript
    expect(findMissingProblemCurves(s)).toEqual([])
    expect(findMissingProblemCurves({ ...s, graph: null })).toEqual([])
  })
})

describe('sanitizeChalkScript extends curves cut in mid-air', () => {
  const curves = (raw: unknown[]) =>
    (sanitizeChalkScript({ problem: ['문제'], graph, steps: [step([{ kind: 'axes' }, ...raw])] }) as ChalkScript)
      .steps[0].board.filter((b) => b.kind === 'curve')
  it('extends the 42번 parabolas drawn only near A, B, C, D', () => {
    const [f, g] = curves([
      { kind: 'curve', expr: '2*x^2-3.5*x+3', from: 0.2, to: 1.9 },
      { kind: 'curve', expr: '2*x^2-7.5*x+7.5', from: 1.2, to: 3.0 },
    ])
    expect([f.from, f.to]).toEqual([undefined, undefined])
    // g(3.0)=3, 아직 범위 안이라 끝까지 잇는다
    expect([g.from, g.to]).toEqual([undefined, undefined])
  })
  it('keeps a log curve starting at its domain edge and a cut end outside the y-range', () => {
    const [l, p] = curves([
      { kind: 'curve', expr: `ln(x-0.25)/ln(${A})-0.25`, from: 0.3 },
      { kind: 'curve', expr: 'x^2', to: 2.5 },
    ])
    expect(l.from).toBe(0.3)
    expect(p.to).toBe(2.5)
  })
  it('keeps piecewise pieces that meet and short straight lines', () => {
    const [a, b, t] = curves([
      { kind: 'curve', expr: 'x^2', from: 0.5, to: 1.5 },
      { kind: 'curve', expr: '3-x', from: 1.5, to: 2.5 },
      { kind: 'curve', expr: '2*x-1', from: 0.8, to: 1.2 },
    ])
    expect(a.to).toBe(1.5)
    expect(b.from).toBe(1.5)
    expect([t.from, t.to]).toEqual([0.8, 1.2])
  })
})
