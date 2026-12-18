import { ImageResponse } from 'next/og'
import { AppIconMark } from '@/components/app-icon-mark'

// 매니페스트용 큰 아이콘(192/512). 파일 대신 코드로 그려 favicon과 모양을 맞춘다.
const SIZES = new Set([192, 512])

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params
  const size = Number(raw)
  if (!SIZES.has(size)) return new Response('Not found', { status: 404 })
  return new ImageResponse(<AppIconMark size={size} rounded={false} />, {
    width: size,
    height: size,
    headers: { 'Cache-Control': 'public, max-age=86400, immutable' },
  })
}
