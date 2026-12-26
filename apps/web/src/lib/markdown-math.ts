// 질의응답 답변(마크다운) 수식 설정 — 칠판 해설과 같이, 시그마·극한·적분·곱 기호는 글 속에서도
// 범위(∞, N, n→∞)를 기호 옆이 아니라 위아래에 크게 쓴다(교과서 조판, 선생님 요청).
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'

const BIG_OPERATOR = /\\(?:sum|lim|int|prod)(?![a-zA-Z])/

type MdNode = { type: string; value?: string; children?: MdNode[]; data?: { hChildren?: Array<{ value?: string }> } }

export function displayBigOperators(tex: string): string {
  return BIG_OPERATOR.test(tex) && !/^\s*\\displaystyle/.test(tex) ? `\\displaystyle ${tex}` : tex
}

function remarkBigOperators() {
  const walk = (node: MdNode) => {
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

export const qnaMarkdownPlugins = { remark: [remarkMath, remarkBigOperators], rehype: [rehypeKatex] }
