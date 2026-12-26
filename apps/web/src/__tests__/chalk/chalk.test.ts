import { describe, it, expect } from 'vitest'
import { prepareAnswerMarkdown } from '@/lib/markdown-math'
import { displayBigOperators } from '@/lib/markdown-math'
import { compileExpr } from '@/lib/chalk/math-expr'
import { sanitizeChalkScript } from '@/lib/chalk/script'
import { subjectLabelsFromText } from '@/lib/qna-class-subjects'
import { offSubjectLabel } from '@/lib/qna-off-subject'
import { autoMath, continuesPrevious, isHeadingLine, koreanizeLabel, restoreTexEscapes, texToPlain, unwrapMathInText } from '@/lib/chalk/auto-math'

describe('compileExpr', () => {
  it('evaluates polynomials with ^ and implicit multiplication', () => {
    expect(compileExpr('x^2 - 2*x - 3')(1)).toBe(-4)
    expect(compileExpr('2x(x-1)')(3)).toBe(12)
    expect(compileExpr('-x^2')(2)).toBe(-4)
    expect(compileExpr('x ** 3')(2)).toBe(8)
  })
  it('supports functions and constants', () => {
    expect(compileExpr('sqrt(x)')(9)).toBe(3)
    expect(compileExpr('abs(x - 2)')(0)).toBe(2)
    expect(compileExpr('sin(pi/2)')(0)).toBeCloseTo(1)
    expect(compileExpr('ln(e)')(0)).toBeCloseTo(1)
    expect(compileExpr('3 − x')(1)).toBe(2)
  })
  it('rejects unknown names and code', () => {
    expect(() => compileExpr('alert(1)')).toThrow()
    expect(() => compileExpr('x; 1')).toThrow()
    expect(() => compileExpr('(x+1')).toThrow()
  })
})

describe('sanitizeChalkScript', () => {
  it('keeps valid items and drops broken ones', () => {
    const s = sanitizeChalkScript({
      problem: ['문제', 5],
      graph: { xMin: -3, xMax: 5, yMin: -7, yMax: 5 },
      steps: [
        { narration: '자, 같이 볼게요.', board: [{ kind: 'text', text: '$x^2$', color: 'yellow' }, { kind: 'axes' }, { kind: 'curve', expr: 'bad$' }, { kind: 'point', x: 1 }, { kind: 'slider', y: 2 }] },
        { narration: '', board: [] },
      ],
    })
    expect(s?.problem).toEqual(['문제'])
    expect(s?.steps).toHaveLength(1)
    expect(s?.steps[0].board.map((b) => b.kind)).toEqual(['text', 'axes', 'slider'])
  })
  it('drops graph items when graph range is missing', () => {
    const s = sanitizeChalkScript({ problem: [], graph: null, steps: [{ narration: 'a', board: [{ kind: 'axes' }, { kind: 'answer', text: '답' }] }] })
    expect(s?.graph).toBeNull()
    expect(s?.steps[0].board).toEqual([{ kind: 'answer', text: '답' }])
  })
  it('returns null without steps', () => {
    expect(sanitizeChalkScript({ problem: [], graph: null, steps: [] })).toBeNull()
  })
})


describe('subjectLabelsFromText', () => {
  it('반 이름에서 과목을 찾는다', () => {
    expect(subjectLabelsFromText('2027 겨울방학 기하 특강')).toEqual(['기하'])
    expect(subjectLabelsFromText('예비고2 대수 브릿지A 대수')).toEqual(['대수'])
    expect(subjectLabelsFromText('26 예비고1 공통수학 월목')).toEqual(['공통수학1', '공통수학2'])
    expect(subjectLabelsFromText('고1 공통수학2 정규')).toEqual(['공통수학2'])
    expect(subjectLabelsFromText('고3 확률과 통계')).toEqual(['확통'])
    expect(subjectLabelsFromText('미적분2 심화')).toEqual(['미적분2'])
    expect(subjectLabelsFromText('테스트반')).toEqual([])
  })
  it('과목 막힘 표시를 읽는다', () => {
    expect(offSubjectLabel('OFF_SUBJECT:확률과 통계')).toBe('확률과 통계')
    expect(offSubjectLabel('저장 실패')).toBeNull()
  })
})

describe('autoMath', () => {
  it('$ 없이 쓴 수식 덩어리만 감싼다', () => {
    expect(autoMath('f(n): n^2+1의 n제곱근 중 실수 개수')).toBe('$f(n): n^2+1$의 n제곱근 중 실수 개수')
    expect(autoMath('이미 $x^2$ 있음')).toBe('이미 $x^2$ 있음')
    expect(autoMath('그냥 글')).toBe('그냥 글')
  })
})

describe('koreanizeLabel', () => {
  it('odd/even을 n과 한국어 설명으로 바꾼다', () => {
    expect(koreanizeLabel('y = x^{odd}')).toBe('$y = x^{n}$ (n은 홀수)')
    expect(koreanizeLabel('y=x^{\\text{even}}')).toBe('$y=x^{n}$ (n은 짝수)')
    expect(koreanizeLabel('y=x^2')).toBe('y=x^2')
  })
})

