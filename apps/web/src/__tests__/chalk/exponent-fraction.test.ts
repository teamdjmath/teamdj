import { describe, expect, it } from 'vitest'
import { enlargeExponentFractions } from '@/lib/markdown-math'

describe('지수에 든 분수 키우기', () => {
  it('지수의 \\frac만 \\tfrac로 바꾼다', () => {
    expect(enlargeExponentFractions('-2^{\\frac{3}{n}}')).toBe('-2^{\\tfrac{3}{n}}')
    expect(enlargeExponentFractions('2^\\frac{2}{n}')).toBe('2^\\tfrac{2}{n}')
    expect(enlargeExponentFractions('4^{ \\dfrac{1}{n}}')).toBe('4^{ \\tfrac{1}{n}}')
    expect(enlargeExponentFractions('\\frac{15}{n}')).toBe('\\frac{15}{n}')
    expect(enlargeExponentFractions('x^{2}\\frac{1}{2}')).toBe('x^{2}\\frac{1}{2}')
  })
})
