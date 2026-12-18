import type { MetadataRoute } from 'next'

// 홈 화면에 추가했을 때 앱처럼 열리게 하는 웹 앱 매니페스트.
// 아이폰(iOS 16.4+)은 홈 화면에 추가한 웹 앱에서만 웹 푸시를 받을 수 있어 이게 꼭 필요하다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '동동수학',
    short_name: '동동수학',
    description: 'TeamDJ 동동수학 학습 관리',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#09090b',
    lang: 'ko',
    icons: [
      { src: '/app-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/app-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/app-icon/512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
