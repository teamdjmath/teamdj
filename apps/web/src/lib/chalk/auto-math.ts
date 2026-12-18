// 대본이 수식을 $...$로 감싸지 않은 줄(예: "f(n): n^2+1의 n제곱근")을 위한 보정 —
// 한글이 아닌 구간 중 ^ _ \ 가 들어간 덩어리만 수식으로 감싼다.
export function autoMath(text: string): string {
  if (text.includes('$') || !/[\^_\\]/.test(text)) return text
  return text.replace(/[^\u3131-\uD79D]+/g, (seg) => {
    if (!/[\^_\\]/.test(seg)) return seg
    const lead = seg.match(/^\s*/)![0], trail = seg.match(/\s*$/)![0]
    const core = seg.trim()
    return core ? `${lead}$${core}$${trail}` : seg
  })
}

// 그래프 이름표에 영어 단어(odd/even)가 섞여 나오는 경우("y=x^{odd}") 학생 눈높이에 맞게
// 지수는 n으로 바꾸고 "(n은 홀수)"처럼 한국어 설명을 붙인다.
export function koreanizeLabel(label: string): string {
  const notes: string[] = []
  const swap = (s: string, word: string, ko: string) => {
    const re = new RegExp(`\\\\(?:text|mathrm|textrm)\\{\\s*${word}\\s*\\}|\\b${word}\\b`, 'gi')
    if (!re.test(s)) return s
    notes.push(`(n은 ${ko})`)
    return s.replace(re, 'n')
  }
  let out = swap(label, 'odd', '홀수')
  out = swap(out, 'even', '짝수')
  if (notes.length === 0) return label
  const expr = out.includes('$') ? out : `$${out.trim()}$`
  return `${expr} ${notes.join(' ')}`
}
