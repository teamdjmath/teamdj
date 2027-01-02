import { describe, expect, it } from 'vitest'
import { sanitizeChalkScript, type ChalkScript } from '@/lib/chalk/script'

// OMEGA 대수 2강 42번: 두 포물선을 교점 근처만 그려 중간에서 끊김
const graph = { xMin: -0.2, xMax: 3.4, yMin: -0.3, yMax: 4 }
const curves = (raw: unknown[]) =>
  (sanitizeChalkScript({ problem: ['문제'], graph, steps: [{ narration: '가', board: [{ kind: 'axes' }, ...raw] }] }) as ChalkScript)
    .steps[0].board.filter((b) => b.kind === 'curve')

describe('sanitizeChalkScript extends curves cut in mid-air', () => {
  it('extends the 42번 parabolas drawn only near A, B, C, D', () => {
    const [f, g] = curves([
      { kind: 'curve', expr: '2*x^2-3.5*x+3', from: 0.2, to: 1.9 },
      { kind: 'curve', expr: '2*x^2-7.5*x+7.5', from: 1.2, to: 3.0 },
    ])
    expect([f.from, f.to]).toEqual([undefined, undefined])
    expect([g.from, g.to]).toEqual([undefined, undefined])
  })
  it('keeps a log curve starting at its domain edge and a cut end outside the y-range', () => {
    const [l, p] = curves([
      { kind: 'curve', expr: 'ln(x-0.25)/ln(1.7171)-0.25', from: 0.3 },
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