describe('sanitizeChalkScript table', () => {
  const wrap = (item: unknown) => sanitizeChalkScript({ problem: ['p'], graph: null, steps: [{ narration: '설명', board: [item] }] })
  it('표를 칸 수에 맞춰 정리한다', () => {
    const s = wrap({ kind: 'table', header: ['$k$', '가능?'], rows: [['$4$', 'O'], ['$16$'], [], [64, 'X', '추가']] })
    expect(s?.steps[0].board[0]).toEqual({ kind: 'table', header: ['$k$', '가능?', ''], rows: [['$4$', 'O', ''], ['$16$', '', ''], ['64', 'X', '추가']], color: undefined })
  })
  it('행이 없으면 버린다', () => {
    expect(wrap({ kind: 'table', header: ['a'], rows: [] })?.steps[0].board).toEqual([])
  })
})

describe('continuesPrevious / isHeadingLine', () => {
  it('앞 식에 이어지는 줄을 알아본다', () => {
    expect(continuesPrevious('$= a_1 - a_{N+1}$')).toBe(true)
    expect(continuesPrevious('$\\Rightarrow k>3$')).toBe(true)
    expect(continuesPrevious('$\\le 5$')).toBe(true)
    expect(continuesPrevious('$(a_1-a_2)+(a_2-a_3)$')).toBe(false)
    expect(continuesPrevious('$\\left(x\\right)$')).toBe(false)
    expect(continuesPrevious('부분합 전개')).toBe(false)
  })
  it('짧은 제목 줄', () => {
    expect(isHeadingLine('부분합 전개')).toBe(true)
    expect(isHeadingLine('구하는 값: $S_n$')).toBe(false)
  })
})

describe('displayBigOperators', () => {
  it('시그마·극한은 범위를 위아래로', () => {
    expect(displayBigOperators('\\sum_{n=1}^{\\infty} a_n')).toBe('\\displaystyle \\sum_{n=1}^{\\infty} a_n')
    expect(displayBigOperators('\\lim_{n\\to\\infty} S_n')).toBe('\\displaystyle \\lim_{n\\to\\infty} S_n')
    expect(displayBigOperators('a_1=\\frac12')).toBe('\\displaystyle a_1=\\frac12')
    expect(displayBigOperators('\\displaystyle \\sum a')).toBe('\\displaystyle \\sum a')
    expect(displayBigOperators('\\limsup')).toBe('\\limsup')
  })
})

describe('restoreTexEscapes', () => {
  it('JSON에서 깨진 \\t·\\f·\\b·\\r·\\n 명령을 되돌린다', () => {
    expect(restoreTexEscapes('$\triangle ABC$의 무게중심')).toBe('$\\triangle ABC$의 무게중심')
    expect(restoreTexEscapes('$\frac{1}{2}$')).toBe('$\\frac{1}{2}$')
    expect(restoreTexEscapes('$\beta+\theta$')).toBe('$\\beta+\\theta$')
    expect(restoreTexEscapes('$\right)$')).toBe('$\\right)$')
    expect(restoreTexEscapes('$a\neq b$')).toBe('$a\\neq b$')
    expect(restoreTexEscapes('$\\times 2$')).toBe('$\\times 2$')
    expect(restoreTexEscapes('첫 줄\n둘째 줄')).toBe('첫 줄\n둘째 줄')
  })
  it('대본 정리에서도 되돌린다', () => {
    const s = sanitizeChalkScript({ problem: ['\triangle ABC'], graph: null, steps: [{ narration: '설명', board: [] }] })
    expect(s?.problem[0]).toBe('\\triangle ABC')
  })
})

describe('unwrapMathInText / texToPlain', () => {
  it('글 상자 속 수식은 껍데기를 벗긴다', () => {
    expect(unwrapMathInText('2\\text{\\sqrt{3}}')).toBe('2\\sqrt{3}')
    expect(unwrapMathInText('\\text{\\frac{1}{2}}+1')).toBe('\\frac{1}{2}+1')
    expect(unwrapMathInText('x\\text{ (단, } x>0)')).toBe('x\\text{ (단, } x>0)')
    expect(unwrapMathInText('\\text{(16개) \\times}')).toBe('\\text{(16개) \\times}')
    expect(unwrapMathInText('\\text{cm}')).toBe('\\text{cm}')
  })
  it('못 그리는 식은 읽을 수 있는 글자로', () => {
    expect(texToPlain('2\\sqrt{3}+\\frac{1}{2}')).toBe('2√(3)+(1)/(2)')
    expect(texToPlain('a \\le b')).toBe('a ≤ b')
  })
})

describe('prepareAnswerMarkdown', () => {
  it('문장 사이 $$ 식을 한 줄에 하나씩 뗀다', () => {
    expect(prepareAnswerMarkdown('구합니다. $$a=1$$ $$b=2$$ 따라서')).toBe('구합니다.\n\n$$\na=1\n$$\n\n$$\nb=2\n$$\n\n따라서')
    expect(prepareAnswerMarkdown('글 $x$ 그대로')).toBe('글 $x$ 그대로')
  })
})
