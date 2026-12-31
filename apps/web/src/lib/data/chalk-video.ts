import { createAdminClient } from '@/lib/supabase/admin'
import { sanitizeChalkScript } from '@/lib/chalk/script'
import type { ChalkVideo } from '@/components/chalkboard/chalk-video-section'

// 서버 시간 제한(300초)에 걸려 멈춘 작업은 'generating'으로 남는다 — 10분이 지나면 멈춘 것으로 본다
const STUCK_MS = 10 * 60 * 1000

// 질문 상세 화면용 칠판 해설 영상 조회 — 호출하는 페이지가 질문 접근 권한을 먼저 확인한 뒤 부른다.
// 테이블이 아직 없거나(마이그레이션 전) 오류가 나면 null — 화면은 영상 없이 그대로 보인다.
export async function getChalkVideo(questionId: string): Promise<ChalkVideo | null> {
  const admin = createAdminClient()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (admin as any)
    .from('qna_chalk_videos')
    .select('status, script, audio_urls, error, attempts, updated_at')
    .eq('question_id', questionId)
    .maybeSingle()
  if (error || !data) return null
  return {
    status: data.status,
    script: data.script ? sanitizeChalkScript(data.script) : null,
    audioUrls: (data.audio_urls as string[]) ?? [],
    error: (data.error as string | null) ?? null,
    attempts: (data.attempts as number) ?? 0,
    stuck:
      (data.status === 'pending' || data.status === 'generating') &&
      !!data.updated_at && Date.now() - new Date(data.updated_at as string).getTime() > STUCK_MS,
  }
}
