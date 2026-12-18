import { describe, it, expect } from 'vitest'
import { compileExpr } from '@/lib/chalk/math-expr'
import { sanitizeChalkScript } from '@/lib/chalk/script'

describe('compileExpr', () => {
  it('evaluates polynomials with ^ and implicit multiplication', () => {
    expect(compileExpr('x^2 - 2*x - 3')(1)).toBe(-4)
    expect(compileExpr('2x(x-1)')(3)).toBe(12)
    expect(compileExpr('-x^2')(2)).toBe(-4)
    expect(compileExpr('x ** 3')(2)).toBe(8)
  })
  it('supports functions and constants', () => {
    expect(compileExpr('sqrt(x)')(9)).toBe(3)
    expect(compileExpr('abs(x - 2)')(0)).toBe(2)
    expect(compileExpr('sin(pi/2)')(0)).toBeCloseTo(1)
    expect(compileExpr('ln(e)')(0)).toBeCloseTo(1)
    expect(compileExpr('3 − x')(1)).toBe(2)
  })
  it('rejects unknown names and code', () => {
    expect(() => compileExpr('alert(1)')).toThrow()
    expect(() => compileExpr('x; 1')).toThrow()
    expect(() => compileExpr('(x+1')).toThrow()
  })
})

describe('sanitizeChalkScript', () => {
  it('keeps valid items and drops broken ones', () => {
    const s = sanitizeChalkScript({
      problem: ['문제', 5],
      graph: { xMin: -3, xMax: 5, yMin: -7, yMax: 5 },
      steps: [
        { narration: '자, 같이 볼게요.', board: [{ kind: 'text', text: '$x^2$', color: 'yellow' }, { kind: 'axes' }, { kind: 'curve', expr: 'bad$' }, { kind: 'point', x: 1 }, { kind: 'slider', y: 2 }] },
        { narration: '', board: [] },
      ],
    })
    expect(s?.problem).toEqual(['문제'])
    expect(s?.steps).toHaveLength(1)
    expect(s?.steps[0].board.map((b) => b.kind)).toEqual(['text', 'axes', 'slider'])
  })
  it('drops graph items when graph range is missing', () => {
    const s = sanitizeChalkScript({ problem: [], graph: null, steps: [{ narration: 'a', board: [{ kind: 'axes' }, { kind: 'answer', text: '답' }] }] })
    expect(s?.graph).toBeNull()
    expect(s?.steps[0].board).toEqual([{ kind: 'answer', text: '답' }])
  })
  it('returns null without steps', () => {
    expect(sanitizeChalkScript({ problem: [], graph: null, steps: [] })).toBeNull()
  })
})
