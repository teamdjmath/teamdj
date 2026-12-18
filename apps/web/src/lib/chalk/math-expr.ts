// 칠판 그래프용 안전한 수식 파서 — Gemini가 대본에 적은 "x^2 - 2*x - 3" 같은 문자열을
// eval 없이 함수로 바꾼다. 지원: 숫자, x, pi, e, + - * / ^, 괄호, 암묵적 곱(2x, 3(x+1), x(x-1)),
// 함수 sin cos tan sqrt abs exp ln log(상용로그) floor.
type Fn = (x: number) => number

const FUNCS: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs,
  exp: Math.exp, ln: Math.log, log: Math.log10, floor: Math.floor,
}

type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string }

function tokenize(src: string): Tok[] {
  const s = src.replace(/\*\*/g, '^').replace(/[−–]/g, '-').replace(/×|·/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi')
  const out: Tok[] = []
  let i = 0
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) { i++; continue }
    if (/[0-9.]/.test(c)) {
      let j = i
      while (j < s.length && /[0-9.]/.test(s[j])) j++
      const v = Number(s.slice(i, j))
      if (!Number.isFinite(v)) throw new Error('bad number')
      out.push({ t: 'num', v }); i = j; continue
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i
      while (j < s.length && /[a-zA-Z]/.test(s[j])) j++
      const word = s.slice(i, j).toLowerCase()
      // "xx", "pix" 같이 붙은 이름은 알려진 이름 단위로 쪼갠다
      let k = 0
      while (k < word.length) {
        const name = ['sqrt', 'floor', 'sin', 'cos', 'tan', 'abs', 'exp', 'log', 'ln', 'pi', 'x', 'e'].find((n) => word.startsWith(n, k))
        if (!name) throw new Error(`unknown name: ${word}`)
        out.push({ t: 'id', v: name }); k += name.length
      }
      i = j; continue
    }
    if ('+-*/^()'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue }
    throw new Error(`bad char: ${c}`)
  }
  return out
}

export function compileExpr(src: string): Fn {
  if (src.length > 200) throw new Error('expression too long')
  const toks = tokenize(src)
  let p = 0
  const peek = () => toks[p]
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v

  // expr := term (('+'|'-') term)*
  function expr(): Fn {
    let left = term()
    while (isOp('+') || isOp('-')) {
      const op = (toks[p++] as { v: string }).v
      const a = left, b = term()
      left = op === '+' ? (x) => a(x) + b(x) : (x) => a(x) - b(x)
    }
    return left
  }
  // term := unary (('*'|'/'| implicit) unary)*
  function term(): Fn {
    let left = unary()
    for (;;) {
      if (isOp('*') || isOp('/')) {
        const op = (toks[p++] as { v: string }).v
        const a = left, b = unary()
        left = op === '*' ? (x) => a(x) * b(x) : (x) => a(x) / b(x)
      } else if (peek() && (peek()!.t !== 'op' || isOp('('))) {
        const a = left, b = power()
        left = (x) => a(x) * b(x)
      } else break
    }
    return left
  }
  function unary(): Fn {
    if (isOp('-')) { p++; const a = unary(); return (x) => -a(x) }
    if (isOp('+')) { p++; return unary() }
    return power()
  }
  // power := atom ('^' unary)?  (오른쪽 결합)
  function power(): Fn {
    const base = atom()
    if (isOp('^')) { p++; const ex = unary(); return (x) => Math.pow(base(x), ex(x)) }
    return base
  }
  function atom(): Fn {
    const tok = toks[p++]
    if (!tok) throw new Error('unexpected end')
    if (tok.t === 'num') { const v = tok.v; return () => v }
    if (tok.t === 'op' && tok.v === '(') {
      const inner = expr()
      if (!isOp(')')) throw new Error('missing )')
      p++
      return inner
    }
    if (tok.t === 'id') {
      if (tok.v === 'x') return (x) => x
      if (tok.v === 'pi') return () => Math.PI
      if (tok.v === 'e') return () => Math.E
      const f = FUNCS[tok.v]
      const arg = isOp('(') ? atom() : power()
      return (x) => f(arg(x))
    }
    throw new Error(`unexpected ${tok.v}`)
  }

  const fn = expr()
  if (p !== toks.length) throw new Error('trailing input')
  return fn
}
