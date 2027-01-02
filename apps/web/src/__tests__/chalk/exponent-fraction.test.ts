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
  it('지수 {…} 안 가운데에 있는 분수도 키운다 (42번)', () => {
    expect(enlargeExponentFractions('a^{k-\\frac{3}{4}}')).toBe('a^{k-\\tfrac{3}{4}}')
    expect(enlargeExponentFractions('a^{\\alpha+k-\\frac34}=\\alpha+\\frac{3}{4}')).toBe('a^{\\alpha+k-\\tfrac34}=\\alpha+\\frac{3}{4}')
    expect(enlargeExponentFractions('2^{x^{\\frac12}}+\\frac{1}{2}')).toBe('2^{x^{\\tfrac12}}+\\frac{1}{2}')
  })
})
