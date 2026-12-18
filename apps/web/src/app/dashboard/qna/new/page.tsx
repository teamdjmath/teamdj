import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getVerifiedUser } from '@/lib/supabase/verified-user'
import { redirect } from 'next/navigation'
import { NewQuestionForm } from './_components/new-question-form'
import { QNA_TEXTBOOK_NAMES, QNA_SUBJECT_OPTIONS } from '@/lib/qna-form-options'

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

  // 분반을 고르면 과목이 자동으로 정해지도록 분반별 과목을 미리 찾는다 — 그 과목 교육과정으로
  // AI 답변·칠판 해설이 풀린다. 1) 분반에 열린 강좌(lecture_class_access)의 과목(courses.subject_id)이
  // 하나로 모이면 그것, 2) 아니면 분반의 과목 이름(class_groups.subject)과 같은 이름의 과목.
  const subjectByClass = new Map<string, string>()
  if (classRows.length > 0) {
    const admin = createAdminClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: accessRows } = await (admin as any)
      .from('lecture_class_access')
      .select('course_name, class_id')
      .in('class_id', classRows.map((c) => c.id))
    const access = (accessRows ?? []) as { course_name: string; class_id: string }[]
    const courseNames = [...new Set(access.map((a) => a.course_name))]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const coursesTable = (admin as any).from('courses')
    const { data: courseRows } = courseNames.length > 0
      ? await coursesTable.select('course_name, subject_id').in('course_name', courseNames)
      : { data: [] }
    const subjectOfCourse = new Map(((courseRows ?? []) as { course_name: string; subject_id: string | null }[]).map((c) => [c.course_name, c.subject_id]))
    for (const c of classRows) {
      const ids = new Set(access.filter((a) => a.class_id === c.id).map((a) => subjectOfCourse.get(a.course_name)).filter((v): v is string => !!v))
      if (ids.size === 1) subjectByClass.set(c.id, [...ids][0])
      else {
        const byName = subjects.find((s: { id: string; name: string }) => s.name.replace(/\s/g, '') === (c.subject ?? '').replace(/\s/g, ''))
        if (byName) subjectByClass.set(c.id, byName.id)
      }
    }
  }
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
  const allowedSubjectIds = new Set(subjectOptions.map((s) => s.id))

  const classes = classRows.map((c) => {
    const sid = subjectByClass.get(c.id) ?? null
    return { ...c, subjectId: sid && allowedSubjectIds.has(sid) ? sid : null }
  })

  return (
    <div className="space-y-6">
      <div className="pb-2 border-b border-zinc-200">
        <h1 className="text-lg font-bold text-zinc-900">새 질문 등록</h1>
      </div>

      <NewQuestionForm classes={classes} textbooks={textbookOptions} subjects={subjectOptions} />
    </div>
  )
}
