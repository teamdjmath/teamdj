// 질의응답 답변(마크다운) 수식 설정 — 칠판 해설과 같이, 시그마·극한·적분·곱 기호는 글 속에서도
// 범위(∞, N, n→∞)를 기호 옆이 아니라 위아래에 크게 쓴다(교과서 조판, 선생님 요청).
// 분수도 글 속에서 작게 줄어들지 않게 크게 쓰고, 부호(+, −, ±)는 진하게 칠한다(선생님 요청).
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { unwrapMathInText } from '@/lib/chalk/auto-math'

const BIG_OPERATOR = /\\(?:sum|lim|int|prod|frac)(?![a-zA-Z])/

type HText = { value?: string; children?: HText[] }
type MdNode = { type: string; value?: string; children?: MdNode[]; data?: { hChildren?: HText[] } }

// 지수에 든 분수(2^{\frac{3}{n}})는 KaTeX가 본문의 절반 크기로 그려 숫자·n이 안 보인다(선생님 요청).
// \tfrac로 바꾸면 분자·분모가 보통 지수 숫자 크기로 커지고 줄 높이도 KaTeX가 맞춰 준다.
export function enlargeExponentFractions(tex: string): string {
  // 지수 바로 뒤의 분수(2^\frac{2}{n})
  let out = tex.replace(/\^(\s*)\\[d]?frac(?![a-zA-Z])/g, '^$1\\tfrac')
  // 지수 {…} 안 어디에 있든(a^{k-\frac34}: 42번 글 답변에서 분수가 맨 앞이 아니라 작게 나옴)
  let i = 0
  while ((i = out.indexOf('^', i)) !== -1) {
    let j = i + 1
    while (out[j] === ' ') j++
    if (out[j] !== '{') { i = j; continue }
    let depth = 0, k = j
    for (; k < out.length; k++) {
      if (out[k] === '\\') { k++; continue }
      if (out[k] === '{') depth++
      else if (out[k] === '}' && --depth === 0) break
    }
    const inner = out.slice(j, k + 1).replace(/\\d?frac(?![a-zA-Z])/g, '\\tfrac')
    out = out.slice(0, j) + inner + out.slice(k + 1)
    i = j + 1
  }
  return out
}

export function displayBigOperators(raw: string): string {
  // \text{\sqrt{3}}처럼 글 상자에 든 수식은 껍데기를 벗겨야 KaTeX가 그린다
  const tex = enlargeExponentFractions(unwrapMathInText(raw))
  return BIG_OPERATOR.test(tex) && !/^\s*\\displaystyle/.test(tex) ? `\\displaystyle ${tex}` : tex
}

function remarkBigOperators() {
  const walk = (node: MdNode) => {
    if (node.type === 'math' && typeof node.value === 'string') {
      node.value = enlargeExponentFractions(unwrapMathInText(node.value))
      // 따로 뺀 식($$)은 hChildren이 <code> 요소이고 글자는 그 안에 있다
      const code = node.data?.hChildren?.[0]
      const text = code?.children?.[0] ?? code
      if (text && typeof text.value === 'string') text.value = enlargeExponentFractions(unwrapMathInText(text.value))
    }
    if (node.type === 'inlineMath' && typeof node.value === 'string') {
      node.value = displayBigOperators(node.value)
      // remark-math는 HTML로 바꿀 글자를 data.hChildren에 따로 들고 있다 — 거기도 바꿔야 반영된다
      const text = node.data?.hChildren?.[0]
      if (text && typeof text.value === 'string') text.value = displayBigOperators(text.value)
    }
    node.children?.forEach(walk)
  }
  return (tree: MdNode) => walk(tree)
}

// KaTeX가 그린 부호 글자에 qna-sign 클래스를 붙인다 — CSS(globals.css)에서 획을 굵게 한다
type HNode = { type: string; value?: string; tagName?: string; properties?: { className?: string[] | string }; children?: HNode[] }
const SIGNS = new Set(['+', '−', '-', '±', '∓'])
function rehypeBoldSigns() {
  const walk = (node: HNode) => {
    if (node.type === 'element' && node.children?.length === 1) {
      const only = node.children[0]
      const cls = node.properties?.className
      const list = Array.isArray(cls) ? cls : typeof cls === 'string' ? cls.split(' ') : []
      if (only.type === 'text' && SIGNS.has(only.value ?? '') && (list.includes('mbin') || list.includes('mord'))) {
        node.properties = { ...node.properties, className: [...list, 'qna-sign'] }
      }
    }
    node.children?.forEach(walk)
  }
  return (tree: HNode) => walk(tree)
}

export const qnaMarkdownPlugins = { remark: [remarkMath, remarkBigOperators], rehype: [rehypeKatex, rehypeBoldSigns] }

// 답변 글에서 "$$ … $$"가 문장 사이에 끼면 remark-math는 글 속 수식으로 보고 한 문단에 이어 붙인다
// (식 여러 개가 한 줄로 이어지고 중간에서 끊기던 문제, 선생님 요청). $$ 식은 앞뒤를 빈 줄로 떼어
// 한 줄에 하나씩 놓는다.
export function prepareAnswerMarkdown(md: string): string {
  return md
    .replace(/[ \t]*\$\$([\s\S]+?)\$\$[ \t]*/g, (_m, tex: string) => `\n\n$$\n${tex.trim()}\n$$\n\n`)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
