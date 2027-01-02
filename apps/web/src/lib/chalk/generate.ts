// 칠판 해설 영상 생성 — 1) Gemini가 판서 대본(JSON)을 만들고 2) 단계별 내레이션을
// ElevenLabs(선생님 복제 목소리)로 mp3로 만들어 저장한다. 텍스트 1차 답변과 따로 돈다:
// 질문 등록 직후 after()에서 텍스트 답변 다음에 이어서 실행되고, 실패하면 재시도 cron이 다시 한다.
// 'use server'가 아닌 일반 서버 모듈이다(내보낸 함수가 클라이언트에서 호출되면 안 됨).
import { problemHint } from '@/lib/qna-problem-hint'
import { createNotification } from '@/lib/actions/notifications'
import { GoogleGenAI } from '@google/genai'
import { createAdminClient } from '@/lib/supabase/admin'
import { logger } from '@/lib/logger'
import { reportError } from '@/lib/error-report'
import { revalidatePath } from 'next/cache'
import { sanitizeChalkScript, CHALK_SCRIPT_JSON_SCHEMA, type ChalkScript } from './script'
import { buildChalkSystemInstruction } from './prompt'
import { findOffCurriculum } from './curriculum'
import { findAsymptoteHugging, findCutCurves, findMissingProblemCurves, findSideCutPolynomials, findFunctionMismatch, findPointProblems } from './graph-check'
import { findMissingPoints } from './named-points'

const SCRIPT_MODEL = 'gemini-3.1-pro-preview'
const TTS_MODEL = process.env.ELEVENLABS_MODEL_ID || 'eleven_v4'
const AUDIO_BUCKET = 'qna-images'
export const CHALK_MAX_ATTEMPTS = 3
// generating 상태로 이보다 오래 멈춰 있으면(함수 타임아웃 등) 죽은 작업으로 보고 다시 시도한다
const STALE_GENERATING_MS = 8 * 60 * 1000
// 대본을 한 번 더 써도 음성까지 300초 안에 끝낼 수 있는 첫 대본 소요 시간 상한
const RETRY_BUDGET_MS = 110 * 1000

type Admin = ReturnType<typeof createAdminClient>
// qna_chalk_videos는 생성 타입에 아직 없는 테이블(100 마이그레이션)이라 any로 접근
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const videos = (admin: Admin) => (admin as any).from('qna_chalk_videos')

function revalidateQuestion(questionId: string) {
  try {
    revalidatePath(`/dashboard/qna/${questionId}`)
    revalidatePath(`/admin/qna/${questionId}`)
  } catch {
    // cron 등 렌더 컨텍스트 밖에서는 무시
  }
}

