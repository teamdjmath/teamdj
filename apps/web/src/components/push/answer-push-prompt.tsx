'use client'

import { useEffect, useState } from 'react'
import { usePushSubscription } from '@/hooks/usePushSubscription'

type Env = 'unknown' | 'ios-browser' | 'ok'

function detectEnv(): Env {
  const ua = navigator.userAgent
  // iPadOS 13+는 데스크톱 Mac UA를 쓰므로 터치 지원 여부로 같이 판별
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (isIOS && !standalone) return 'ios-browser'
  return 'ok'
}

const DISMISS_KEY = 'answer-push-prompt-dismissed-at'
const DISMISS_MS = 3 * 24 * 60 * 60 * 1000

// 질문 등록 직후(질문 목록) / 질문 상세에서 "답변 오면 알림 받기"를 권하는 카드.
// - 아이폰 사파리: 홈 화면에 추가해야만 푸시가 되므로 추가 방법을 안내한다.
// - 그 외: 버튼 한 번으로 알림 권한 요청 + 구독 저장. 이미 켜져 있으면 아무것도 안 보인다.
// - 닫으면 3일간 숨긴다(단, 방금 질문을 올린 직후에는 다시 보여 준다).
export function AnswerPushPrompt({ justAsked = false }: { justAsked?: boolean }) {
  const { supported, subscribed, isPending, subscribe } = usePushSubscription()
  const [env, setEnv] = useState<Env>('unknown')
  const [denied, setDenied] = useState(false)
  const [dismissed, setDismissed] = useState(true)

  useEffect(() => {
    // 브라우저 정보는 마운트 후에만 읽을 수 있다(서버 렌더와 어긋나지 않게)
    /* eslint-disable react-hooks/set-state-in-effect */
    setEnv(detectEnv())
    if ('Notification' in window) setDenied(Notification.permission === 'denied')
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    setDismissed(!justAsked && Date.now() - at < DISMISS_MS)
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [justAsked])

  if (env === 'unknown' || dismissed || subscribed) return null
  if (env === 'ok' && !supported) return null

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
    setDismissed(true)
  }

  async function onSubscribe() {
    await subscribe()
    if ('Notification' in window && Notification.permission === 'denied') setDenied(true)
  }

  return (
    <div className="relative rounded-2xl border border-amber-200 bg-amber-50 p-4 pr-10 text-sm text-zinc-800">
      <button
        type="button"
        onClick={dismiss}
        aria-label="닫기"
        className="absolute right-3 top-3 text-lg leading-none text-zinc-400 hover:text-zinc-600"
      >
        ×
      </button>
      <p className="font-bold text-zinc-900">
        {justAsked ? '질문이 등록됐어요! ' : ''}답변이 달리면 휴대폰으로 알려 드릴까요?
      </p>
      {env === 'ios-browser' ? (
        <div className="mt-2 space-y-1 text-zinc-700">
          <p>아이폰은 이 사이트를 홈 화면에 추가해야 알림을 받을 수 있어요.</p>
          <ol className="list-decimal space-y-0.5 pl-5">
            <li>
              사파리의 <b>공유 버튼</b>
              <span aria-hidden className="mx-1 inline-block rounded border border-zinc-400 px-1 text-xs">↑</span>을 눌러요.
            </li>
            <li><b>홈 화면에 추가</b>를 누르고 오른쪽 위 <b>추가</b>를 눌러요.</li>
            <li>홈 화면에 생긴 <b>동동수학</b> 아이콘으로 들어가 로그인한 뒤, 여기서 알림을 켜요.</li>
          </ol>
          <p className="text-xs text-zinc-500">iOS 16.4 이상에서 돼요. 카카오톡 안에서 열었다면 사파리로 다시 열어 주세요.</p>
        </div>
      ) : denied ? (
        <p className="mt-2 text-zinc-700">
          알림이 차단돼 있어요. 휴대폰 설정 또는 브라우저 사이트 설정에서 이 사이트 알림을 허용해 주세요.
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSubscribe}
            disabled={isPending}
            className="rounded-xl bg-zinc-950 px-4 py-2 text-sm font-bold text-white transition-all hover:bg-zinc-800 active:scale-95 disabled:opacity-50"
          >
            {isPending ? '설정 중…' : '답변 오면 알림 받기'}
          </button>
          <span className="text-xs text-zinc-500">AI 답변, 해설 영상, 선생님 답변이 오면 알려 드려요</span>
        </div>
      )}
    </div>
  )
}
