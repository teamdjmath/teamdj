import { createClient } from '@/lib/supabase/server'
import { getVerifiedUser } from '@/lib/supabase/verified-user'
import { redirect } from 'next/navigation'
import { NewQuestionForm } from './_components/new-question-form'
import { QNA_TEXTBOOK_NAMES, QNA_SUBJECT_OPTIONS } from '@/lib/qna-form-options'
import { getAllowedSubjectsByClass } from '@/lib/qna-class-subjects'

// 질문 등록 서버 액션의 after()에서 텍스트 1차 답변 + 칠판 해설 영상까지 만든다(합쳐서 수 분).
// Vercel 기본 최대치(300초)로 둔다 — 넘기면 칠판 영상은 10분마다 도는 재시도 cron이 이어서 만든다.
export const maxDuration = 300

export const metadata = {
  title: '새 질문 등록 | TeamDJ',
}

export default async function NewQuestionPage() {
  const supabase = await createClient()
  const user = await getVerifiedUser()

  if (!user) redirect('/login')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any

  // 휴원 확인
  const { data: dbUser } = await db.from('users').select('suspended_from, suspended_until').eq('id', user.id).single()
  const today = new Date().toISOString().slice(0, 10)
  const suspFrom = dbUser?.suspended_from as string | null
  const suspUntil = dbUser?.suspended_until as string | null
  const isSuspended = !!(suspFrom && suspUntil && suspFrom <= today && today <= suspUntil)

  if (isSuspended) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-6 py-8 text-center">
        <p className="text-sm font-semibold text-amber-800">휴원 중에는 질문 등록이 제한됩니다.</p>
        <p className="mt-1 text-xs text-amber-700">
          종료일: {suspUntil ? new Date(suspUntil).toLocaleDateString('ko-KR') : ''} 이후 이용 가능합니다.
        </p>
      </div>
    )
  }

  const [membershipsRes, textbooksRes, subjectsRes] = await Promise.all([
    supabase
      .from('class_members')
      .select('class_id, class_groups(id, name, subject, grade)')
      .eq('student_id', user.id)
      .eq('is_active', true),
    db.from('textbooks').select('id, name').eq('is_active', true).order('name'),
    db.from('subjects').select('id, name').order('name'),
  ])

  const classRows = (membershipsRes.data || [])
    .map((m: { class_groups: unknown }) => m.class_groups)
    .filter(Boolean) as { id: string; name: string; subject: string; grade: string }[]

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const textbooks = (textbooksRes.data ?? []).map((t: any) => ({ id: t.id as string, name: t.name as string }))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const subjects = (subjectsRes.data ?? []).map((s: any) => ({ id: s.id as string, name: s.name as string }))

  // 폼에는 선생님이 정한 교재·과목만 정해진 순서로 보여 준다 (lib/qna-form-options.ts)
  const textbookOptions = QNA_TEXTBOOK_NAMES
    .map((n) => textbooks.find((t: { id: string; name: string }) => t.name === n))
    .filter((t): t is { id: string; name: string } => !!t)
  const subjectOptions = QNA_SUBJECT_OPTIONS
    .map((o) => {
      const row = o.names.map((n) => subjects.find((s: { id: string; name: string }) => s.name === n)).find(Boolean)
      return row ? { id: row.id as string, name: o.label } : null
    })
    .filter((s): s is { id: string; name: string } => !!s)
  // 반마다 질문할 수 있는 과목 — 기하반이면 기하만 (lib/qna-class-subjects.ts, 서버 검사와 같은 규칙)
  const allowedByClass = await getAllowedSubjectsByClass(classRows, subjectOptions)
  const classes = classRows.map((c) => ({ ...c, subjectIds: allowedByClass.get(c.id) ?? subjectOptions.map((s) => s.id) }))

  return (
    <div className="space-y-6">
      <div className="pb-2 border-b border-zinc-200">
        <h1 className="text-lg font-bold text-zinc-900">새 질문 등록</h1>
      </div>

      <NewQuestionForm classes={classes} textbooks={textbookOptions} subjects={subjectOptions} />
    </div>
  )
}
