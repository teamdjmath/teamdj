import { createAdminClient } from '@/lib/supabase/admin'
import { generateChalkVideoForQuestion, CHALK_MAX_ATTEMPTS } from '@/lib/chalk/generate'

// 칠판 해설 영상이 실패했거나(모델 과부하 등), 함수 시간 초과로 멈췄거나, 아예 시작을 못 한
// 최근 질문을 다시 만든다. 한 건에 수 분 걸리므로 한 번에 몇 건만 처리한다.
const WINDOW_MS = 24 * 60 * 60 * 1000
const PER_RUN = 1

export async function runRetryChalkVideos(): Promise<{ retriedCount: number }> {
  const admin = createAdminClient()
  const cutoff = new Date(Date.now() - WINDOW_MS).toISOString()

  const { data: recent } = await admin.from('qna_questions').select('id').gte('created_at', cutoff)
  // 예전 질문이라도 최근 24시간 안에 "다시 만들기"를 눌렀다가 멈춘 영상은 다시 시도한다
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: touched } = await (admin as any)
    .from('qna_chalk_videos')
    .select('question_id')
    .in('status', ['pending', 'generating'])
    .gte('updated_at', cutoff)
  const ids = [...new Set([...(recent ?? []).map((q) => q.id as string), ...((touched ?? []) as { question_id: string }[]).map((r) => r.question_id)])]
  if (ids.length === 0) return { retriedCount: 0 }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: rows, error } = await (admin as any)
    .from('qna_chalk_videos')
    .select('question_id, status, attempts')
    .in('question_id', ids)
  if (error) return { retriedCount: 0 }
  const byId = new Map(((rows ?? []) as { question_id: string; status: string; attempts: number }[]).map((r) => [r.question_id, r]))

  // 텍스트 답변이 붙은 질문만 — 답변이 아직 없으면 텍스트 재시도 cron이 먼저 처리한다
  const { data: answered } = await admin.from('qna_answers').select('question_id').in('question_id', ids)
  const hasAnswer = new Set((answered ?? []).map((a) => a.question_id as string))

  const candidates = ids.filter((id) => {
    if (!hasAnswer.has(id)) return false
    const r = byId.get(id)
    return !r || (r.status !== 'ready' && (r.attempts ?? 0) < CHALK_MAX_ATTEMPTS)
  })

  let retriedCount = 0
  for (const id of candidates.slice(0, PER_RUN)) {
    const { attempted } = await generateChalkVideoForQuestion(id)
    if (attempted) retriedCount++
  }
  return { retriedCount }
}