export async function generateChalkVideoForQuestion(questionId: string): Promise<{ attempted: boolean }> {
  const startedAt = Date.now()
  const admin = createAdminClient()

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: question } = await (admin as any)
    .from('qna_questions')
    .select('id, content, image_urls, subject_id, student_id, textbook_id, problem_number, unit_type, unit_number')
    .eq('id', questionId)
    .maybeSingle()
  if (!question) return { attempted: false }
  const studentId = question.student_id as string

  // 이미 끝났거나, 다른 실행이 진행 중이거나, 재시도 한도를 넘었으면 건너뛴다
  const { data: existing, error: readError } = await videos(admin).select('status, attempts, updated_at').eq('question_id', questionId).maybeSingle()
  if (readError) {
    // 테이블이 아직 없을 때(마이그레이션 전) 등 — 텍스트 답변에는 영향 없이 조용히 끝낸다
    logger.warn('chalk:read-failed', { action: 'generateChalkVideo', userId: studentId, error: readError })
    return { attempted: false }
  }
  if (existing) {
    if (existing.status === 'ready') return { attempted: false }
    if ((existing.attempts ?? 0) >= CHALK_MAX_ATTEMPTS) return { attempted: false }
    if (existing.status === 'generating' && Date.now() - new Date(existing.updated_at).getTime() < STALE_GENERATING_MS) {
      return { attempted: false }
    }
  }
  const attempts = (existing?.attempts ?? 0) + 1
  await videos(admin).upsert(
    { question_id: questionId, status: 'generating', attempts, error: null, updated_at: new Date().toISOString() },
    { onConflict: 'question_id' },
  )
  revalidateQuestion(questionId)

  const fail = async (message: string) => {
    await videos(admin).update({ status: 'failed', error: message.slice(0, 500), updated_at: new Date().toISOString() }).eq('question_id', questionId)
    await reportError({
      source: 'server', severity: attempts >= CHALK_MAX_ATTEMPTS ? 'error' : 'warn',
      message: `QnA 칠판 해설 영상 생성 실패(${attempts}회차): ${message}`,
      userId: studentId, context: { questionId, step: 'chalk-video' },
    })
    revalidateQuestion(questionId)
    return { attempted: true }
  }

  try {
    let subjectName: string | null = null
    if (question.subject_id) {
      const { data: subjectRow } = await admin.from('subjects').select('name').eq('id', question.subject_id).maybeSingle()
      subjectName = (subjectRow?.name as string | undefined) ?? null
    }

    // 이미 달린 답변(AI 초안이든 조교 답변이든)을 참고 풀이로 넘긴다 — 답을 일치시키고 추론 비용을 줄인다.
    // 다른 질문에서 가져온(자동 연결·채택) 답변은 다른 문제일 수 있어 넘기지 않는다 (기하 ALPHA 2강 50번)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: answerRows } = await (admin as any)
      .from('qna_answers')
      .select('content, ta_id, answered_at')
      .eq('question_id', questionId)
      .is('adopted_from_question_id', null)
      .order('answered_at', { ascending: false })
      .limit(3)
    const allRows = (answerRows ?? []) as { content: string; ta_id: string | null; answered_at: string | null }[]
    // 학생이 AI 답변에 이의를 남겼으면(추가 요청 사유) 그 AI 답변은 참고 풀이로 넘기지 않고, 사유를 함께 준다.
    // 틀린 답을 참고로 주면 다시 만들어도 같은 실수를 되풀이한다 (OMEGA 대수 2강 17번: 넓이 15/4 → 13/4)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: feedbackRow } = await (admin as any)
      .from('qna_ai_feedback')
      .select('category, detail, created_at')
      .eq('question_id', questionId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    // 설명이 부족하다는 의견(unclear_explanation)은 답이 틀렸다는 뜻이 아니라 참고 풀이를 그대로 쓴다
    const disputed = !!feedbackRow && feedbackRow.category !== 'unclear_explanation'
    const feedbackDetail = ((feedbackRow?.detail as string | null) ?? '').trim()
    // 이의가 나오기 전에 달린 답변은 조교가 올린 것이라도 넘기지 않는다(17번: 틀린 AI 초안을 조교가 그대로 올림).
    // 이의 뒤에 조교가 새로 쓴 답변만 참고로 쓴다
    const disputedAt = disputed ? Date.parse(feedbackRow.created_at as string) : NaN
    const rows = disputed ? allRows.filter((r) => r.ta_id && r.answered_at && Date.parse(r.answered_at) > disputedAt) : allRows
    const reference = (rows.find((r) => r.ta_id) ?? rows[0])?.content ?? null

    let textbookName: string | null = null
    if (question.textbook_id) {
      const { data: tbRow } = await admin.from('textbooks').select('name').eq('id', question.textbook_id).maybeSingle()
      textbookName = (tbRow?.name as string | undefined) ?? null
    }
    const hint = problemHint({
      textbookName,
      unitType: (question.unit_type ?? null) as string | null,
      unitNumber: (question.unit_number ?? null) as number | null,
      problemNumber: (question.problem_number ?? null) as string | null,
    })
    const disputeNote = disputed
      ? `\n\n[학생이 이전 AI 풀이에 이의를 남김${feedbackDetail ? `: ${feedbackDetail.slice(0, 500)}` : ''}] 이전 풀이를 믿지 말고 처음부터 다시 풀어 검산할 것.`
      : ''
    const makeScript = (previousComplaints?: string[]) =>
      generateScript(hint + (question.content as string) + disputeNote, (question.image_urls as string[]) ?? [], subjectName, reference, studentId, previousComplaints)
    const { script: first, complaints } = await makeScript()
    let script = first
    // 교육과정 밖 표현(gcd 등)이 섞였거나 그래프가 비었으면 음성을 만들기 전에 한 번만 다시 쓰게 한다. 다시 써도 남으면 그대로 진행한다
    // (gcd·lcm 기호는 sanitizeChalkScript가 이미 우리말로 바꿔 두었다)
    // 다시 쓰면 대본 생성 시간이 두 배가 된다. 이미 오래 걸렸으면 다시 쓰지 않고 진행한다 —
    // 함수 시간 제한(300초)에 걸리면 'generating'에서 멈춰 영상이 영영 달리지 않는다(기하 1강 96번)
    const elapsed = Date.now() - startedAt
    if (script && complaints.length > 0 && elapsed > RETRY_BUDGET_MS) {
      logger.warn('chalk:script-retry-skipped', { action: 'generateChalkVideo', userId: studentId, input: { questionId, complaints, elapsed } })
    }
    if (script && complaints.length > 0 && elapsed <= RETRY_BUDGET_MS) {
      logger.warn('chalk:script-retry', { action: 'generateChalkVideo', userId: studentId, input: { questionId, complaints } })
      const retry = await makeScript(complaints).catch(() => null)
      script = retry?.script ?? script
    }
    if (!script) return fail('대본 생성 결과를 해석하지 못했습니다')

    const audioUrls = await synthesizeNarration(script, questionId, studentId)

    const { error: saveError } = await videos(admin)
      .update({ status: 'ready', script, audio_urls: audioUrls, error: null, updated_at: new Date().toISOString() })
      .eq('question_id', questionId)
    if (saveError) return fail(`저장 실패: ${saveError.message ?? ''}`)

    revalidateQuestion(questionId)
    try {
      await createNotification(
        studentId,
        'qna_answered',
        '칠판 해설 영상이 준비됐어요',
        '선생님 목소리로 풀이를 처음부터 차근차근 들어 보세요',
        `/dashboard/qna/${questionId}`,
      )
    } catch (err) {
      logger.warn('chalk:notify-failed', { action: 'generateChalkVideo', userId: studentId, error: err })
    }
    return { attempted: true }
  } catch (err) {
    logger.error('chalk:error', { action: 'generateChalkVideo', userId: studentId, error: err })
    return fail(err instanceof Error ? err.message : String(err))
  }
}

