// favicon / 홈 화면 아이콘 공통 모양 — 검은 바탕에 기울어진 흰 "D".
// next/og ImageResponse 안에서만 쓰므로 인라인 스타일만 사용한다.
export function AppIconMark({ size, rounded = true }: { size: number; rounded?: boolean }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#09090b',
        borderRadius: rounded ? '20%' : 0,
        color: '#fff',
        fontSize: Math.round(size * 0.62),
        fontWeight: 900,
        fontStyle: 'italic',
        fontFamily: 'sans-serif',
      }}
    >
      D
    </div>
  )
}
