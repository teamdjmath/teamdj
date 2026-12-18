// 질문할 때 "내가 속한 반의 과목"만 고를 수 있게 하는 규칙.
// 질문 폼(선택지 좁히기)과 createQuestion(서버 검사)이 같은 함수를 써서 결과가 어긋나지 않게 한다.
// 일반 서버 모듈이다('use server' 아님) — 클라이언트에서 직접 부르지 않는다.
import { createAdminClient } from '@/lib/supabase/admin'
import { QNA_SUBJECT_OPTIONS } from '@/lib/qna-form-options'

export type QnaClassRow = { id: string; name: string; subject: string | null }
export type QnaSubjectOption = { id: string; name: string }

// 반 이름·과목 칸 글자에서 과목(폼 표시 이름)을 찾는다. 순수 함수라 테스트한다.
// "공통수학"처럼 1/2가 안 붙어 있으면 둘 다, "미적분"도 1/2 둘 다 허용한다.
export function subjectLabelsFromText(text: string): string[] {
  let t = text.replace(/\s/g, '').toLowerCase()
  const found = new Set<string>()
  const take = (re: RegExp, labels: string[]) => {
    if (re.test(t)) {
      labels.forEach((l) => found.add(l))
      t = t.replace(new RegExp(re.source, 'g'), ' ')
    }
  }
  take(/공통수학1|공통수학i(?!i)|공수1/, ['공통수학1'])
  take(/공통수학2|공통수학ii|공수2/, ['공통수학2'])
  take(/공통수학|공수/, ['공통수학1', '공통수학2'])
  take(/미적분1|미적분i(?!i)/, ['미적분1'])
  take(/미적분2|미적분ii/, ['미적분2'])
  take(/미적분/, ['미적분1', '미적분2'])
  take(/대수/, ['대수'])
  take(/기하/, ['기하'])
  take(/확률과통계|확통/, ['확통'])
  // 2015 교육과정 이름(수학1 ≈ 대수, 수학2 ≈ 미적분1)
  take(/수학1|수학i(?!i)|수1/, ['대수'])
  take(/수학2|수학ii|수2/, ['미적분1'])
  return QNA_SUBJECT_OPTIONS.map((o) => o.label).filter((l) => found.has(l))
}

// 반마다 질문할 수 있는 과목 id 목록.
// 1) 반 이름·과목 칸에 적힌 과목  2) 없으면 반에 열린 강좌들의 과목  3) 그래도 모르면 전체(막지 않음)
export async function getAllowedSubjectsByClass(
  classRows: QnaClassRow[],
  subjectOptions: QnaSubjectOption[],
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>()
  if (classRows.length === 0) return result
  const allIds = subjectOptions.map((s) => s.id)
  const idByLabel = new Map(subjectOptions.map((s) => [s.name, s.id]))

  const unresolved: QnaClassRow[] = []
  for (const c of classRows) {
    const ids = subjectLabelsFromText(`${c.name} ${c.subject ?? ''}`)
      .map((l) => idByLabel.get(l))
      .filter((v): v is string => !!v)
    if (ids.length > 0) result.set(c.id, ids)
    else unresolved.push(c)
  }

  if (unresolved.length > 0) {
    const admin = createAdminClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: accessRows } = await (admin as any)
      .from('lecture_class_access')
      .select('course_name, class_id')
      .in('class_id', unresolved.map((c) => c.id))
    const access = (accessRows ?? []) as { course_name: string; class_id: string }[]
    const courseNames = [...new Set(access.map((a) => a.course_name))]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const coursesTable = (admin as any).from('courses')
    const { data: courseRows } = courseNames.length > 0
      ? await coursesTable.select('course_name, subject_id').in('course_name', courseNames)
      : { data: [] }
    const subjectOfCourse = new Map(
      ((courseRows ?? []) as { course_name: string; subject_id: string | null }[]).map((c) => [c.course_name, c.subject_id]),
    )
    for (const c of unresolved) {
      const ids = [...new Set(
        access
          .filter((a) => a.class_id === c.id)
          .map((a) => subjectOfCourse.get(a.course_name))
          .filter((v): v is string => !!v && allIds.includes(v)),
      )]
      result.set(c.id, ids.length > 0 ? allIds.filter((id) => ids.includes(id)) : allIds)
    }
  }
  return result
}