async function generateScript(
  content: string,
  imageUrls: string[],
  subjectName: string | null,
  reference: string | null,
  userId: string,
  previousComplaints: string[] = [],
): Promise<{ script: ChalkScript | null; complaints: string[] }> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('Gemini API 키가 설정되지 않았습니다')
  const ai = new GoogleGenAI({ apiKey })

  const parts: Array<string | { inlineData: { data: string; mimeType: string } }> = []
  for (const url of imageUrls) {
    try {
      const res = await fetch(url)
      if (res.ok) {
        parts.push({ inlineData: { data: Buffer.from(await res.arrayBuffer()).toString('base64'), mimeType: res.headers.get('content-type') || 'image/png' } })
      }
    } catch (e) {
      logger.warn('chalk:image-fetch-failed', { action: 'generateChalkVideo', userId, error: e })
    }
  }
  parts.push(
    `${imageUrls.length > 0 ? '위 이미지가 학생이 첨부한 문제/풀이 사진이다.\n\n' : ''}<학생_제출>\n${content}\n</학생_제출>` +
      (reference ? `\n\n<참고_풀이>\n${reference}\n</참고_풀이>\n참고 풀이는 먼저 사진 속 문제와 같은 문제인지 조건·수치를 대조할 것. 다르면 참고 풀이는 버리고 사진 속 문제를 처음부터 풀 것.` : '') +
      (previousComplaints.length > 0 ? `\n\n직전 대본은 아래 문제로 쓸 수 없었다. 고쳐서 처음부터 다시 쓸 것.\n- ${previousComplaints.join('\n- ')}` : ''),
  )

  const response = await ai.models.generateContent({
    model: SCRIPT_MODEL,
    contents: parts,
    config: {
      systemInstruction: buildChalkSystemInstruction(subjectName),
      temperature: 0.4,
      maxOutputTokens: 65536,
      thinkingConfig: { thinkingBudget: -1 },
      responseMimeType: 'application/json',
      responseJsonSchema: CHALK_SCRIPT_JSON_SCHEMA,
    },
  })

  try {
    const usage = response.usageMetadata
    await createAdminClient().from('ai_usage_logs').insert({
      user_id: userId,
      feature: 'qna_chalk_script',
      mode: 'full',
      model: SCRIPT_MODEL,
      prompt_tokens: usage?.promptTokenCount ?? 0,
      thoughts_tokens: usage?.thoughtsTokenCount ?? 0,
      output_tokens: usage?.candidatesTokenCount ?? 0,
    })
  } catch (e) {
    logger.warn('chalk:usage-log-failed', { action: 'generateChalkVideo', userId, error: e })
  }

  const text = response.text ?? ''
  try {
    // 정리 단계에서 gcd 기호가 우리말로 바뀌므로, 검사는 모델이 쓴 원문으로 한다
    const raw = JSON.parse(text)
    const script = sanitizeChalkScript(raw)
    const complaints: string[] = []
    const off = findOffCurriculum(text)
    if (off.length > 0) complaints.push(`교육과정 밖 표현(${off.join(', ')})이 있다. 이 표현과 그 개념 없이 교과서 방식으로 쓸 것.`)
    if (script?.graph && !script.steps.some((s) => s.board.some((b) => b.kind === 'curve' || b.kind === 'segment' || b.kind === 'point'))) {
      complaints.push('graph 범위만 정하고 axes·curve 등 그래프 항목을 board에 하나도 넣지 않았다. 그래프를 실제로 그릴 것.')
    }
    const missing = script?.graph ? findMissingPoints(script.problem, script.steps) : []
    if (missing.length > 0) complaints.push(`문제에 이름이 나온 점 ${missing.join(', ')}이(가) 그래프에 없다. point로 찍고 이름을 label로 달 것.`)
    const cut = script ? findCutCurves(script) : []
    if (cut.length > 0) {
      complaints.push(`곡선이 가로선 ${cut.join(', ')}과 만나기 전에 끊겨 교점이 그림에 다 보이지 않는다. 정의역이 제한된 함수가 아니라면 graph 범위와 curve의 from/to를 넓힐 것.`)
    }
    if (script && script.steps.length > 1 && !script.steps.some((st) => st.board.some((b) => b.kind === 'answer'))) {
      complaints.push('최종 답을 칠판에 쓰지 않았다. 답이 나오는 단계 board에 {kind:"answer", text:"답: …"}을 반드시 넣을 것.')
    }
    const sideCut = script ? findSideCutPolynomials(script) : []
    if (sideCut.length > 0) {
      complaints.push(`곡선 ${sideCut.join(', ')}이(가) 좌표평면 옆 끝에서 잘려 한쪽이 보이지 않는다. 꼭짓점 양쪽이 모두 위(아래)로 빠져나가도록 graph의 xMin·xMax를 넓힐 것.`)
    }
    const missingCurves = script ? findMissingProblemCurves(script) : []
    if (missingCurves.length > 0) {
      complaints.push(`문제에 나온 곡선(${missingCurves.join(', ')}) 중 그래프에 빠진 것이 있다. 문제에 나온 곡선은 모두 curve로 그릴 것. 밑·계수가 문자(a 등)면 풀이로 구한 값을 넣어 그리고(예: a=1.72면 "1.72^x", 로그는 "ln(x-0.25)/ln(1.72)-0.25"), 값을 모르면 조건에 맞는 그림용 값으로 그린 뒤 판서에 "그림은 개형"이라고 밝힐 것. 곡선마다 다른 color와 label을 달 것.`)
    }
    const hugging = script ? findAsymptoteHugging(script) : []
    if (hugging.length > 0) {
      complaints.push(`${hugging.join('; ')}. 그래프는 개형을 보여 주는 그림이니 점근선과의 간격이 눈에 보이게 그릴 것: 곡선 from/to를 붙기 전까지로 줄이거나 graph 세로 범위를 줄이고, 그래도 붙으면 문제의 위치 관계(대소, 순서)를 유지하는 그림용 값으로 곡선과 그 위의 점·직선을 서로 맞게 함께 바꿔 그리고, 판서에 "그림은 개형"이라고 밝힐 것.`)
    }
    const badPoints = script ? findPointProblems(raw, script) : []
    const mismatch = script ? findFunctionMismatch(script) : []
    if (mismatch.length > 0) complaints.push(`${mismatch.join('; ')}. 풀이에서 다루는 함수를 그대로 그래프에 그릴 것.`)
    if (badPoints.length > 0) {
      complaints.push(`${badPoints.join('; ')}. 풀이에서 비교하는 함수와 그래프에 그린 함수가 같은지 확인하고, 점은 실제로 그린 곡선 위에 정확한 좌표로 찍을 것. 교점이면 그 점을 지나는 직선(y=b 등)도 slider나 segment로 함께 그리고, 왜 그 그래프를 쓰는지 판서로 먼저 밝힐 것. 점 이름표에는 설명 문구를 넣지 말 것.`)
    }
    return { script, complaints }
  } catch {
    logger.warn('chalk:json-parse-failed', { action: 'generateChalkVideo', userId, input: text.slice(0, 300) })
    return { script: null, complaints: [] }
  }
}

