// 고등학교 교육과정 밖 표현 막기 — 텍스트 답변과 칠판 대본이 같은 규칙을 쓴다.
// 1) 프롬프트에 CURRICULUM_NOTATION_RULES를 넣고, 2) 결과에 남아 있으면 한 번 다시 만들게 하고,
// 3) 그래도 남은 gcd/lcm 기호는 우리말로 바꿔 보여 준다.

export const CURRICULUM_NOTATION_RULES = `교육과정 밖 표현 금지 (선생님 지시, 반드시 지킬 것):
- 학생이 학교에서 배우지 않은 기호·용어는 식에도 말에도 쓰지 말 것: gcd, lcm, mod, 합동식(≡), 나누어떨어짐 기호(a|b), ∀, ∃, 로피탈의 정리, 테일러 전개, 외적, 크래머 공식 등.
- 약수·배수는 말로 풀어 쓸 것. 예: "n은 12/gcd(a,12)의 배수"(금지) → "$\\frac{13an}{12}$이 자연수이려면 $an$이 12의 배수여야 한다"처럼 쓰고, 필요하면 a에 값을 하나씩 넣어 경우를 나눌 것.
- 참고 풀이나 사진 속 풀이에 이런 표현이 있어도 그대로 옮기지 말고 교과서 표현으로 바꿀 것.`

const OFF_CURRICULUM: Array<[string, RegExp]> = [
  ['gcd', /(?<![a-z])gcd(?![a-z])|지씨디/i],
  ['lcm', /(?<![a-z])lcm(?![a-z])|엘씨엠/i],
  ['mod', /(?<![a-z])[pb]?mod(?![a-z])/i],
  ['합동식', /\\equiv(?![a-zA-Z])|≡|합동식/],
  ['∀, ∃', /\\(?:forall|exists)(?![a-zA-Z])|[∀∃]/],
  ['로피탈의 정리', /로피탈/],
  ['테일러 전개', /테일러/],
  ['크래머 공식', /크래머|크라메르/],
]

export function findOffCurriculum(text: string): string[] {
  return OFF_CURRICULUM.filter(([, re]) => re.test(text)).map(([name]) => name)
}

// "\gcd(a,12)" → "(a, 12의 최대공약수)". inMath면 한글을 \text{}로 감싼다. 괄호가 겹친 복잡한 식은 건드리지 않는다.
function replaceIn(s: string, inMath: boolean): string {
  return s.replace(
    /\\?(?:(?:operatorname|mathrm|text)\{\s*(gcd|lcm)\s*\}|(?<![a-zA-Z])(gcd|lcm))\s*(?:\\left)?\(([^()]*?)(?:\\right)?\)/gi,
    (_, a: string | undefined, b: string | undefined, args: string) => {
      const word = (a ?? b)!.toLowerCase() === 'gcd' ? '의 최대공약수' : '의 최소공배수'
      const list = args.split(',').map((v) => v.trim()).join(', ')
      return `(${list}${inMath ? `\\text{${word}}` : word})`
    },
  )
}

export function replaceOffCurriculum(text: string): string {
  if (!/gcd|lcm/i.test(text)) return text
  return text
    .split(/(\$\$[\s\S]+?\$\$|\$[^$]+\$)/g)
    .map((part) => replaceIn(part, part.startsWith('$') && part.endsWith('$') && part.length > 2))
    .join('')
}
