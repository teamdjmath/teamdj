import { describe, expect, it } from 'vitest'
import { cleanPointLabel } from '@/lib/chalk/auto-math'
import { findFunctionMismatch, findPointProblems } from '@/lib/chalk/graph-check'
import { sanitizeChalkScript } from '@/lib/chalk/script'

// OMEGA 대수 1강 6번에서 나온 모양: 풀이는 y=x³과 y=x⁵를 비교, 그래프는 y=x³과 y=x⁴
const raw = {
  title: 't', problem: ['$y=x^3$과 $y=x^5$의 그래프를 비교하여라'],
  graph: { xMin: -2, xMax: 2, yMin: -2, yMax: 2 },
  steps: [
    { narration: 's', board: [{ kind: 'text', text: '$y=x^3$과 $y=x^5$는 $x=-1, 0, 1$에서 만난다' }] },
    { narration: 's', board: [
      { kind: 'axes' },
      { kind: 'curve', expr: 'x^3', label: 'y=x^3' },
      { kind: 'curve', expr: 'x^4', label: 'y=x^4' },
      { kind: 'point', x: 1, y: 1, label: '1, 1교점 똑같음' },
      { kind: 'point', x: 0, y: 0, label: '0, 0교점 똑같음' },
      { kind: 'point', x: -1, y: -1, label: '-1, -1교점 똑같음' },
    ] },
  ],
}

describe('점 이름표·점 위치 검사', () => {
  it('설명이 붙은 이름표는 좌표만 남긴다', () => {
    expect(cleanPointLabel('1, 1교점 똑같음')).toBe('(1, 1)')
    expect(cleanPointLabel('-1, -1교점 똑같음')).toBe('(-1, -1)')
    expect(cleanPointLabel('A(3, -1) 꼭짓점')).toBe('A(3, -1)')
    expect(cleanPointLabel('$(0, 0)$ 교점')).toBe('$(0, 0)$')
    expect(cleanPointLabel('(2, 4)')).toBe('(2, 4)')
    expect(cleanPointLabel('A')).toBe('A')
  })

  it('6번 대본을 다시 쓰게 한다', () => {
    const script = sanitizeChalkScript(raw)!
    const labels = script.steps[1].board.flatMap((b) => (b.kind === 'point' ? [b.label] : []))
    expect(labels).toEqual(['(1, 1)', '(0, 0)', '(-1, -1)'])
    expect(findPointProblems(raw, script)).toEqual(['점 (-1, -1)을 교점이라 했는데 그린 곡선 중 하나 위에만 있다'])
    expect(findFunctionMismatch(script)).toHaveLength(1)
    expect(findFunctionMismatch(script)[0]).toContain('x^4')
  })

  it('가로선 y=-1이 함께 있어도 함수가 바뀐 것은 잡는다', () => {
    const r = structuredClone(raw)
    r.steps[1].board.push({ kind: 'slider', y: -1 } as never)
    const pts = r.steps[1].board as { kind: string; temporary?: boolean }[]
    pts.filter((b) => b.kind === 'point').forEach((b) => { b.temporary = true })
    const script = sanitizeChalkScript(r)!
    expect(findFunctionMismatch(script)).toHaveLength(1)
  })

  it('맞게 그린 대본은 통과한다', () => {
    const r = structuredClone(raw)
    ;(r.steps[1].board[2] as { expr: string; label: string }) .expr = 'x^5'
    ;(r.steps[1].board[2] as { expr: string; label: string }).label = 'y=x^5'
    const script = sanitizeChalkScript(r)!
    expect(findPointProblems(r, script)).toEqual([])
    expect(findFunctionMismatch(script)).toEqual([])
  })

  it('곡선 어디에도 없는 점을 찾는다', () => {
    const r = structuredClone(raw)
    r.steps[1].board.push({ kind: 'point', x: 1.5, y: -1.5, label: 'P' } as never)
    const script = sanitizeChalkScript(r)!
    expect(findPointProblems(r, script)).toContain('점 (1.5, -1.5)이 그린 곡선·선 어디에도 없다')
  })

  it('가로선 없이 곡선 위에만 찍은 이름 없는 점을 찾는다', () => {
    const r = structuredClone(raw)
    r.steps[1].board.push({ kind: 'point', x: Math.cbrt(2), y: 2 } as never)
    const script = sanitizeChalkScript(r)!
    expect(findPointProblems(r, script).join()).toContain('무엇과 만나는 점인지')
    // 가로선 y=2를 함께 그리면 통과
    r.steps[1].board.push({ kind: 'slider', y: 2 } as never)
    const ok = sanitizeChalkScript(r)!
    expect(findPointProblems(r, ok).join()).not.toContain('무엇과 만나는 점인지')
  })
})

describe('최종 답 남기기', () => {
  it('항목이 많아도 answer는 잘리지 않는다', () => {
    const board = [
      ...Array.from({ length: 14 }, (_, i) => ({ kind: 'text', text: `줄 ${i}` })),
      { kind: 'answer', text: '답: 13/4' },
    ]
    const s = sanitizeChalkScript({ problem: ['p'], graph: null, steps: [{ narration: 'a', board }] })!
    expect(s.steps[0].board).toHaveLength(12)
    expect(s.steps[0].board.at(-1)).toEqual({ kind: 'answer', text: '답: 13/4' })
  })
  it('단계가 너무 많아도 마지막 단계는 남는다', () => {
    const steps = Array.from({ length: 20 }, (_, i) => ({ narration: `s${i}`, board: [] as unknown[] }))
    steps[19].board = [{ kind: 'answer', text: '답: 1' }]
    const s = sanitizeChalkScript({ problem: ['p'], graph: null, steps })!
    expect(s.steps.at(-1)!.narration).toBe('s19')
  })
})

describe('그래프 이름표 길이', () => {
  it('긴 TeX 이름표를 중간에서 자르지 않는다', () => {
    const lab = 'y=\\frac{1}{a}\\log_a\\left(x-\\frac{1}{a}\\right)-\\frac{1}{a}'
    const s = sanitizeChalkScript({ problem: ['p'], graph: { xMin: -1, xMax: 5, yMin: -1, yMax: 5 }, steps: [{ narration: 'a', board: [{ kind: 'curve', expr: 'log(x)', label: lab }] }] })!
    expect(s.steps[0].board[0]).toMatchObject({ label: lab })
  })
})
