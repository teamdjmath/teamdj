import { describe, expect, it } from 'vitest'
import { problemHint } from '@/lib/qna-problem-hint'

describe('질문한 문제 번호 안내', () => {
  it('교재·강·번호를 알려 준다', () => {
    const h = problemHint({ textbookName: 'ALPHA', unitType: 'lecture', unitNumber: 4, problemNumber: '33' })
    expect(h).toContain('[질문한 문제: ALPHA 4강 33번]')
    expect(h).toContain('문제 번호가 33인 문제만')
  })
  it('번호가 없으면 아무것도 붙이지 않는다', () => {
    expect(problemHint({ textbookName: 'ALPHA', problemNumber: null })).toBe('')
  })
})
