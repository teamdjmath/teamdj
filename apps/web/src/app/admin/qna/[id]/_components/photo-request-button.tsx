'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { requestQuestionPhoto } from '@/lib/actions/qna'
import { PHOTO_REQUEST_MESSAGE } from '@/lib/qna-photo-request'

// 사진 없는 질문의 상세 화면 맨 위에 보이는 "문제 사진 요청" 안내
export function PhotoRequestButton({ questionId }: { questionId: string }) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [error, setError] = useState('')

  const send = () =>
    start(async () => {
      setError('')
      const res = await requestQuestionPhoto(questionId)
      if (res.error) setError(res.error)
      else router.refresh()
    })

  return (
    <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-bold">문제 사진이 없는 질문이에요</p>
      <p className="mt-1">누르면 학생에게 이렇게 보내고, 문제를 못 보고 쓴 AI 초안과 영상은 내려요: {PHOTO_REQUEST_MESSAGE}</p>
      {error && <p className="mt-2 font-bold text-red-600">{error}</p>}
      <button type="button" disabled={busy} onClick={send} className="mt-3 min-h-10 rounded-full bg-zinc-900 px-4 text-white disabled:opacity-50">
        {busy ? '보내는 중…' : '문제 사진 요청하기'}
      </button>
    </section>
  )
}
