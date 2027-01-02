// 칠판 오른쪽의 좌표평면 하나 — 축·곡선·점·선분·움직이는 가로선과 이름표를 그린다.
// 경우를 나눠 그래프를 두 개 그릴 때는 이 패널을 두 개 만든다.
// 선은 <canvas>에 그리고, 이름표는 그 위에 겹친 HTML로 그려 KaTeX 수식이 되게 한다.
// (SVG+필터는 아이폰 사파리에서 선이 통째로 안 보이는 문제가 있어 canvas로 바꿈)
import { compileExpr } from '@/lib/chalk/math-expr'
import type { ChalkGraph, ChalkItem, ChalkColor } from '@/lib/chalk/script'

// 글씨가 흐릿하다는 피드백으로 밝고 또렷한 색으로 (2026-12)
export const COLOR: Record<ChalkColor, string> = { white: '#fdfbf5', yellow: '#ffe16b', pink: '#ffb4c8', blue: '#b3e5ff' }
const CURVE_COLORS = [COLOR.blue, COLOR.pink, COLOR.white]

// 패널 내부 좌표계: 폭은 늘 700, 높이는 그래프가 하나면 정사각형, 둘이면 납작하게(위아래로 쌓으므로)
export const GW = 700
export const graphHeight = (count: number) => (count > 1 ? 380 : 700)
const PAD = 46
const DOT_R = 11
// 좌표를 적은 점 이름표는 이만큼만 — 더 달면 그래프가 난잡해진다(선생님 피드백, 2026-12-25)
const MAX_COORD_LABELS = 4

export type Tween = (ms: number, fn: (p: number) => void, tok: number) => Promise<void>
export type GraphItem = Extract<ChalkItem, { kind: 'axes' | 'curve' | 'point' | 'segment' | 'slider' }>
export type GraphPanel = {
  redraw: () => void
  reset: () => void
  act: (item: GraphItem, tok: number, inst: boolean) => Promise<void>
}

type Pt = [number, number] | null // null = 펜 들기
type Prim =
  | { kind: 'path'; pts: Pt[]; color: string; width: number; dash: number[] | null; progress: number; total: number }
  | { kind: 'dot'; x: number; y: number; r: number; color: string; temp: boolean }
  | { kind: 'slider'; y: number; color: string; alpha: number }

const pathLength = (pts: Pt[]) => {
  let len = 0, prev: Pt = null
  for (const q of pts) { if (q && prev) len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q }
  return len || 1
}

// "y=4"처럼 값이 정해진 가로선 (움직이는 y=k와 구분)
const isFixedLine = (s: string) => /^y=(?:[-+\d./{}]|\\frac|\\sqrt)+$/.test(s.replace(/[$\s]/g, ''))
const bare = (s: string) => s.replace(/\$/g, '').trim()
const isCoord = (s: string) => /^\(.*,.*\)$/.test(bare(s))
const isName = (s: string) => /^[A-Z]'?$/.test(bare(s))

// y^2=4x나 타원을 위아래 두 식(2*sqrt(x), -2*sqrt(x))으로 나눠 그린 한 곡선의 짝인지.
// 두 식의 합이 일정하면(가로축에 대칭이면) 짝으로 본다. 이름을 각각 단 곡선은 서로 다른 곡선이다.
type Drawn = { expr: string; label?: string; f: (x: number) => number; color: string }
function isOtherHalf(a: Omit<Drawn, 'color'>, b: Drawn, xMin: number, xMax: number) {
  if (!/sqrt/.test(a.expr) || !/sqrt/.test(b.expr) || (a.label && b.label && a.label !== b.label)) return false
  const sums: number[] = []
  for (let i = 0; i <= 60; i++) {
    const x = xMin + ((xMax - xMin) * i) / 60
    const s = a.f(x) + b.f(x)
    if (Number.isFinite(s)) sums.push(s)
  }
  return sums.length > 2 && Math.max(...sums) - Math.min(...sums) < 1e-6
}

