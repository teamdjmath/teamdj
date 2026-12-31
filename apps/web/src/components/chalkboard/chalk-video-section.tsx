'use client'

import { useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChalkboardPlayer } from './chalkboard-player'
import { regenerateChalkVideo } from '@/lib/actions/qna'
import type { ChalkScript } from '@/lib/chalk/script'
import { offSubjectLabel } from '@/lib/qna-off-subject'
import { isPhotoRequested, PHOTO_REQUEST_MESSAGE } from '@/lib/qna-photo-request'

export type ChalkVideo = {
  status: 'pending' | 'generating' | 'ready' | 'failed'
  script: ChalkScript | null
  audioUrls: string[]
  error: string | null
  attempts: number
  // 만드는 중인데 10분 넘게 소식이 없음(서버가 조회할 때 판단)
  stuck?: boolean
}

// 질문 상세 화면의 "칠판 해설 영상" 카드. 만드는 중이면 30초마다 새로 고쳐 완성되면 바로 보여 준다.
// staff=true(조교·선생님 화면)면 실패 사유와 "다시 만들기" 버튼을 보여 준다.
export function ChalkVideoSection({ questionId, video, staff = false }: { questionId: string; video: ChalkVideo | null; staff?: boolean }) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const inProgress = video && (video.status === 'pending' || video.status === 'generating')

  useEffect(() => {
    if (!inProgress) return
    const t = setInterval(() => router.refresh(), 30_000)
    return () => clearInterval(t)
  }, [inProgress, router])

  const regenerate = () =>
    start(async () => {
      await regenerateChalkVideo(questionId)
      router.refresh()
    })

  if (!video) {
    if (!staff) return null
    return (
      <section className="mb-6 rounded-2xl border border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-zinc-500">칠판 해설 영상이 아직 없어요.</span>
          <button type="button" disabled={busy} onClick={regenerate} className="min-h-10 rounded-full bg-zinc-900 px-4 text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
            {busy ? '요청 중…' : '영상 만들기'}
          </button>
        </div>
      </section>
    )
  }

  if (video.status === 'ready' && video.script) {
    return (
      <section className="mb-6">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">칠판 해설 영상</h2>
          {staff && (
            <button type="button" disabled={busy} onClick={regenerate} className="text-xs text-zinc-500 underline disabled:opacity-50">
              {busy ? '요청 중…' : '다시 만들기'}
            </button>
          )}
        </div>
        <ChalkboardPlayer script={video.script} audioUrls={video.audioUrls} />
      </section>
    )
  }

  // 만드는 중인데 10분 넘게 소식이 없으면 서버 시간 제한에 걸려 멈춘 것 — 조교·선생님에게는 다시 만들기를 보여 준다
  // (cron은 최근 24시간 안에 만든 영상만 다시 시도한다)
  const stuck = inProgress && video.stuck
  if (stuck && staff) {
    return (
      <section className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>칠판 해설 영상 만들기가 중간에 멈췄어요. 다시 만들어 주세요.</span>
          <button type="button" disabled={busy} onClick={regenerate} className="min-h-10 rounded-full bg-red-600 px-4 text-white disabled:opacity-50">
            {busy ? '요청 중…' : '다시 만들기'}
          </button>
        </div>
      </section>
    )
  }

  if (inProgress) {
    return (
      <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        칠판 해설 영상을 만들고 있어요. 보통 3~5분 걸리고, 완성되면 여기에 바로 나타나요.
      </section>
    )
  }

  // 사진 없이 올린 질문 — 학생 화면에서는 답변 자리의 사진 요청 카드가 대신 보인다
  if (isPhotoRequested(video.error)) {
    if (!staff) return null
    return (
      <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-bold">학생에게 문제 사진을 요청했어요</p>
        <p className="mt-1">보낸 말: {PHOTO_REQUEST_MESSAGE}</p>
        <p className="mt-1">학생이 사진을 올리면 답변과 해설 영상이 자동으로 만들어져요.</p>
        <button type="button" disabled={busy} onClick={regenerate} className="mt-3 min-h-10 rounded-full bg-zinc-900 px-4 text-white disabled:opacity-50">
          {busy ? '요청 중…' : '사진 없이 해설 영상 만들기'}
        </button>
      </section>
    )
  }

  // 고른 과목과 다른 과목 문제라 자동 답변을 막은 경우 — 학생에게도 이유를 알려 준다
  const offSubject = offSubjectLabel(video.error)
  if (offSubject) {
    return (
      <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-bold">자동 답변을 하지 않은 질문이에요</p>
        <p className="mt-1">
          이 문제는 <b>{offSubject}</b> 문제로 보여요. 수강 중인 반 과목 문제만 AI 답변과 칠판 해설 영상을 만들어요.
          {staff ? '' : ' 반과 과목을 맞게 골라 다시 올리거나, 선생님 답변을 기다려 주세요.'}
        </p>
        {staff && (
          <button type="button" disabled={busy} onClick={regenerate} className="mt-3 min-h-10 rounded-full bg-zinc-900 px-4 text-white disabled:opacity-50">
            {busy ? '요청 중…' : '그래도 해설 영상 만들기'}
          </button>
        )}
      </section>
    )
  }

  // failed
  if (!staff) return null
  return (
    <section className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>칠판 해설 영상 생성 실패 ({video.attempts}회 시도){video.error ? `: ${video.error}` : ''}</span>
        <button type="button" disabled={busy} onClick={regenerate} className="min-h-10 rounded-full bg-red-600 px-4 text-white disabled:opacity-50">
          {busy ? '요청 중…' : '다시 만들기'}
        </button>
      </div>
    </section>
  )
}
