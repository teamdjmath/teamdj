'use server'

import { getVerifiedUser } from '@/lib/supabase/verified-user'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath, revalidateTag } from 'next/cache'
import { withAction } from '@/lib/actions'
import type { ActionResult } from '@/lib/types/actions'
import { logger } from '@/lib/logger'
import { createNotification } from '@/lib/actions/notifications'
import { sendKakaoText } from '@/lib/kakao'

export async function createNotice(data: {
  title: string
  content: string
  classId?: string
  isPinned: boolean
  isPublic?: boolean
  imageUrls?: string[]
  skipNotify?: boolean // true면 앱 알림·카카오톡을 보내지 않고 등록만 한다
}): Promise<ActionResult> {
  const user = await getVerifiedUser()

  return withAction('createNotice', user?.id, async () => {
    if (!user) return { success: false, error: '인증이 필요합니다.' }

    const role = user.user_metadata?.role as string | undefined
    if (!['teacher', 'ta_desk'].includes(role ?? '')) return { success: false, error: '권한이 없습니다.' }

    const adminSupabase = createAdminClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (adminSupabase as any).from('notices').insert({
      author_id:  user.id,
      title:      data.title,
      content:    data.content,
      class_id:   data.classId || null,
      is_pinned:  data.isPinned,
      is_public:  data.isPublic ?? false,
      image_urls: data.imageUrls ?? [],
    })
    if (error) throw error

    try {
      if (data.skipNotify) {
        // 알림 없이 등록 — 발송 생략
      } else if (data.classId) {
        const { data: members } = await adminSupabase
          .from('class_members')
          .select('student_id, student:users!student_id(phone)')
          .eq('class_id', data.classId)
          .eq('is_active', true)

        if (members && members.length > 0) {
          const messages = members.map((m) => ({
            sender_id: user.id, student_id: m.student_id, content: `[공지] ${data.title}`, is_system: true,
          }))
          await adminSupabase.from('push_messages').insert(messages)
          await Promise.all(
            members.map((m) =>
              createNotification(
                m.student_id as string,
                'notice_new',
                '새 공지사항이 등록되었습니다',
                data.title,
                '/dashboard',
              ),
            ),
          )
          await sendKakaoText(
            members.map((m) => (m.student as { phone?: string } | null)?.phone),
            `[TeamDJ] 공지사항이 등록되었습니다.\n${data.title}`,
            'createNotice:kakao',
          )
        }
      } else {
        const { data: students } = await adminSupabase.from('users').select('id, phone').eq('role', 'student')
        if (students && students.length > 0) {
          const messages = students.map((s) => ({
            sender_id: user.id, student_id: s.id, content: `[전체 공지] ${data.title}`, is_system: true,
          }))
          await adminSupabase.from('push_messages').insert(messages)
          await Promise.all(
            students.map((s) =>
              createNotification(
                s.id as string,
                'notice_new',
                '새 공지사항이 등록되었습니다',
                data.title,
                '/dashboard',
              ),
            ),
          )
          await sendKakaoText(
            students.map((s) => s.phone as string | null),
            `[TeamDJ] 공지사항이 등록되었습니다.\n${data.title}`,
            'createNotice:kakao',
          )
        }
      }
    } catch (err) {
      logger.warn('createNotice:notification-failed', { action: 'createNotice', userId: user.id, error: err })
    }

    revalidatePath('/admin/notices')
    revalidatePath('/dashboard')
    revalidatePath('/notices')
    revalidateTag('notices', {})
    return { success: true }
  })
}

export async function updateNotice(
  id: string,
  data: { title: string; content: string; classId?: string; isPinned: boolean; isPublic?: boolean; imageUrls?: string[] },
): Promise<ActionResult> {
  const user = await getVerifiedUser()

  return withAction('updateNotice', user?.id, async () => {
    if (!user) return { success: false, error: '인증이 필요합니다.' }

    const role = user.user_metadata?.role as string | undefined
    if (!['teacher', 'ta_desk'].includes(role ?? '')) return { success: false, error: '권한이 없습니다.' }

    const adminSupabase = createAdminClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (adminSupabase as any)
      .from('notices')
      .update({
        title: data.title, content: data.content, class_id: data.classId || null,
        is_pinned: data.isPinned, is_public: data.isPublic ?? false, image_urls: data.imageUrls ?? [],
      })
      .eq('id', id)
    if (error) throw error

    revalidatePath('/admin/notices')
    revalidatePath('/notices')
    revalidateTag('notices', {})
    return { success: true }
  })
}

export async function deleteNotice(id: string): Promise<ActionResult> {
  const user = await getVerifiedUser()

  return withAction('deleteNotice', user?.id, async () => {
    if (!user) return { success: false, error: '인증이 필요합니다.' }

    const role = user.user_metadata?.role as string | undefined
    if (!['teacher', 'ta_desk'].includes(role ?? '')) return { success: false, error: '권한이 없습니다.' }

    const adminSupabase = createAdminClient()
    const { error } = await adminSupabase.from('notices').delete().eq('id', id)
    if (error) throw error

    revalidatePath('/admin/notices')
    revalidatePath('/notices')
    revalidateTag('notices', {})
    return { success: true }
  })
}