// 곡선 이름표용 오른쪽 빈 칸 폭(그래프 단위). 필요 없으면 0
const LABEL_SIZE = 40
function rightGutter(g: ChalkGraph, planned: GraphItem[], labels: HTMLDivElement, renderLabel: (text: string) => string): number {
  const curves = planned.filter((it): it is Extract<GraphItem, { kind: 'curve' }> => it.kind === 'curve' && !!it.label)
  if (curves.length < 3) return 0
  const yLo = g.yMin - (g.yMax - g.yMin) * 0.05, yHi = g.yMax + (g.yMax - g.yMin) * 0.05
  const edge = g.xMax - (g.xMax - g.xMin) * 0.04
  const atEdge = curves.filter((c) => {
    let f: (x: number) => number
    try { f = compileExpr(c.expr) } catch { return false }
    const to = Math.min(g.xMax, c.to ?? g.xMax)
    if (to < edge) return false
    const y = f(to)
    return Number.isFinite(y) && y >= yLo && y <= yHi
  })
  if (!atEdge.length) return 0
  // 이름표 폭을 실제로 재 본다(화면에 없으면 글자 수로 어림)
  const W = labels.clientWidth
  let widest = 0
  for (const c of atEdge) {
    let w = 0
    if (W > 0) {
      const d = document.createElement('div')
      d.className = 'chalk-label chalk-chip'
      d.style.cssText = `visibility:hidden;font-size:${((LABEL_SIZE * 0.9) / GW) * 100}cqw`
      d.innerHTML = renderLabel(c.label!)
      labels.appendChild(d)
      w = (d.offsetWidth * GW) / W
      d.remove()
    }
    if (!w) w = c.label!.replace(/\\[a-zA-Z]+|[{}$_^\s]/g, '').length * LABEL_SIZE * 0.5
    widest = Math.max(widest, w)
  }
  return Math.min(widest + 10, GW * 0.34)
}

