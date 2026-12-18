// 질문 등록 폼의 고정 선택지 (선생님 지정 순서). 실제 저장은 DB의 textbooks/subjects 행 id로 하므로,
// 페이지에서 이름으로 DB 행을 찾아 옵션을 만든다. DB에 없는 항목은 옵션에서 빠진다
// (101 마이그레이션이 전부 만들어 둔다).
export const QNA_TEXTBOOK_NAMES = ['DEVELOP', 'DEEP', 'ALPHA', 'BETA', 'GAMMA', 'OMEGA', '내신대비서'] as const

// label은 화면 표시, names는 DB 과목 이름 후보(앞에서부터 찾음)
export const QNA_SUBJECT_OPTIONS: { label: string; names: string[] }[] = [
  { label: '공통수학1', names: ['공통수학1'] },
  { label: '공통수학2', names: ['공통수학2'] },
  { label: '미적분1', names: ['미적분1'] },
  { label: '대수', names: ['대수'] },
  { label: '미적분2', names: ['미적분2'] },
  { label: '기하', names: ['기하'] },
  { label: '확통', names: ['확률과 통계', '확통'] },
]

export const QNA_TERMS = ['1학기', '2학기', '여름방학', '겨울방학'] as const
export type QnaTerm = (typeof QNA_TERMS)[number]

export const QNA_MAX_PROBLEM_NUMBER = 200
export const QNA_MAX_LESSON = 40

// 오늘 날짜로 기본 연도·학기를 고른다. 12월은 다음 해 겨울방학 특강으로 본다(학원 반 이름 관례: "2027 겨울방학").
export function defaultYearTerm(now: Date = new Date()): { year: number; term: QnaTerm } {
  const m = now.getMonth() + 1
  const y = now.getFullYear()
  if (m === 12) return { year: y + 1, term: '겨울방학' }
  if (m <= 2) return { year: y, term: '겨울방학' }
  if (m <= 6) return { year: y, term: '1학기' }
  if (m <= 8) return { year: y, term: '여름방학' }
  return { year: y, term: '2학기' }
}
