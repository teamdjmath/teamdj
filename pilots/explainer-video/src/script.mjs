// 문제 → 해설 대본(장면 목록) 생성.
// GEMINI_API_KEY가 있으면 Gemini로 생성하고, 없으면 문제 JSON에 연결된 샘플 대본을 쓴다.
import fs from 'node:fs/promises'
import path from 'node:path'

const SCRIPT_MODEL = process.env.SCRIPT_MODEL || 'gemini-3.1-pro-preview'

const PROMPT = (p) => `당신은 한국 고등학교 수학 강사입니다. 아래 문제의 풀이 해설 영상 대본을 만드세요.

규칙:
- 장면 4~8개. 각 장면은 칠판에 한 줄씩 추가되는 풀이 한 단계입니다.
- board: 칠판에 쓸 한 줄. 수식은 $...$ 안에 KaTeX LaTeX로 씁니다. 짧게.
- narration: 그 단계에서 강사가 말할 한국어 문장 1~3개. 수식은 소리 내어 읽는 말로 풀어 씁니다(예: "x 제곱", "알파 더하기 베타").
- 첫 장면은 문제 소개, 마지막 장면은 "답: ..." 이고 "final": true.
- 계산은 반드시 검산하세요.${p.answer ? ` 정답은 ${p.answer} 입니다.` : ''}

문제 (${p.grade ?? ''} ${p.unit ?? ''}):
${p.problem}

JSON만 출력: {"title": string, "scenes": [{"board": string, "narration": string, "final"?: boolean}]}`

// 선생님 말투 학습 자료: style/profile.md (말투 요약) + style/transcripts/*.txt (실제 강의 자막)
async function loadStyle() {
  const dir = new URL('../style/', import.meta.url)
  const read = (f) => fs.readFile(new URL(f, dir), 'utf8').catch(() => '')
  const profile = (await read('profile.md')).trim()
  const files = (await fs.readdir(new URL('transcripts/', dir)).catch(() => [])).filter((f) => f.endsWith('.txt'))
  let examples = ''
  for (const f of files.sort()) {
    const t = (await read(`transcripts/${f}`)).trim()
    if (examples.length + t.length > 24000) break // 프롬프트 길이 제한
    examples += `\n--- ${f} ---\n${t}\n`
  }
  if (!profile && !examples) return ''
  return `\n\n이 선생님의 말투와 풀이 습관을 그대로 따라 하세요. narration은 이 선생님이 실제로 말하는 것처럼 쓰세요.
${profile ? `\n[말투 요약]\n${profile}\n` : ''}${examples ? `\n[실제 강의 자막 예시]${examples}` : ''}`
}

export async function makeScript(problem, problemPath) {
  if (process.env.GEMINI_API_KEY && !process.env.USE_SAMPLE_SCRIPT) {
    const { GoogleGenAI } = await import('@google/genai')
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    const res = await ai.models.generateContent({
      model: SCRIPT_MODEL,
      contents: PROMPT(problem) + (await loadStyle()),
      config: { responseMimeType: 'application/json' },
    })
    const script = JSON.parse(res.text)
    validate(script)
    return { script, source: `gemini:${SCRIPT_MODEL}` }
  }
  if (!problem.script) {
    throw new Error('GEMINI_API_KEY가 없고 문제에 샘플 대본(script)도 없습니다.')
  }
  const scriptPath = path.resolve(path.dirname(problemPath), '..', problem.script)
  const script = JSON.parse(await fs.readFile(scriptPath, 'utf8'))
  validate(script)
  return { script, source: `sample:${problem.script}` }
}

function validate(s) {
  if (!s || !Array.isArray(s.scenes) || s.scenes.length === 0) throw new Error('대본에 scenes가 없습니다.')
  for (const [i, sc] of s.scenes.entries()) {
    if (typeof sc.board !== 'string' || typeof sc.narration !== 'string') {
      throw new Error(`장면 ${i + 1}에 board/narration이 없습니다.`)
    }
  }
}
