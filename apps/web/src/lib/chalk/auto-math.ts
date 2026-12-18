// 대본이 수식을 $...$로 감싸지 않은 줄(예: "f(n): n^2+1의 n제곱근")을 위한 보정 —
// 한글이 아닌 구간 중 ^ _ \ 가 들어간 덩어리만 수식으로 감싼다.
export function autoMath(text: string): string {
  if (text.includes('$') || !/[\^_\\]/.test(text)) return text
  return text.replace(/[^\u3131-\uD79D]+/g, (seg) => {
    if (!/[\^_\\]/.test(seg)) return seg
    const lead = seg.match(/^\s*/)![0], trail = seg.match(/\s*$/)![0]
    const core = seg.trim()
    return core ? `${lead}$${core}$${trail}` : seg
  })
}
