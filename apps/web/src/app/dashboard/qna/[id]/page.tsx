import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getVerifiedUser } from '@/lib/supabase/verified-user'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { findRelatedAnswers } from '@/lib/data/qna-related'
import { StudentQnaDetail } from './_components/student-qna-detail'
import { ChalkVideoSection } from '@/components/chalkboard/chalk-video-section'
import { AnswerPushPrompt } from '@/components/push/answer-push-prompt'
import { getChalkVideo } from '@/lib/data/chalk-video'
import { isPhotoRequested } from '@/lib/qna-photo-request'

// 사진을 추가하면 서버 액션의 after()에서 답변과 칠판 해설을 만든다(수 분) — 질문 등록 페이지와 같은 이유로 300초
export const maxDuration = 300

export const metadata = {
  title: '질문 상세 | TeamDJ',
}

export default async function QnaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const user = await getVerifiedUser()

  if (!user) redirect('/login')

  const { data: qData, error: qError } = await supabase
    .from('qna_questions')
    .select('*')
    .eq('id', id)
    .single()

  if (qError || !qData) redirect('/dashboard/qna')

  // check permission
  if (qData.student_id !== user.id) redirect('/dashboard/qna')

  // 학생 RLS로는 스태프의 users 행을 읽을 수 없어 TA 이름 조인이 전부 null이 됨.
  // 본인 질문임을 확인한 뒤이므로, 이름 조회만 admin으로 수행 (노출 필드는 name뿐).
  const admin = createAdminClient()

  let assignedTaName: string | null = null
  if (qData.assigned_ta_id) {
    const { data: taRow } = await admin.from('users').select('name').eq('id', qData.assigned_ta_id).maybeSingle()
    assignedTaName = taRow?.name ?? null
  }

  const question = {
    ...qData,
    status: qData.status as 'open' | 'in_progress' | 'answered',
    assignedTaName,
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: aData } = await (admin as any)
    .from('qna_answers')
    .select('id, content, media_urls, answered_at, student_rating, is_ai_draft, adopted_from_question_id, ta_id, ta:users!qna_answers_ta_id_fkey(name, role, is_super_admin)')
    .eq('question_id', id)
    .order('answered_at', { ascending: true })

  // 조교가 아직 검토 전인 미확정 답변(ta_id=null)은 질문이 미답변/답변중일 때만 "조교 답변"과
  // 분리해 별도 카드로 보여준다. AI가 생성했든, 유사 문항에서 자동 연결했든 조교 미검토라는 점은
  // 같다. 학생이 직접 확정해 답변완료가 됐다면 그 답변이 최종 기록이므로 평범한 답변 목록에
  // 포함시킨다 (isTaReviewed=false로 표시만 구분).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allRows = (aData || []) as any[]
  const pendingAiDraftRow = question.status !== 'answered'
    ? allRows.find((a) => !a.ta_id)
    : undefined
  const aiDraft = pendingAiDraftRow
    ? {
        content: pendingAiDraftRow.content as string,
        mediaUrls: (pendingAiDraftRow.media_urls as string[]) ?? [],
        isAiDraft: (pendingAiDraftRow.is_ai_draft as boolean | null) ?? false,
      }
    : null

  const answers = allRows
    .filter((a) => a.id !== pendingAiDraftRow?.id)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((a: any) => ({
      id: a.id as string,
      content: a.content as string,
      media_urls: (a.media_urls as string[]) ?? [],
      answered_at: a.answered_at as string,
      taName: a.ta_id ? ((a.ta as { name?: string } | null)?.name || 'TA') : (a.is_ai_draft ? 'AI' : '이전 답변'),
      taRole: (a.ta as { role?: string } | null)?.role ?? undefined,
      taIsSuperAdmin: (a.ta as { is_super_admin?: boolean } | null)?.is_super_admin ?? false,
      studentRating: (a.student_rating as number | null) ?? null,
      isAiDraft: (a.is_ai_draft as boolean | null) ?? false,
      isTaReviewed: !!a.ta_id,
    }))

  // 같은 교재+문항으로 이미 답변된 질문이 있으면 그 답변을 자동 연결 (아직 미답변일 때만 유용 —
  // 답변이 이미 있으면 그 답변이 곧 이 내용이므로 조회할 필요가 없다)
  // textbook_id/problem_number는 생성 타입에 아직 없는 컬럼(026 추가)이라 캐스팅으로 접근
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const qAny = qData as any
  // 학생 화면은 가장 관련성 높은 답변 1건만 보여준다 (채택 워크플로는 조교 화면 전용)
  const relatedAnswer = answers.length === 0
    ? (await findRelatedAnswers({
        excludeQuestionId: id,
        textbookId: (qAny.textbook_id ?? null) as string | null,
        problemNumber: (qAny.problem_number ?? null) as string | null,
        unitType: (qAny.unit_type ?? null) as string | null,
        unitNumber: (qAny.unit_number ?? null) as number | null,
        subjectId: (qAny.subject_id ?? null) as string | null,
        title: qData.title,
        content: qData.content,
      }))[0] ?? null
    : null

  const chalkVideo = await getChalkVideo(id)

  return (
    <div className="pb-10">
      <div className="mb-4">
        <Link href="/dashboard/qna" className="text-sm text-zinc-500 hover:text-zinc-800 transition">
          &larr; 목록으로 돌아가기
        </Link>
      </div>
      {question.status !== 'answered' && (
        <div className="mb-4">
          <AnswerPushPrompt />
        </div>
      )}
      <ChalkVideoSection questionId={id} video={chalkVideo} />
      <StudentQnaDetail
        question={question}
        answers={answers}
        aiDraft={aiDraft}
        studentName={(user.user_metadata?.name as string | undefined) ?? ''}
        relatedAnswer={relatedAnswer}
        photoRequested={question.status !== 'answered' && isPhotoRequested(chalkVideo?.error)}
      />
    </div>
  )
}
