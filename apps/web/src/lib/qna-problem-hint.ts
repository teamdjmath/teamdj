// 학생이 고른 교재·강·번호를 AI에게 알려 준다. 사진에 여러 문제가 함께 찍히면(기하 ALPHA 4강 33번:
// 옆 문제가 잘려 찍힘) AI가 엉뚱한 문제를 풀었다 — 번호가 있으면 그 번호의 문제만 풀게 한다.
export function problemHint(q: {
  textbookName?: string | null
  unitType?: string | null
  unitNumber?: number | null
  problemNumber?: string | null
}): string {
  const num = q.problemNumber?.trim()
  if (!num) return ''
  const unit = q.unitType && q.unitNumber != null ? `${q.unitNumber}${q.unitType === 'volume' ? '권' : '강'} ` : ''
  const book = q.textbookName ? `${q.textbookName} ` : ''
  const label = /번$/.test(num) ? num : `${num}번`
  return (
    `[질문한 문제: ${book}${unit}${label}]\n` +
    `사진에 여러 문제가 함께 찍혀 있으면 문제 번호가 ${label.replace(/번$/, '')}인 문제만 풀 것. ` +
    `사진에서 그 번호를 찾을 수 없을 때만 사진 가운데에 가장 크게 찍힌 문제를 풀 것. ` +
    `문제의 조건·수치·묻는 것은 반드시 사진에서 직접 읽어 그대로 옮기고, 기억하는 비슷한 문제로 바꾸지 말 것.\n\n`
  )
}