// 단계별 mp3. 키가 없거나 한 단계가 실패해도 영상은 자막만으로 재생되므로 빈 문자열로 둔다.
async function synthesizeNarration(script: ChalkScript, questionId: string, userId: string): Promise<string[]> {
  const apiKey = process.env.ELEVENLABS_API_KEY
  const voiceId = process.env.ELEVENLABS_VOICE_ID
  if (!apiKey || !voiceId) {
    logger.warn('chalk:tts-not-configured', { action: 'generateChalkVideo', userId })
    return script.steps.map(() => '')
  }
  const admin = createAdminClient()
  const stamp = Date.now()
  const urls: string[] = new Array(script.steps.length).fill('')
  let chars = 0

  // ElevenLabs 동시 요청 한도를 넘지 않게 3개씩
  const CONCURRENCY = 3
  let next = 0
  const worker = async () => {
    while (next < script.steps.length) {
      const i = next++
      const text = script.steps[i].narration
      try {
        const request = () => fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
          {
            method: 'POST',
            headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
            body: JSON.stringify({
              text,
              model_id: TTS_MODEL,
              language_code: 'ko',
              voice_settings: { stability: 0.5, similarity_boost: 0.75 },
            }),
          },
        )
        // 동시 요청 한도(429)나 일시 장애로 몇 단계만 소리가 빠지는 일이 있어 간격을 두고 두 번 더 시도한다
        let res = await request()
        for (let wait = 2000; !res.ok && (res.status === 429 || res.status >= 500) && wait <= 6000; wait += 4000) {
          await new Promise((r) => setTimeout(r, wait))
          res = await request()
        }
        if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 200)}`)
        const buffer = Buffer.from(await res.arrayBuffer())
        const path = `chalk-audio/${questionId}/${stamp}-${i}.mp3`
        const { error } = await admin.storage.from(AUDIO_BUCKET).upload(path, buffer, { contentType: 'audio/mpeg', upsert: true })
        if (error) throw error
        urls[i] = admin.storage.from(AUDIO_BUCKET).getPublicUrl(path).data.publicUrl
        chars += text.length
      } catch (e) {
        logger.warn('chalk:tts-step-failed', { action: 'generateChalkVideo', userId, error: e })
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  if (urls.some((u) => !u)) {
    await reportError({
      source: 'server', severity: 'warn',
      message: `칠판 해설 음성 일부 생성 실패 (${urls.filter((u) => !u).length}/${urls.length}단계)`,
      userId, context: { questionId, step: 'chalk-tts' },
    })
  }

  try {
    // 음성은 토큰이 아니라 글자 수로 과금 — output_tokens에 글자 수를 넣고 단가표에서 글자 기준으로 계산
    await admin.from('ai_usage_logs').insert({
      user_id: userId, feature: 'qna_chalk_tts', mode: 'full', model: TTS_MODEL,
      prompt_tokens: 0, thoughts_tokens: 0, output_tokens: chars,
    })
  } catch (e) {
    logger.warn('chalk:tts-usage-log-failed', { action: 'generateChalkVideo', userId, error: e })
  }
  return urls
}
