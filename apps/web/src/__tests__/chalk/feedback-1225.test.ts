import { describe, it, expect } from 'vitest'
import { findOffCurriculum, replaceOffCurriculum } from '@/lib/chalk/curriculum'
import { sanitizeChalkScript } from '@/lib/chalk/script'
import { findCutCurves } from '@/lib/chalk/graph-check'

const range = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 }

describe('교육과정 밖 표현', () => {
  it('gcd, mod 등을 찾고 평범한 풀이는 통과시킨다', () => {
    expect(findOffCurriculum('$L=\\frac{12}{\\gcd(a,12)}$')).toEqual(['gcd'])
    expect(findOffCurriculum('$n \\equiv 1 \\pmod{4}$')).toEqual(['mod', '합동식'])
    expect(findOffCurriculum('$\\lim_{x\\to 2}f(x)$, 최대공약수, $\\{x\\mid x>0\\}$')).toEqual([])
  })
  it('gcd, lcm 기호를 우리말로 바꾼다', () => {
    expect(replaceOffCurriculum('$\\frac{12}{\\gcd(a,12)}$의 배수')).toBe('$\\frac{12}{(a, 12\\text{의 최대공약수})}$의 배수')
    expect(replaceOffCurriculum('$\\operatorname{lcm}\\left(2,3\\right)$')).toBe('$(2, 3\\text{의 최소공배수})$')
    expect(replaceOffCurriculum('gcd(4,6)=2')).toBe('(4, 6의 최대공약수)=2')
  })
})

describe('그래프 두 개', () => {
  const board = [{ kind: 'axes' }, { kind: 'axes', panel: 2 }, { kind: 'curve', expr: 'x^2', panel: 2 }]
  it('graph2가 있으면 panel 2 항목을 남긴다', () => {
    const s = sanitizeChalkScript({ problem: [], graph: { ...range, title: '$n$이 홀수일 때' }, graph2: { ...range, title: '$n$이 짝수일 때' }, steps: [{ narration: 'a', board }] })
    expect(s?.graph2?.title).toBe('$n$이 짝수일 때')
    expect(s?.steps[0].board).toHaveLength(3)
    expect(s?.steps[0].board[2]).toMatchObject({ kind: 'curve', panel: 2 })
  })
  it('graph2가 없으면 panel 2 항목도 첫 좌표평면에 그린다', () => {
    const s = sanitizeChalkScript({ problem: [], graph: range, graph2: null, steps: [{ narration: 'a', board }] })
    expect(s?.graph2).toBeUndefined()
    expect(s?.steps[0].board).toHaveLength(3)
    expect(s?.steps[0].board[2]).toMatchObject({ kind: 'curve', panel: undefined })
  })
})

describe('가로선 이름표', () => {
  const label = (text: string, sliderLabel?: string) => {
    const s = sanitizeChalkScript({ problem: ['$y=g(x)$'], graph: range, steps: [{ narration: 'a', board: [{ kind: 'text', text }, { kind: 'slider', y: 1, label: sliderLabel }] }] })
    const item = s?.steps[0].board[1]
    return item?.kind === 'slider' ? item.label : null
  }
  it('판서에 쓴 문자에 맞춘다', () => {
    expect(label('$y=g(x)$와 $y=n$의 교점', 'y=k')).toBe('y=n')
    expect(label('$y=n$')).toBe('y=n')
  })
  it('판서가 y=k이거나 직접 정한 이름표면 그대로 둔다', () => {
    expect(label('$y=n$, $y=k$', 'y=k')).toBe('y=k')
    expect(label('$y=n$', 'y=4')).toBe('y=4')
  })
})

describe('끊긴 곡선', () => {
  // 정리 단계(sanitize)는 허공에서 끊긴 끝을 이어 붙이므로, 검사만 보려고 정리 전 대본을 직접 만든다
  const check = (xMax: number, end: number, ys: number[]) => findCutCurves({
    problem: [], graph: { xMin: -xMax, xMax, yMin: -3, yMax: 12 },
    steps: [{ narration: 'a', board: [
      { kind: 'curve', expr: 'x^2-6*x+8', from: 0, to: end, panel: undefined }, { kind: 'curve', expr: 'x^2+6*x+8', from: -end, to: 0, panel: undefined },
      ...ys.map((y) => ({ kind: 'slider' as const, y, label: 'y=n', panel: undefined })),
    ] }],
  })
  it('가로선과 만나기 전에 끊긴 곡선을 찾는다', () => {
    expect(check(6, 5.5, [-3, -1, 4, 8, 10])).toEqual(['y=8', 'y=10'])
  })
  it('교점이 다 보이면 통과시킨다 (y축에서 이어지는 끝은 무시)', () => {
    expect(check(7, 6.5, [-3, -1, 4, 8, 10])).toEqual([])
  })
})
