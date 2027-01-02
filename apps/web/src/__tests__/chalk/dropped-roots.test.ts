import { describe, expect, it } from 'vitest'
import { sanitizeChalkScript } from '@/lib/chalk/script'

const make = (problem: string[], texts: string[]) =>
  sanitizeChalkScript({ problem, graph: null, steps: [{ narration: '가', board: texts.map((text) => ({ kind: 'text', text })) }] })!.problem

describe('fixDroppedRoots', () => {
  it('restores 5√2 dropped to 52 in the 31번 summary', () => {
    const out = make(['$B$ 중심, 반지름 52인 원과 $y=\\log_2(x-n+1)+m-7$의 교점 $C$.'], ['$\\overline{BB\'}=\\sqrt{50}=5\\sqrt{2}$'])
    expect(out[0]).toBe('$B$ 중심, 반지름 $5\\sqrt{2}$인 원과 $y=\\log_2(x-n+1)+m-7$의 교점 $C$.')
  })
  it('leaves a real 52 alone when the board also uses 52', () => {
    const out = make(['반지름 52인 원'], ['$5\\sqrt{2}$', '넓이는 $52$'])
    expect(out[0]).toBe('반지름 52인 원')
  })
  it('does not touch numbers inside math or longer numbers', () => {
    const out = make(['$a=52$, 152개'], ['$5\\sqrt2$'])
    expect(out[0]).toBe('$a=52$, 152개')
  })
})