export function createGraphPanel(
  g: ChalkGraph,
  GH: number,
  els: { canvas: HTMLCanvasElement; labels: HTMLDivElement; title?: HTMLElement | null },
  renderLabel: (text: string) => string,
  tween: Tween,
  // 이 좌표평면에 대본 전체에서 그릴 항목 — 이름표 자리를 처음 정할 때 뒤 단계의 선까지 미리 피한다
  planned: GraphItem[] = [],
): GraphPanel {
  // 이름표가 붙은 곡선이 셋 이상이고 그중 하나가 오른쪽 끝까지 가면, 그 곡선 이름표가 들어갈
  // 빈 칸을 오른쪽에 남기고 좌표평면을 그만큼 좁힌다. 안 그러면 이름표가 반대편으로 밀려나
  // 어느 곡선 이름인지 헷갈린다 (선생님 요청: OMEGA 대수 2강 13번 분홍 로그 식은 그래프 오른쪽에).
  const gutter = rightGutter(g, planned, els.labels, renderLabel)
  const RX = GW - PAD - gutter
  const gx = (x: number) => PAD + ((x - g.xMin) / (g.xMax - g.xMin)) * (RX - PAD)
  const gy = (y: number) => PAD + ((g.yMax - y) / (g.yMax - g.yMin)) * (GH - 2 * PAD)

  // 캔버스에 그릴 도형 목록 — 매 프레임 전부 다시 그린다(그래프 하나에 수십 개라 가볍다)
  let scene: Prim[] = []
  let slider: Extract<Prim, { kind: 'slider' }> | null = null
  let sliderLabel: HTMLDivElement | null = null
  let sliderY = 0
  let curveCount = 0
  const drawnCurves = new Set<string>()
  let drawnFns: Drawn[] = []


  // 곡선을 화면 좌표 점들로 (그릴 때와 이름표 자리 미리 계산할 때 같이 쓴다)
  function curvePoints(item: Extract<GraphItem, { kind: 'curve' }>, f: (x: number) => number) {
    const from = Math.max(g.xMin, item.from ?? g.xMin), to = Math.min(g.xMax, item.to ?? g.xMax)
    const yLo = g.yMin - (g.yMax - g.yMin) * 0.05, yHi = g.yMax + (g.yMax - g.yMin) * 0.05
    const pts: Pt[] = []
    let pen = false, lastX = 0, lastY = 0
    const N = 240
    for (let i = 0; i <= N; i++) {
      const x = from + ((to - from) * i) / N
      const y = f(x)
      if (!Number.isFinite(y) || y < yLo || y > yHi) { if (pen) pts.push(null); pen = false; continue }
      pts.push([gx(x), gy(y)])
      pen = true; lastX = x; lastY = y
    }
    return { pts, lastX, lastY }
  }

  // 대본 전체에서 이 좌표평면에 그려질 선·점 — 이름표는 처음 놓을 때 이것까지 피해서 자리를 고르고,
  // 그 뒤로는 움직이지 않는다(뒤 단계에서 이름표가 옮겨 다니던 문제, 선생님 요청)
  const plannedPts: Array<[number, number]> = []
  const addLine = (a: [number, number], b: [number, number]) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10))
    for (let i = 0; i <= n; i++) plannedPts.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
  }
  for (const it of planned) {
    if (it.kind === 'curve') {
      let f: (x: number) => number
      try { f = compileExpr(it.expr) } catch { continue }
      let prev: Pt = null
      for (const q of curvePoints(it, f).pts) { if (q && prev) addLine(prev, q); prev = q }
    } else if (it.kind === 'segment') addLine([gx(it.x1), gy(it.y1)], [gx(it.x2), gy(it.y2)])
    else if (it.kind === 'slider') addLine([PAD, gy(it.y)], [RX, gy(it.y)])
    else if (it.kind === 'point' && !it.temporary) {
      for (let i = 0; i < 8; i++) plannedPts.push([gx(it.x) + DOT_R * Math.cos((i * Math.PI) / 4), gy(it.y) + DOT_R * Math.sin((i * Math.PI) / 4)])
    }
  }

  function redraw() {
    const c = els.canvas
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.setTransform(c.width / GW, 0, 0, c.height / GH, 0, 0)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // 점은 선에 가리지 않게 맨 위에 그린다
    for (const pr of [...scene.filter((p) => p.kind !== 'dot'), ...scene.filter((p) => p.kind === 'dot')]) {
      if (pr.kind === 'path') {
        ctx.strokeStyle = pr.color
        ctx.lineWidth = pr.width
        ctx.setLineDash(pr.progress >= 1 && pr.dash ? pr.dash : [])
        let budget = pr.progress * pr.total, prev: Pt = null
        ctx.beginPath()
        for (const q of pr.pts) {
          if (!q) { prev = null; continue }
          if (!prev) { ctx.moveTo(q[0], q[1]); prev = q; continue }
          const seg = Math.hypot(q[0] - prev[0], q[1] - prev[1])
          if (seg >= budget) {
            const t = seg ? budget / seg : 1
            ctx.lineTo(prev[0] + (q[0] - prev[0]) * t, prev[1] + (q[1] - prev[1]) * t)
            budget = 0
            break
          }
          ctx.lineTo(q[0], q[1])
          budget -= seg
          prev = q
        }
        ctx.stroke()
      } else if (pr.kind === 'dot') {
        ctx.fillStyle = pr.color
        ctx.beginPath()
        ctx.arc(pr.x, pr.y, Math.max(0, pr.r), 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.globalAlpha = pr.alpha
        ctx.strokeStyle = pr.color
        ctx.lineWidth = 5
        ctx.setLineDash([])
        ctx.beginPath()
        ctx.moveTo(PAD - 20, pr.y)
        ctx.lineTo(RX + 20, pr.y)
        ctx.stroke()
        ctx.globalAlpha = 1
      }
    }
  }

  // ── 이름표 자리 ──────────────────────────────────────────────
  // 이름표는 화면 px로 재고, 그래프 좌표와는 k배 관계다. 세로로는 글자 높이의 80%가 기준점 위로 간다.
  const box = (e: HTMLElement) => {
    const w = e.offsetWidth, h = e.offsetHeight
    const left = e.offsetLeft - (e.dataset.anchor === 'end' ? w : 0)
    const top = e.offsetTop - 0.8 * h
    return { left, top, right: left + w, bottom: top + h, w, h }
  }
  // 이름표 d를 (l, t)에 놓았을 때 다른 이름표와 겹치는 넓이 비율, 선·점을 가리는 정도를 재는 도구
  const measurer = (d: HTMLDivElement) => {
    const W = els.labels.clientWidth, H = els.labels.clientHeight
    if (!W || !H) return null
    const { w, h } = box(d)
    const k = GW / W
    const others = (Array.from(els.labels.children) as HTMLElement[]).filter((c) => c !== d && !c.dataset.slider).map(box)
    // 축·점선처럼 끝점만 있는 선도 가리는지 알 수 있게 10단위로 잘게 찍는다
    const linePts: Array<[number, number]> = [...plannedPts]
    for (const pr of scene) {
      if (pr.kind === 'path') {
        let prev: Pt = null
        for (const q of pr.pts) {
          if (q && prev) {
            const n = Math.max(1, Math.ceil(Math.hypot(q[0] - prev[0], q[1] - prev[1]) / 10))
            for (let i = 1; i <= n; i++) linePts.push([prev[0] + ((q[0] - prev[0]) * i) / n, prev[1] + ((q[1] - prev[1]) * i) / n])
          }
          prev = q
        }
      } else if (pr.kind === 'dot') {
        for (let i = 0; i < 8; i++) linePts.push([pr.x + DOT_R * Math.cos((i * Math.PI) / 4), pr.y + DOT_R * Math.sin((i * Math.PI) / 4)])
      } else {
        for (let x = PAD; x <= RX; x += 10) linePts.push([x, pr.y])
      }
    }
    return {
      W, H, w, h, k,
      fits: (l: number, t: number) => l >= 0 && t >= 0 && l + w <= W && t + h <= H,
      overlap: (l: number, t: number) => {
        let area = 0
        for (const o of others) {
          const ox = Math.min(l + w, o.right) - Math.max(l, o.left)
          const oy = Math.min(t + h, o.bottom) - Math.max(t, o.top)
          // 작은 글자(축의 x, y, O나 점 이름)를 통째로 덮어도 비싸게: 가려진 쪽 비율도 더한다
          if (ox > 0 && oy > 0) area += ox * oy * (1 + (w * h) / Math.max(1, o.w * o.h))
        }
        return area / (w * h)
      },
      covers: (l: number, t: number) => {
        // 이름표 안을 지나는 선은 3점씩, 이름표 둘레 여유(그래프 12단위) 안의 선은 0.1점씩 센다
        // (선을 가리는 걸 더 비싸게: OMEGA 대수 2강 42번 y=f(x) 이름표가 노란 곡선을 덮음, 선생님이 거듭 지적)
        let n = 0
        const x1 = l * k, x2 = (l + w) * k, y1 = t * k, y2 = (t + h) * k, pad = 12
        for (const [px, py] of linePts) {
          if (px > x1 && px < x2 && py > y1 && py < y2) n += 3
          else if (px > x1 - pad && px < x2 + pad && py > y1 - pad && py < y2 + pad) n += 0.1
        }
        return n
      },
    }
  }

  // 곡선·선분 이름표: 원래 자리 주변 후보(위아래 ±3줄, 좌우 ±1칸)를 모두 재 보고
  // 겹침 + 선을 가리는 정도 + 멀어진 정도가 가장 작은 곳에 둔다.
  const avoid = (d: HTMLDivElement) => {
    const m = measurer(d)
    if (!m) return
    const { W, H, w, h } = m
    const base = box(d)
    let best = { dx: 0, dy: 0, cost: Infinity }
    for (const sy of [0, 1, -1, 2, -2, 3, -3]) {
      for (const sx of [0, -0.5, 0.5, -1, 1]) {
        const dx = sx * w, dy = sy * h * 1.05
        const l = base.left + dx, t = base.top + dy
        if (!m.fits(l, t)) continue
        const cost = m.overlap(l, t) * 100 + m.covers(l, t) * 2 + Math.abs(sy) * 0.8 + Math.abs(sx) * 0.6
        if (cost < best.cost) best = { dx, dy, cost }
      }
    }
    if (best.cost === Infinity) {
      // 어느 후보도 칸 안에 안 들어가면 안쪽으로 당기기만 한다
      best = { dx: base.left < 0 ? -base.left : base.right > W ? W - base.right : 0, dy: base.top < 0 ? -base.top : base.bottom > H ? H - base.bottom : 0, cost: 0 }
    }
    d.style.left = `${((d.offsetLeft + best.dx) / W) * 100}%`
    d.style.top = `${((d.offsetTop + best.dy) / H) * 100}%`
  }

  // 여러 자리 중 겹침·가림이 가장 적은 곳에 둔다. 앞에 있는 자리일수록 우선. 칸 안에 드는 자리가 없으면 null
  type Measurer = NonNullable<ReturnType<typeof measurer>>
  // 자리마다 세 번째 값이 있으면 그 값을 순서 대신 추가 비용으로 쓴다(멀리 떨어진 빈자리용)
  const placeAtBest = (d: HTMLDivElement, m: Measurer, spots: Array<[number, number] | [number, number, number]>) => {
    let best: { l: number; t: number; cost: number; overlap: number } | null = null
    for (const [i, [l, t, extra]] of spots.entries()) {
      if (!m.fits(l, t)) continue
      const overlap = m.overlap(l, t)
      const cost = overlap * 100 + m.covers(l, t) * 2 + (extra ?? i * 0.2)
      if (!best || cost < best.cost) best = { l, t, cost, overlap }
    }
    if (!best) return null
    d.style.left = `${(best.l / m.W) * 100}%`
    d.style.top = `${((best.t + 0.8 * m.h) / m.H) * 100}%`
    return best
  }

  // 선분 이름표: 선분에 붙은 자리에서만 고른다. y=4 이름표가 다른 선 쪽으로 밀려나면 잘못 읽힌다.
  const placeBySegment = (d: HTMLDivElement, a: [number, number], b: [number, number]) => {
    const m = measurer(d)
    if (!m) return
    const { w, h, k } = m
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len
    const off = 6 / k + (Math.abs(nx) * w + Math.abs(ny) * h) / 2
    const spots: Array<[number, number]> = []
    for (const f of [0.5, 0.88, 0.12, 0.7, 0.3]) {
      const cx = (a[0] + (b[0] - a[0]) * f) / k, cy = (a[1] + (b[1] - a[1]) * f) / k
      for (const s of [-1, 1]) spots.push([cx + s * nx * off - w / 2, cy + s * ny * off - h / 2])
    }
    if (!placeAtBest(d, m, spots)) avoid(d)
  }

  // 곡선·직선 이름표: 선 위 여러 지점의 바로 오른쪽을 먼저, 그다음 왼쪽을 본다(선생님 요청: 직선 오른쪽에).
  // 선에서 떨어진 곳으로 밀려나 다른 선·축을 가리던 문제를 막는다.
  const placeByCurve = (d: HTMLDivElement, pts: Pt[]) => {
    const m = measurer(d)
    if (!m) return 0
    const { w, h, k } = m
    const vis = pts.filter((q): q is [number, number] => !!q)
    if (!vis.length) return 0
    const gap = 14 / k
    const at = (f: number) => vis[Math.min(vis.length - 1, Math.round((vis.length - 1) * f))]
    const fracs = [0.85, 0.7, 0.92, 0.55, 0.4, 0.25, 0.1]
    const spots: Array<[number, number]> = []
    // 오른쪽 빈 칸을 남긴 그래프면, 오른쪽 끝에 닿은 곡선은 끝점 바로 오른쪽(빈 칸)을 가장 먼저 본다
    const end = vis[vis.length - 1]
    if (gutter > 0 && end[0] >= RX - 30) spots.push([end[0] / k + gap, end[1] / k - h / 2], [end[0] / k + gap, end[1] / k], [end[0] / k + gap, end[1] / k - h])
    for (const f of fracs) { const [x, y] = at(f); spots.push([x / k + gap, y / k - h / 2]) }
    for (const f of fracs) { const [x, y] = at(f); spots.push([x / k - w / 2, y / k - gap - h]) }
    for (const f of fracs) { const [x, y] = at(f); spots.push([x / k - gap - w, y / k - h / 2]) }
    for (const f of fracs) { const [x, y] = at(f); spots.push([x / k - w / 2, y / k + gap]) }
    // 곡선 끝이 칸 가장자리에 붙어 있으면 위 자리들이 칸 밖으로 나가 버려 먼 빈자리로 밀려난다
    // (OMEGA 대수 2강 13번: 오른쪽 분홍 로그함수 이름표가 왼쪽 위로 감). 칸 안으로 당긴 자리도 후보로 넣는다.
    const inside = ([l, t]: [number, number]): [number, number] => [Math.min(Math.max(l, 0), m.W - w), Math.min(Math.max(t, 0), m.H - h)]
    for (const sp of spots.slice()) { const c = inside(sp); if (c[0] !== sp[0] || c[1] !== sp[1]) spots.push(c) }
    // 곡선 가까이가 모두 붐비면 칸 전체의 빈자리도 본다. 곡선에서 멀수록 비싸게(어느 곡선 이름인지 헷갈리지 않게)
    const spots3: Array<[number, number] | [number, number, number]> = spots.map(([l, t], i) => [l, t, i * 0.2])
    const step = 20 / k
    for (let t = 0; t + h <= m.H; t += step) {
      for (let l = 0; l + w <= m.W; l += step) {
        const cx = (l + w / 2) * k, cy = (t + h / 2) * k
        let dist = Infinity
        for (const [x, y] of vis) dist = Math.min(dist, Math.hypot(x - cx, y - cy))
        spots3.push([l, t, 6 + dist / 5])
      }
    }
    const best = placeAtBest(d, m, spots3)
    if (!best) { avoid(d); return Infinity }
    return best.cost
  }


  // 점 이름표: 점 바로 옆 여덟 자리 중에서만 고른다. 멀리 밀려나면 어느 점의 이름인지 알 수 없다.
  // 다른 이름표와 겹치지 않는 자리가 없으면 false.
  const placeByDot = (d: HTMLDivElement, px: number, py: number) => {
    const m = measurer(d)
    if (!m) return true
    const { w, h, k } = m
    const x = px / k, y = py / k, gap = (DOT_R + 5) / k
    const ring = (g2: number) => [
      [x + g2, y + g2 * 0.4], [x + g2, y - g2 * 0.4 - h], [x - g2 - w, y + g2 * 0.4], [x - g2 - w, y - g2 * 0.4 - h],
      [x - w / 2, y + g2], [x - w / 2, y - g2 - h], [x + g2, y - h / 2], [x - g2 - w, y - h / 2],
    ] as Array<[number, number]>
    // 바로 옆 자리가 모두 선·이름표를 가리면 한 칸 더 떨어진 자리도 본다(조금 비싸게).
    // OMEGA 대수 2강 42번: 점 C 이름표가 선분 BC를 덮음
    const spots: Array<[number, number, number]> = [
      ...ring(gap).map(([l, t], i): [number, number, number] => [l, t, i * 0.2]),
      ...ring(gap * 2.2).map(([l, t], i): [number, number, number] => [l, t, 3 + i * 0.2]),
    ]
    const best = placeAtBest(d, m, spots)
    return !!best && best.overlap < 0.1
  }

  // (x, y) = 글자 기준선 왼쪽(anchor 'end'면 오른쪽) — 그래프 좌표. 크기도 그래프 단위(폭 700 기준).
  const label = (
    text: string, x: number, y: number, color: string, size = 42,
    opts: { anchor?: 'start' | 'end'; temp?: boolean; slider?: boolean; plain?: boolean; placed?: boolean } = {},
  ) => {
    // 대본이 같은 이름표를 다시 달면(같은 곡선을 다음 단계에서 또 그리는 경우) 한 번만 보이게
    if (!opts.slider && !opts.temp && Array.from(els.labels.children).some((c) => (c as HTMLElement).dataset.text === text)) return null
    const d = document.createElement('div')
    d.dataset.text = text
    // 축 글자(x, y, O)를 뺀 이름표는 칠판색 바탕을 깔아 곡선 위에서도 읽히게
    d.className = opts.plain ? 'chalk-label' : 'chalk-label chalk-chip'
    if (opts.temp) d.dataset.temp = '1'
    d.style.color = color
    // 그래프 글자는 풀이 글자보다 조금 작게 (선생님 요청, 2026-12-22)
    d.style.fontSize = `${((size * 0.9) / GW) * 100}cqw`
    d.style.left = `${(x / GW) * 100}%`
    d.style.top = `${(y / GH) * 100}%`
    d.style.transform = `translate(${opts.anchor === 'end' ? '-100%' : '0'}, -80%)`
    if (opts.anchor === 'end') d.dataset.anchor = 'end'
    if (opts.slider) d.dataset.slider = '1'
    d.innerHTML = renderLabel(text)
    els.labels.appendChild(d)
    if (!opts.slider && !opts.placed) avoid(d)
    return d
  }

  function dotLabel(text: string, px: number, py: number, color: string, temp: boolean) {
    const at = `${Math.round(px)},${Math.round(py)}`
    const same = (Array.from(els.labels.children) as HTMLDivElement[]).find((c) => c.dataset.at === at)
    if (same) {
      // 같은 점에 이름 "A"와 좌표 "(3, -1)"을 따로 달면 "A(3, -1)" 하나로 합친다. 그 밖의 중복은 버린다
      const old = same.dataset.text ?? ''
      const name = isName(old) ? old : isName(text) ? text : null
      const coord = isCoord(old) ? old : isCoord(text) ? text : null
      if (!name || !coord) return
      const before = { html: same.innerHTML, left: same.style.left, top: same.style.top }
      same.innerHTML = renderLabel(bare(name) + bare(coord))
      if (placeByDot(same, px, py)) same.dataset.text = bare(name) + bare(coord)
      else { same.innerHTML = before.html; same.style.left = before.left; same.style.top = before.top }
      return
    }
    if (!temp && isCoord(text)) {
      const count = (Array.from(els.labels.children) as HTMLElement[]).filter((c) => c.dataset.at && !c.dataset.temp && /\)\$?$/.test(c.dataset.text ?? '')).length
      if (count >= MAX_COORD_LABELS) return
    }
    const d = label(text, px, py, color, 40, { temp, placed: true })
    if (!d) return
    d.dataset.at = at
    // 들어갈 자리가 없는 좌표는 생략하고 점만 남긴다. 이름(A, B)은 풀이에서 부르므로 겹치더라도 남긴다
    if (!placeByDot(d, px, py) && isCoord(text)) d.remove()
  }

  // ── 그리기 ──────────────────────────────────────────────────
  async function drawPath(pts: Pt[], color: string, width: number, dash: number[] | null, inst: boolean, tok: number) {
    const pr: Prim = { kind: 'path', pts, color, width, dash, progress: 0, total: pathLength(pts) }
    scene.push(pr)
    await tween(inst ? 0 : Math.min(2200, 300 + pr.total * 1.4), (q) => { pr.progress = q; redraw() }, tok)
    pr.progress = 1
    redraw()
  }

  async function act(item: GraphItem, tok: number, inst: boolean) {
    const col = (c: ChalkColor | undefined, d: ChalkColor) => COLOR[c ?? d]
    switch (item.kind) {
      case 'axes': {
        if (els.title) els.title.style.opacity = '1'
        const x0 = g.xMin <= 0 && g.xMax >= 0 ? gx(0) : gx(g.xMin)
        const y0 = g.yMin <= 0 && g.yMax >= 0 ? gy(0) : gy(g.yMin)
        const L = PAD - 20, R = RX + 20, T = PAD - 20, B = GH - PAD + 20
        await drawPath([[L, y0], [R, y0], null, [R - 14, y0 - 8], [R, y0], [R - 14, y0 + 8]], COLOR.white, 4, null, inst, tok)
        await drawPath([[x0, B], [x0, T], null, [x0 - 8, T + 14], [x0, T], [x0 + 8, T + 14]], COLOR.white, 4, null, inst, tok)
        label('x', R - 24, y0 + 44, COLOR.white, 44, { plain: true, placed: true })
        label('y', x0 + 14, T + 20, COLOR.white, 44, { plain: true, placed: true })
        if (g.xMin <= 0 && g.xMax >= 0 && g.yMin <= 0 && g.yMax >= 0) label('O', x0 - 34, y0 + 40, COLOR.white, 38, { plain: true, placed: true })
        return
      }
      case 'curve': {
        let f: (x: number) => number
        try { f = compileExpr(item.expr) } catch { return }
        // 같은 곡선을 다시 그리라는 지시는 건너뛴다(겹쳐 그려지고 이름표가 두 번 생기던 문제)
        const curveKey = `${item.expr.replace(/\s/g, '')}|${item.from ?? ''}|${item.to ?? ''}`
        if (drawnCurves.has(curveKey)) return
        drawnCurves.add(curveKey)
        const { pts, lastX, lastY } = curvePoints(item, f)
        if (!pts.some(Boolean)) return
        // 색을 안 정한 곡선이 여러 개면 서로 구분되게 돌아가며 칠한다
        const me = { expr: item.expr, label: item.label, f }
        const half = drawnFns.find((d) => isOtherHalf(me, d, g.xMin, g.xMax))
        // 대본이 정한 색이 이미 다른 곡선 색이면 안 쓴 색으로 바꾼다 (분홍 로그함수와 분홍 직선이 헷갈리던 문제)
        const picked = item.color ? COLOR[item.color] : null
        // 색을 안 정한 곡선도 이미 쓴 색은 피한다 (OMEGA 대수 2강 42번: 곡선 네 개 중 두 개가 같은 분홍으로 칠해짐)
        const taken = !picked || drawnFns.some((d) => d.color === picked)
        const free = !half && taken ? [...CURVE_COLORS, COLOR.yellow].find((c) => !drawnFns.some((d) => d.color === c)) : undefined
        const curveColor = half ? half.color : free ?? picked ?? CURVE_COLORS[curveCount++ % CURVE_COLORS.length]
        drawnFns.push({ ...me, color: curveColor })
        await drawPath(pts, curveColor, 7, null, inst, tok)
        if (item.label) {
          const d = label(item.label, Math.min(gx(lastX), GW - 10), Math.max(gy(lastY) - 10, 70), curveColor, 40, { placed: true })
          if (d) {
            // 곡선 옆이 모두 붐벼 다른 선·축·이름표를 가리면 글자를 80%로 줄여 한 번 더 본다
            // (OMEGA 대수 2강 13번: 흰 이름표가 y축 끝과 y 글자, 직선 윗부분을 가림)
            const cost = placeByCurve(d, pts)
            if (cost > 12) {
              const saved = { left: d.style.left, top: d.style.top, font: d.style.fontSize }
              d.style.fontSize = `${((LABEL_SIZE * 0.9 * 0.8) / GW) * 100}cqw`
              if (placeByCurve(d, pts) >= cost) Object.assign(d.style, { left: saved.left, top: saved.top, fontSize: saved.font })
            }
          }
        }
        return
      }
      case 'point': {
        const x = gx(item.x), y = gy(item.y), color = col(item.color, 'pink')
        const pr: Prim = { kind: 'dot', x, y, r: 0, color, temp: !!item.temporary }
        scene.push(pr)
        await tween(inst ? 0 : 300, (q) => { pr.r = DOT_R * q; redraw() }, tok)
        pr.r = DOT_R
        redraw()
        if (item.label) dotLabel(item.label, x, y, color, !!item.temporary)
        return
      }
      case 'segment': {
        // 이름표가 붙은 직선(y=-2x+k 등)이 이미 그린 곡선과 같은 색이면 안 쓴 색으로 바꾼다
        // (선생님 요청, OMEGA 대수 2강 13번: 분홍 로그함수와 분홍 직선이 헷갈림). 이름 없는 보조 선분은 그대로
        let segColor = col(item.color, 'pink')
        if (item.label && drawnFns.some((d) => d.color === segColor)) {
          const free = [COLOR.yellow, ...CURVE_COLORS].find((c) => !drawnFns.some((d) => d.color === c))
          if (free) segColor = free
        }
        if (item.label) drawnFns.push({ expr: `segment:${item.label}`, label: item.label, f: () => NaN, color: segColor })
        await drawPath([[gx(item.x1), gy(item.y1)], [gx(item.x2), gy(item.y2)]], segColor, 4, item.dashed ? [16, 12] : null, inst, tok)
        if (item.label) {
          const a: [number, number] = [gx(item.x1), gy(item.y1)], b: [number, number] = [gx(item.x2), gy(item.y2)]
          const d = label(item.label, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, segColor, 38, { placed: true })
          if (d) placeBySegment(d, a, b)
        }
        return
      }
      case 'slider': {
        // y=4, y=-8처럼 값이 정해진 선을 slider로 지시하면, 앞 선을 옮기지 않고 선을 하나씩 따로 긋는다
        // (옮기면 -8 자리에 "y=4" 이름표가 붙은 채 남는다)
        if (item.label && isFixedLine(item.label)) {
          const key = `line|${item.y}`
          if (drawnCurves.has(key)) return
          drawnCurves.add(key)
          return act({ kind: 'segment', x1: g.xMin, y1: item.y, x2: g.xMax, y2: item.y, label: item.label, color: item.color ?? 'yellow' }, tok, inst)
        }
        scene = scene.filter((pr) => !(pr.kind === 'dot' && pr.temp))
        els.labels.querySelectorAll('[data-temp]').forEach((e) => e.remove())
        const color = col(item.color, 'yellow')
        if (!slider) {
          const sl: Extract<Prim, { kind: 'slider' }> = { kind: 'slider', y: gy(item.y), color, alpha: 0 }
          slider = sl
          scene.push(sl)
          sliderLabel = label(item.label ?? 'y = k', PAD - 10, gy(item.y) - 14, color, 40, { slider: true })
          sliderY = item.y
          const l = sliderLabel
          if (l && !inst) l.style.opacity = '0'
          await tween(inst ? 0 : 500, (q) => { sl.alpha = q; if (l) l.style.opacity = String(q); redraw() }, tok)
          sl.alpha = 1
          if (l) l.style.opacity = '1'
          redraw()
          return
        }
        const from = sliderY, sl = slider, l = sliderLabel
        sliderY = item.y
        if (l && item.label && item.label !== l.dataset.text) { l.dataset.text = item.label; l.innerHTML = renderLabel(item.label) }
        await tween(inst ? 0 : 1300, (q) => {
          const e = q < 0.5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2
          const yy = gy(from + (item.y - from) * e)
          sl.y = yy
          if (l) l.style.top = `${((yy - 14) / GH) * 100}%`
          redraw()
        }, tok)
        return
      }
    }
  }

  function reset() {
    scene = []
    redraw()
    els.labels.innerHTML = ''
    if (els.title) els.title.style.opacity = '0'
    slider = null
    sliderLabel = null
    curveCount = 0
    drawnCurves.clear()
    drawnFns = []
  }

  return { redraw, reset, act }
}
