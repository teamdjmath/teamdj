import { describe, expect, it } from 'vitest'
import { findAsymptoteHugging, findSideCutPolynomials } from '@/lib/chalk/graph-check'
import type { ChalkScript } from '@/lib/chalk/script'

const make = (board: ChalkScript['steps'][number]['board'], yMax = 3): ChalkScript => ({
  problem: ['문제'],
  graph: { xMin: -1, xMax: 6, yMin: -1, yMax },
  steps: [{ narration: '가', board: [{ kind: 'axes', panel: undefined }, ...board.map((b) => ({ ...b, panel: undefined }))] as ChalkScript['steps'][number]['board'] }],
})

describe('findAsymptoteHugging', () => {
  it('flags an exponential curve and a point glued to the x-axis (21번)', () => {
    const out = findAsymptoteHugging(make([
      { kind: 'curve', expr: '(81/40)*3^(1-x)', label: 'y=b(\\frac13)^x' },
      { kind: 'point', x: 5, y: 1 / 40, label: 'C' },
    ]))
    expect(out.some((s) => s.includes('곡선'))).toBe(true)
    expect(out.some((s) => s.includes('점 C'))).toBe(true)
  })
  it('ignores lines crossing the x-axis and points on it', () => {
    expect(findAsymptoteHugging(make([
      { kind: 'curve', expr: '-3*x+6', label: 'y=-3x+6' },
      { kind: 'point', x: 2, y: 0, label: 'D' },
    ]))).toEqual([])
  })
  it('ignores an exponential that stays well above the axis', () => {
    expect(findAsymptoteHugging(make([{ kind: 'curve', expr: '2^x', label: 'y=2^x' }], 8))).toEqual([])
  })
})

describe('findSideCutPolynomials', () => {
  const mk = (xMin: number, board: ChalkScript['steps'][number]['board']): ChalkScript => ({
    problem: ['문제'],
    graph: { xMin, xMax: 4, yMin: -1, yMax: 6 },
    steps: [{ narration: '가', board: board.map((b) => ({ ...b, panel: undefined })) as ChalkScript['steps'][number]['board'] }],
  })
  it('flags a parabola cut at the y-axis (42번)', () => {
    expect(findSideCutPolynomials(mk(0, [{ kind: 'curve', expr: '2*x^2-3.5*x+3', label: 'y=f(x)' }]))).toEqual(['y=f(x)'])
  })
  it('accepts the same parabola when both arms leave through the top', () => {
    expect(findSideCutPolynomials(mk(-1, [{ kind: 'curve', expr: '2*x^2-3.5*x+3', label: 'y=f(x)' }]))).toEqual([])
  })
  it('ignores lines and exponentials', () => {
    expect(findSideCutPolynomials(mk(0, [
      { kind: 'curve', expr: '-x+3', label: 'l' },
      { kind: 'curve', expr: '2^x', label: 'y=2^x' },
    ]))).toEqual([])
  })
})
