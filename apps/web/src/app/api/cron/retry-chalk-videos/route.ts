import { NextResponse, type NextRequest } from 'next/server'
import { runRetryChalkVideos } from '@/lib/cron/retry-chalk-videos'

export const dynamic = 'force-dynamic'
// 영상 1건에 수 분 걸린다 — Vercel 기본 최대치(300초)
export const maxDuration = 300

// vercel.json의 crons 설정이 호출한다. CRON_SECRET 검증은 다른 cron 라우트와 동일.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const result = await runRetryChalkVideos()
  return NextResponse.json(result)
}
