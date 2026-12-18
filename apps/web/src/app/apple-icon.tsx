import { ImageResponse } from 'next/og'
import { AppIconMark } from '@/components/app-icon-mark'

// 아이폰 "홈 화면에 추가" 아이콘 (iOS가 모서리를 알아서 둥글게 깎으므로 사각형으로 그린다)
export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

export default function AppleIcon() {
  return new ImageResponse(<AppIconMark size={180} rounded={false} />, { ...size })
}
