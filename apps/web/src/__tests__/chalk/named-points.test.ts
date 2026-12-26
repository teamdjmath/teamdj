import { describe, it, expect } from 'vitest'
import { sanitizeChalkScript, type ChalkItem } from '@/lib/chalk/script'
import { findMissingPoints } from '@/lib/chalk/named-points'
import { buildAnswerParts } from '@/lib/qna-format'

const problem = ['포물선 $y^2=4x$ 위의 점 P에서 준선 $l$에 내린 수선의 발을 H라 하자.', '점 A(0, 5)에 대하여 $\\overline{AP}+\\overline{PH}$의 최솟값을 구하시오.']
const directrix = { kind: 'segment', x1: -1, y1: -2.7, x2: -1, y2: 7, label: 'x=-1' }
const P = { kind: 'point', x: 4, y: 4, label: 'P' }
const PH = { kind: 'segment', x1: 4, y1: 4, x2: -1, y2: 4, dashed: true }
const board = (items: unknown[], prob = problem): ChalkItem[] =>
  sanitizeChalkScript({ problem: prob, graph: { xMin: -3, xMax: 9, yMin: -3, yMax: 8 }, steps: [{ narration: 'a', board: items }] })!.steps[0].board
const named = (items: ChalkItem[], n: string) => items.filter((b) => b.kind === 'point' && b.label === n)

describe('수선의 발', () => {
  it('점선만 긋고 빠뜨린 H를 선 끝에 찍는다', () => {
    const b = board([directrix, P, PH])
    expect(b[3]).toMatchObject({ kind: 'point', x: -1, y: 4, label: 'H' })
  })
  it('이름 없이 찍은 점에는 이름만 단다', () => {
    const b = board([directrix, P, PH, { kind: 'point', x: -1, y: 4 }])
    expect(b).toHaveLength(4)
    expect(named(b, 'H')).toHaveLength(1)
  })
  it('다시 정리해도 두 번 찍지 않는다', () => {
    expect(named(board(board([directrix, P, PH])), 'H')).toHaveLength(1)
  })
  it('이름 있는 점에서 내린 수선을 고르고, 축까지 그은 보조선은 무시한다', () => {
    const b = board([directrix, P, PH, { kind: 'segment', x1: 4, y1: 4, x2: 4, y2: 0, dashed: true }, { kind: 'segment', x1: 1, y1: 2, x2: -1, y2: 2 }])
    expect(named(b, 'H')).toMatchObject([{ x: -1, y: 4 }])
  })
  it('자리가 하나로 정해지지 않거나 문제에 수선의 발이 없으면 찍지 않는다', () => {
    const two = [{ kind: 'segment', x1: 4, y1: 4, x2: -1, y2: 4 }, { kind: 'segment', x1: 1, y1: 2, x2: -1, y2: 2 }]
    expect(board([directrix, ...two])).toHaveLength(3)
    expect(board([directrix, P, PH], ['점 P에서 준선까지의 거리'])).toHaveLength(3)
  })
  it('x축에 내린 수선', () => {
    const b = board([P, { kind: 'segment', x1: 4, y1: 4, x2: 4, y2: 0 }], ['점 P에서 $x$축에 내린 수선의 발을 $\\mathrm{H}$라 하자.'])
    expect(named(b, 'H')).toMatchObject([{ x: 4, y: 0 }])
  })
})

describe('그림에서 빠진 이름', () => {
  it('문제에 나온 이름만 찾는다', () => {
    const steps = [{ narration: 'a', board: [P as ChalkItem] }]
    expect(findMissingPoints(problem, steps)).toEqual(['H', 'A'])
    expect(findMissingPoints(['원점 O와 점 P', '두 초점을 각각 F, F\'이라 하자. 선분 PQ'], steps)).toEqual(['F', "F'"])
  })
})

describe('답변 인사말', () => {
  const greet = (taName: string, taRole: string) => buildAnswerParts({ content: 'a', studentName: '홍길동', taName, taRole, isAiDraft: true, isTaReviewed: true }).greeting
  it('선생님 권한 계정을 쓰는 조교도 조교로 소개한다', () => {
    expect(greet('김조교', 'teacher')).toContain('**김조교** 조교입니다.')
    expect(greet('김조교', 'ta_desk')).toContain('**김조교** 조교입니다.')
    expect(greet('이동재', 'teacher')).toContain('**이동재** 선생입니다.')
  })
})
