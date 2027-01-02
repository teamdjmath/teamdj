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

// "= a_1 - a_{N+1}"처럼 앞 줄 식에 이어지는 줄인지 — 판이 넘쳐 지울 때 앞 줄과 같이 다음 화면으로 넘긴다
const CONTINUES = /^\s*\$?\s*(?:=|<|>|≤|≥|⇒|→|∴|\\(?:le|ge|leq|geq|ne|Rightarrow|Leftrightarrow|therefore|to|approx)(?![a-zA-Z]))/
export function continuesPrevious(text: string): boolean {
  return CONTINUES.test(text)
}

// 짧은 제목 줄("부분합 전개")인지 — 바로 아래 식과 떨어지지 않게 같이 넘긴다
export function isHeadingLine(text: string): boolean {
  return !text.includes('$') && text.trim().length <= 20
}

// 모델이 JSON에 "\triangle"을 역슬래시 하나로 쓰면 \t가 탭으로 읽혀 "riangle"만 남는다.
// \frac(폼피드), \beta·\bar(백스페이스), \right·\rho(CR), \neq·\nu(줄바꿈)도 같은 식으로 깨진다 — 되돌린다.
const N_COMMANDS = /\n(?=(?:eq|e|u|ot|otin|abla|i|eg|exists|parallel|mid|leq|geq|subseteq)(?![a-zA-Z]))/g
export function restoreTexEscapes(text: string): string {
  return text
    // 모델이 역슬래시를 글자로 풀어 "\\backslashsqrt{2}"처럼 쓰면 KaTeX가 못 그려 "52"만 남는다(OMEGA 대수 2강 31번 요약)
    .replace(/\\backslash\s*(?=[a-zA-Z])/g, '\\')
    .replace(/\t(?=[a-zA-Z])/g, '\\t')
    .replace(/\f(?=[a-zA-Z])/g, '\\f')
    .replace(/\x08(?=[a-zA-Z])/g, '\\b')
    .replace(/\r(?=[a-zA-Z])/g, '\\r')
    .replace(/\v(?=[a-zA-Z])/g, '\\v')
    .replace(N_COMMANDS, '\\n')
}

// \text{...} 안에 수식 명령(\sqrt, \frac, ^ 등)이 들어가면 KaTeX가 빨간 원문을 보여 준다.
// 예: "2\text{\sqrt{3}}". 한글이 없는 글 상자는 껍데기만 벗겨 수식으로 그린다.
const TEXT_OK_COMMANDS = new Set(['times', 'rightarrow', 'to', 'Rightarrow', 'therefore', 'cdot', 'le', 'ge', 'ne', 'pm'])
export function unwrapMathInText(tex: string): string {
  let out = ''
  let i = 0
  while (i < tex.length) {
    const at = tex.indexOf('\\text{', i)
    if (at < 0) { out += tex.slice(i); break }
    out += tex.slice(i, at)
    let depth = 0, j = at + 5
    for (; j < tex.length; j++) {
      if (tex[j] === '{') depth++
      else if (tex[j] === '}' && --depth === 0) break
    }
    if (j >= tex.length) { out += tex.slice(at); break }
    const inner = tex.slice(at + 6, j)
    const commands = [...inner.matchAll(/\\([a-zA-Z]+)/g)].map((m) => m[1])
    const mathy = /[\^_{}]/.test(inner) || commands.some((c) => !TEXT_OK_COMMANDS.has(c))
    out += mathy && !HANGUL_RE.test(inner) ? inner : tex.slice(at, j + 1)
    i = j + 1
  }
  return out
}
const HANGUL_RE = /[\u3131-\uD79D]/

// KaTeX가 끝내 못 그리는 식은 빨간 원문 대신 읽을 수 있는 글자로 보여 준다
export function texToPlain(tex: string): string {
  let s = tex
  for (let n = 0; n < 5; n++) {
    s = s
      .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
      .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
      .replace(/\\text\{([^{}]*)\}/g, '$1')
  }
  return s
    .replace(/\\(times)/g, '×').replace(/\\(cdot)/g, '·').replace(/\\(le|leq)(?![a-zA-Z])/g, '≤').replace(/\\(ge|geq)(?![a-zA-Z])/g, '≥')
    .replace(/\\(ne|neq)(?![a-zA-Z])/g, '≠').replace(/\\pi(?![a-zA-Z])/g, 'π').replace(/\\infty/g, '∞').replace(/\\(to|rightarrow)(?![a-zA-Z])/g, '→')
    .replace(/\\(log|ln|sin|cos|tan|lim|max|min)(?![a-zA-Z])/g, '$1').replace(/\\[a-zA-Z]+/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim()
}

// 점 이름표는 "A", "(1, 1)", "A(3, -1)"처럼 짧게 — 대본이 "1, 1교점 똑같음"처럼 설명을 붙이면
// 한글 설명은 떼고(설명은 판서·말로 한다), 괄호 없는 좌표에는 괄호를 붙인다
export function cleanPointLabel(label: string): string {
  if (!HANGUL_RE.test(label)) return label
  const out = label
    .replace(/\\text\{[^{}]*[\u3131-\uD79D][^{}]*\}/g, '')
    .replace(/[\u3131-\uD79D]+/g, ' ')
    .replace(/\$\s*\$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s:,.·/-]+$/, '')
    .trim()
  if (/^-?[\d.]+\s*,\s*-?[\d.]+$/.test(out)) return `(${out})`
  return out
}
