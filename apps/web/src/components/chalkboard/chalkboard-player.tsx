'use client'

// 칠판 해설 영상 플레이어 — 판서 대본(ChalkScript)과 단계별 음성 mp3를 받아, 칠판 위에
// 분필 글씨가 써지고 그래프가 그려지는 애니메이션을 음성에 맞춰 재생한다. MP4가 아니라
// 브라우저에서 바로 그리므로 수식이 정확하고 용량이 작다. 애니메이션은 React 상태가 아니라
// DOM을 직접 다루는 작은 엔진으로 돌린다(프레임마다 리렌더하지 않기 위해).
import 'katex/dist/katex.min.css'
import katex from 'katex'
import { Do_Hyeon } from 'next/font/google'
import { useCallback, useEffect, useRef, useState } from 'react'
import { compileExpr } from '@/lib/chalk/math-expr'
import { autoMath, koreanizeLabel } from '@/lib/chalk/auto-math'
import type { ChalkScript, ChalkItem, ChalkColor } from '@/lib/chalk/script'

const chalkFont = Do_Hyeon({ weight: '400', subsets: ['latin'], display: 'swap' })

// 글씨가 흐릿하다는 피드백으로 밝고 또렷한 색으로 (2026-12)
const COLOR: Record<ChalkColor, string> = { white: '#fdfbf5', yellow: '#ffe16b', pink: '#ffb4c8', blue: '#b3e5ff' }
const SVG_NS = 'http://www.w3.org/2000/svg'
const CURVE_COLORS = [COLOR.blue, COLOR.pink, COLOR.white]
// 그래프 SVG 좌표계 (오른쪽 정사각형 패널). 이름표는 SVG 위에 겹친 HTML로 그려 KaTeX 수식이 되게 한다.
const GW = 700, GH = 700, PAD = 46
const HANGUL = /[\u3131-\uD79D]/

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// 그래프 이름표: "y^2=12x" 같은 식은 통째로 수식으로, 한글이 섞이면 "$...$" 구간만 수식으로
function renderLabel(raw: string): string {
  const label = koreanizeLabel(raw)
  if (label.includes('$') || HANGUL.test(label)) return renderLine(label)
  return katex.renderToString(label, { throwOnError: false, output: 'html' })
}

// "$...$" 구간은 KaTeX, 나머지는 분필 글씨
function renderLine(text: string): string {
  return autoMath(text)
    .split(/(\$[^$]+\$)/g)
    .map((part) => {
      if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
        return katex.renderToString(part.slice(1, -1), { throwOnError: false, output: 'html' })
      }
      return escapeHtml(part)
    })
    .join('')
}

type Engine = {
  play: () => void
  pause: () => void
  jump: (n: number) => void
  destroy: () => void
}

function createEngine(
  script: ChalkScript,
  audioUrls: string[],
  els: { problem: HTMLDivElement; text: HTMLDivElement; svg: SVGSVGElement | null; labels: HTMLDivElement | null },
  onState: (s: { playing: boolean; step: number; done: boolean }) => void,
): Engine {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const g = script.graph
  const gx = (x: number) => (g ? PAD + ((x - g.xMin) / (g.xMax - g.xMin)) * (GW - 2 * PAD) : 0)
  const gy = (y: number) => (g ? PAD + ((g.yMax - y) / (g.yMax - g.yMin)) * (GH - 2 * PAD) : 0)
  const svgLayer = els.svg?.querySelector('g[data-layer]') as SVGGElement | null

  let cur = 0
  let run = 0
  let playing = false
  let stoppers: Array<() => void> = []
  let slider: SVGGElement | null = null
  let sliderLabel: HTMLDivElement | null = null
  let curveCount = 0
  let sliderY = 0
  const audio = new Audio()
  audio.preload = 'auto'

  const sleep = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); stoppers.push(() => { clearTimeout(t); r() }) })
  const tween = (ms: number, fn: (p: number) => void, tok: number) =>
    new Promise<void>((res) => {
      if (!ms || reduce) { fn(1); return res() }
      const t0 = performance.now()
      const f = (now: number) => {
        if (tok !== run) { fn(1); return res() }
        const p = Math.min(1, (now - t0) / ms)
        fn(p)
        if (p < 1) requestAnimationFrame(f); else res()
      }
      requestAnimationFrame(f)
    })
  const svgEl = (name: string, attrs: Record<string, string | number>, parent?: Element | null) => {
    const e = document.createElementNS(SVG_NS, name)
    for (const k in attrs) e.setAttribute(k, String(attrs[k]))
    parent?.appendChild(e)
    return e
  }
  // (x, y) = 글자 기준선 왼쪽(anchor 'end'면 오른쪽) — SVG 좌표. 크기도 SVG 단위(그래프 폭 700 기준).
  // 이름표끼리(축의 x, y, O 포함) 겹치면 아래(바닥 근처면 위)로 한 줄씩 비켜 놓는다
  const box = (e: HTMLDivElement) => {
    const w = e.offsetWidth, h = e.offsetHeight
    const left = e.offsetLeft - (e.dataset.anchor === 'end' ? w : 0)
    const top = e.offsetTop - 0.8 * h
    return { left, top, right: left + w, bottom: top + h, h }
  }
  const avoid = (d: HTMLDivElement) => {
    const host = els.labels!
    const H = host.clientHeight
    if (!H) return
    const others = Array.from(host.children).filter((c) => c !== d && !(c as HTMLElement).dataset.slider) as HTMLDivElement[]
    for (let i = 0; i < 6; i++) {
      const a = box(d)
      const hit = others.some((o) => {
        const b = box(o)
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      })
      if (!hit) break
      const dir = a.bottom + a.h * 1.1 > H ? -1 : 1
      d.style.top = `${((d.offsetTop + dir * a.h * 1.05) / H) * 100}%`
    }
    // 그래프 칸 밖으로 잘리지 않게 좌우를 안쪽으로 당긴다
    const W = host.clientWidth
    const a = box(d)
    if (a.left < 0) d.style.left = `${((d.offsetLeft - a.left) / W) * 100}%`
    else if (a.right > W) d.style.left = `${((d.offsetLeft - (a.right - W)) / W) * 100}%`
  }
  const label = (text: string, x: number, y: number, color: string, size = 42, opts: { anchor?: 'start' | 'end'; temp?: boolean; slider?: boolean } = {}) => {
    if (!els.labels) return null
    const d = document.createElement('div')
    d.className = 'chalk-label'
    if (opts.temp) d.dataset.temp = '1'
    d.style.color = color
    // 그래프 칸이 예전보다 작아져 이름표는 조금 키운다
    d.style.fontSize = `${((size * 1.3) / GW) * 100}cqw`
    d.style.left = `${(x / GW) * 100}%`
    d.style.top = `${(y / GH) * 100}%`
    d.style.transform = `translate(${opts.anchor === 'end' ? '-100%' : '0'}, -80%)`
    if (opts.anchor === 'end') d.dataset.anchor = 'end'
    if (opts.slider) d.dataset.slider = '1'
    d.innerHTML = renderLabel(text)
    els.labels.appendChild(d)
    if (!opts.slider) avoid(d)
    return d
  }

  async function writeHtml(container: HTMLElement, html: string, cls: string, color: string, inst: boolean, tok: number) {
    const div = document.createElement('div')
    div.className = cls
    div.style.color = color
    div.innerHTML = html
    container.appendChild(div)
    // 넘치면 판서 영역을 지우고 이 줄부터 다시 쓴다
    if (container === els.text && container.scrollHeight > container.clientHeight + 2 && container.children.length > 1) {
      while (container.firstChild !== div) container.removeChild(container.firstChild!)
    }
    const len = div.textContent?.length ?? 10
    div.style.clipPath = 'inset(-20% 100% -20% 0)'
    await tween(inst ? 0 : Math.max(450, len * 55), (p) => { div.style.clipPath = `inset(-20% ${(1 - p) * 100}% -20% 0)` }, tok)
    div.style.clipPath = ''
    if (!inst) await sleep(200)
  }

  async function drawPath(d: string, color: string, width: number, dash: string | null, inst: boolean, tok: number) {
    const p = svgEl('path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svgLayer) as SVGPathElement
    const len = p.getTotalLength() || 1
    p.style.strokeDasharray = String(len)
    p.style.strokeDashoffset = String(len)
    await tween(inst ? 0 : Math.min(2200, 300 + len * 1.4), (q) => { p.style.strokeDashoffset = String(len * (1 - q)) }, tok)
    p.style.strokeDasharray = dash ?? 'none'
    p.style.strokeDashoffset = '0'
  }

  async function dot(x: number, y: number, color: string, text: string | undefined, temporary: boolean, inst: boolean, tok: number) {
    const grp = svgEl('g', temporary ? { 'data-temp': '1' } : {}, svgLayer)
    const c = svgEl('circle', { cx: gx(x), cy: gy(y), r: 0, fill: color }, grp)
    await tween(inst ? 0 : 300, (q) => c.setAttribute('r', String(11 * q)), tok)
    if (text) {
      const right = gx(x) < GW - 220
      label(text, gx(x) + (right ? 16 : -16), gy(y) + (gy(y) < GH - 60 ? 46 : -16), color, 40, { anchor: right ? 'start' : 'end', temp: temporary })
    }
  }

  async function act(item: ChalkItem, tok: number, inst: boolean) {
    const col = (c?: ChalkColor, d: ChalkColor = 'white') => COLOR[c ?? d]
    switch (item.kind) {
      case 'text': {
        const cls = `chalk-line chalk-${item.size ?? 'normal'}${item.indent ? ' chalk-indent' : ''}`
        return writeHtml(els.text, renderLine(item.text), cls, col(item.color), inst, tok)
      }
      case 'answer':
        return writeHtml(els.text, renderLine(item.text), 'chalk-line chalk-big chalk-answer', COLOR.yellow, inst, tok)
      case 'clear':
        els.text.innerHTML = ''
        return
    }
    if (!g || !svgLayer) return
    switch (item.kind) {
      case 'axes': {
        const x0 = g.xMin <= 0 && g.xMax >= 0 ? gx(0) : gx(g.xMin)
        const y0 = g.yMin <= 0 && g.yMax >= 0 ? gy(0) : gy(g.yMin)
        const L = PAD - 20, R = GW - PAD + 20, T = PAD - 20, B = GH - PAD + 20
        await drawPath(`M${L},${y0} L${R},${y0} M${R - 14},${y0 - 8} L${R},${y0} L${R - 14},${y0 + 8}`, COLOR.white, 4, null, inst, tok)
        await drawPath(`M${x0},${B} L${x0},${T} M${x0 - 8},${T + 14} L${x0},${T} L${x0 + 8},${T + 14}`, COLOR.white, 4, null, inst, tok)
        label('x', R - 24, y0 + 44, COLOR.white, 44)
        label('y', x0 + 14, T + 20, COLOR.white, 44)
        if (g.xMin <= 0 && g.xMax >= 0 && g.yMin <= 0 && g.yMax >= 0) label('O', x0 - 34, y0 + 40, COLOR.white, 38)
        return
      }
      case 'curve': {
        let f: (x: number) => number
        try { f = compileExpr(item.expr) } catch { return }
        const from = Math.max(g.xMin, item.from ?? g.xMin), to = Math.min(g.xMax, item.to ?? g.xMax)
        const yLo = g.yMin - (g.yMax - g.yMin) * 0.05, yHi = g.yMax + (g.yMax - g.yMin) * 0.05
        let d = '', pen = false, lastX = 0, lastY = 0
        const N = 240
        for (let i = 0; i <= N; i++) {
          const x = from + ((to - from) * i) / N
          const y = f(x)
          if (!Number.isFinite(y) || y < yLo || y > yHi) { pen = false; continue }
          d += `${pen ? 'L' : 'M'}${gx(x).toFixed(1)},${gy(y).toFixed(1)} `
          pen = true; lastX = x; lastY = y
        }
        if (!d) return
        // 색을 안 정한 곡선이 여러 개면 서로 구분되게 돌아가며 칠한다
        const curveColor = item.color ? COLOR[item.color] : CURVE_COLORS[curveCount++ % CURVE_COLORS.length]
        await drawPath(d, curveColor, 7, null, inst, tok)
        if (item.label) {
          label(item.label, Math.min(gx(lastX), GW - 10), Math.max(gy(lastY) - 10, 70), curveColor, 40, { anchor: 'end' })
        }
        return
      }
      case 'point':
        return dot(item.x, item.y, col(item.color, 'pink'), item.label, !!item.temporary, inst, tok)
      case 'segment': {
        await drawPath(`M${gx(item.x1)},${gy(item.y1)} L${gx(item.x2)},${gy(item.y2)}`, col(item.color, 'pink'), 4, item.dashed ? '16 12' : null, inst, tok)
        if (item.label) label(item.label, (gx(item.x1) + gx(item.x2)) / 2 + 10, (gy(item.y1) + gy(item.y2)) / 2 - 10, col(item.color, 'pink'), 38)
        return
      }
      case 'slider': {
        svgLayer.querySelectorAll('[data-temp]').forEach((e) => e.remove())
        els.labels?.querySelectorAll('[data-temp]').forEach((e) => e.remove())
        const color = col(item.color, 'yellow')
        if (!slider) {
          slider = svgEl('g', {}, svgLayer) as SVGGElement
          svgEl('line', { x1: PAD - 20, x2: GW - PAD + 20, y1: 0, y2: 0, stroke: color, 'stroke-width': 5 }, slider)
          sliderLabel = label(item.label ?? 'y = k', PAD - 10, gy(item.y) - 14, color, 40, { slider: true })
          sliderY = item.y
          slider.setAttribute('transform', `translate(0 ${gy(item.y)})`)
          if (!inst) {
            const s = slider, l = sliderLabel
            s.style.opacity = '0'
            if (l) l.style.opacity = '0'
            await tween(500, (q) => { s.style.opacity = String(q); if (l) l.style.opacity = String(q) }, tok)
          }
          return
        }
        const from = sliderY, s = slider, l = sliderLabel
        sliderY = item.y
        await tween(inst ? 0 : 1300, (q) => {
          const e = q < 0.5 ? 2 * q * q : 1 - (-2 * q + 2) ** 2 / 2
          const yy = gy(from + (item.y - from) * e)
          s.setAttribute('transform', `translate(0 ${yy})`)
          if (l) l.style.top = `${((yy - 14) / GH) * 100}%`
        }, tok)
        return
      }
    }
  }

  async function seq(items: ChalkItem[], tok: number, inst: boolean) {
    for (const it of items) {
      if (tok !== run) return
      await act(it, tok, inst)
    }
  }

  function speak(i: number) {
    const step = script.steps[i]
    const fallbackMs = Math.max(2500, step.narration.length * 120)
    const url = audioUrls[i]
    if (!url) return sleep(fallbackMs)
    return new Promise<void>((res) => {
      let done = false
      const fin = () => { if (!done) { done = true; audio.onended = null; audio.onerror = null; res() } }
      stoppers.push(() => { audio.pause(); fin() })
      audio.onended = fin
      audio.onerror = () => { sleep(fallbackMs).then(fin) }
      audio.src = url
      audio.currentTime = 0
      audio.play().catch(() => { sleep(fallbackMs).then(fin) })
    })
  }

  async function renderTo(n: number, tok: number) {
    els.problem.innerHTML = ''
    els.text.innerHTML = ''
    if (svgLayer) svgLayer.innerHTML = ''
    if (els.labels) els.labels.innerHTML = ''
    slider = null
    sliderLabel = null
    curveCount = 0
    for (const line of script.problem) await writeHtml(els.problem, renderLine(line), 'chalk-line chalk-problem', COLOR.white, true, tok)
    for (let i = 0; i < n; i++) await seq(script.steps[i].board, tok, true)
  }

  function stopAll() {
    run++
    stoppers.forEach((f) => f())
    stoppers = []
    audio.pause()
  }

  async function play() {
    stopAll()
    const tok = run
    playing = true
    if (cur >= script.steps.length) cur = 0
    onState({ playing, step: cur, done: false })
    await renderTo(cur, tok)
    while (cur < script.steps.length && tok === run) {
      onState({ playing, step: cur, done: false })
      await Promise.all([speak(cur), seq(script.steps[cur].board, tok, false)])
      if (tok !== run) return
      cur++
      await sleep(400)
    }
    if (tok === run) {
      playing = false
      onState({ playing, step: script.steps.length, done: true })
    }
  }

  // 처음 화면: 문제만 써 둔다
  renderTo(0, run)

  return {
    play: () => { void play() },
    pause: () => { stopAll(); playing = false; onState({ playing, step: cur, done: false }) },
    jump: (n: number) => { cur = Math.max(0, Math.min(script.steps.length - 1, n)); void play() },
    destroy: () => { stopAll(); audio.src = '' },
  }
}

export function ChalkboardPlayer({ script, audioUrls }: { script: ChalkScript; audioUrls: string[] }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const problemRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const labelsRef = useRef<HTMLDivElement>(null)
  const graphColRef = useRef<HTMLDivElement>(null)
  const graphBoxRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const [state, setState] = useState({ playing: false, step: 0, done: false, started: false })
  const [full, setFull] = useState(false)
  const [portrait, setPortrait] = useState(false)

  useEffect(() => {
    if (!problemRef.current || !textRef.current) return
    const engine = createEngine(
      script,
      audioUrls,
      { problem: problemRef.current, text: textRef.current, svg: svgRef.current, labels: labelsRef.current },
      (s) => setState((prev) => ({ ...prev, ...s, started: true })),
    )
    engineRef.current = engine
    return () => engine.destroy()
  }, [script, audioUrls])

  // 그래프는 오른쪽 칸 안에서 가능한 가장 큰 정사각형으로 (이름표 위치 계산이 정사각형 기준)
  useEffect(() => {
    const col = graphColRef.current, box = graphBoxRef.current
    if (!col || !box) return
    const fit = () => {
      const side = Math.min(col.clientWidth, col.clientHeight)
      box.style.width = `${side}px`
      box.style.height = `${side}px`
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(col)
    return () => ro.disconnect()
  }, [])

  // 전체화면: 브라우저 전체화면 API가 되면 그걸 쓰고(안드로이드·PC), 아이폰처럼 안 되면
  // 화면을 덮는 고정 레이어로 대신한다. 두 경우 모두 full 상태 하나로 같은 모양을 그린다.
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFull(false) }
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  // 아이폰은 전체화면 API가 없어 세로로 들고 있으면 칠판이 작다 — 전체화면에서 세로면 90도 돌려 꽉 채운다
  useEffect(() => {
    if (!full) return
    const mq = window.matchMedia('(orientation: portrait)')
    const on = () => setPortrait(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [full])
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener('keydown', onKey) }
  }, [full])
  const toggleFull = useCallback(async () => {
    if (full) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      setFull(false)
      return
    }
    setFull(true)
    const el = rootRef.current
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen()
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
        await o.lock?.('landscape').catch(() => {})
      } catch {
        // 전체화면 API 거부(아이폰 등) — 고정 레이어로 계속 보여 준다
      }
    }
  }, [full])

  const total = script.steps.length
  const hasGraph = !!script.graph

  return (
    <div
      ref={rootRef}
      className={`${chalkFont.className} ${full ? 'fixed inset-0 z-[100] overflow-hidden bg-black' : 'w-full'}`}
    >
      <div
        className={full ? 'flex flex-col items-center justify-center gap-2 p-2' : undefined}
        style={
          full
            ? portrait
              ? ({ position: 'absolute', top: '50%', left: '50%', width: '100dvh', height: '100vw', transform: 'translate(-50%, -50%) rotate(90deg)', '--avail-h': '100vw' } as React.CSSProperties)
              : ({ position: 'absolute', inset: 0, '--avail-h': '100dvh' } as React.CSSProperties)
            : undefined
        }
      >
      <style>{`
        .chalk-board{container-type:inline-size}
        .chalk-labels{container-type:inline-size}
        .chalk-line{line-height:1.25;white-space:nowrap;filter:url(#chalk-soft);text-shadow:0 0 .06em rgba(255,255,255,.25)}
        .chalk-line .katex,.chalk-label .katex{font-size:1em}
        .chalk-label{position:absolute;white-space:nowrap;line-height:1;filter:url(#chalk-soft);text-shadow:0 0 .06em rgba(255,255,255,.25)}
        .chalk-problem{font-size:2.9cqw;white-space:normal}
        .chalk-normal{font-size:2.9cqw;margin-top:.25em}
        .chalk-big{font-size:3.6cqw;margin-top:.3em}
        .chalk-small{font-size:2.3cqw;margin-top:.35em}
        .chalk-indent{padding-left:1.6em}
        .chalk-answer{display:inline-block;border:.12em solid currentColor;border-radius:.2em;padding:.05em .45em;margin-top:.6em}
      `}</style>
      <div
        className="rounded-xl bg-gradient-to-b from-[#8a5d39] to-[#6a4528] p-[1.4%] shadow-lg"
        style={full ? { width: 'min(100%, calc((var(--avail-h) - 80px) * 16 / 9))' } : undefined}
      >
        <div
          className="chalk-board relative flex aspect-[16/9] flex-col overflow-hidden rounded px-[3.5%] pb-[3%] pt-[3%]"
          style={{ background: 'radial-gradient(ellipse at 40% 30%, #2b4a3b, #223a2f 70%)', color: COLOR.white }}
        >
          <svg width="0" height="0" className="absolute" aria-hidden>
            <filter id="chalk-rough" x="-5%" y="-20%" width="110%" height="140%">
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={3} result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale={1.4} result="d" />
              <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 -1.4 1.35" result="g" />
              <feComposite in="d" in2="g" operator="in" />
            </filter>
            {/* 글씨용: 가장자리만 살짝 분필 느낌, 알갱이로 비우지 않아 또렷하고 밝다 */}
            <filter id="chalk-soft" x="-5%" y="-20%" width="110%" height="140%">
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={5} result="n" />
              <feDisplacementMap in="SourceGraphic" in2="n" scale={0.7} />
            </filter>
          </svg>
          {/* 그래프가 있으면 오른쪽 칸을 위아래 전체로 쓰고(문제 옆 빈 공간까지), 왼쪽에 문제 → 풀이를 쌓는다.
              문제는 자기 높이만큼, 풀이는 그 아래 남은 공간 — 줄 수가 늘어도 겹치지 않는다 */}
          <div className="flex min-h-0 flex-1 gap-[2.5%]">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div ref={problemRef} className="shrink-0 border-b border-white/25 pb-[1%]" />
              <div ref={textRef} className="mt-[1.5%] min-h-0 flex-1 overflow-hidden" />
            </div>
            {hasGraph && (
              <div ref={graphColRef} className="flex h-full w-[44%] shrink-0 items-center justify-center">
                <div ref={graphBoxRef} className="relative aspect-square w-full">
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${GW} ${GH}`}
                    width="100%"
                    height="100%"
                    className="absolute inset-0"
                    aria-label="풀이 그래프"
                  >
                    {/* 분필 질감 필터는 루트 svg(CSS)가 아니라 그룹 속성으로 건다 — 사파리 호환 */}
                    <g data-layer="" filter="url(#chalk-rough)" />
                  </svg>
                  <div ref={labelsRef} className="chalk-labels pointer-events-none absolute inset-0" />
                </div>
              </div>
            )}
          </div>
          {!state.started && (
            <button
              type="button"
              onClick={() => engineRef.current?.play()}
              className="absolute inset-0 m-auto h-fit w-fit rounded-full bg-[#f6d55c] px-7 py-3 text-2xl text-zinc-900 shadow-lg hover:brightness-105"
            >
              ▶ 해설 영상 보기
            </button>
          )}
        </div>
      </div>
      <div
        className={`mt-3 flex flex-wrap items-center gap-2 ${full ? 'w-full max-w-[min(100%,calc((var(--avail-h)-80px)*16/9))] text-zinc-100' : ''}`}
        style={{ fontFamily: 'system-ui, sans-serif' }}
      >
        <button
          type="button"
          onClick={() => (state.playing ? engineRef.current?.pause() : engineRef.current?.play())}
          className="min-h-11 min-w-[104px] rounded-full bg-[#f6d55c] px-4 text-sm font-bold text-zinc-900"
        >
          {state.playing ? '❚❚ 일시정지' : state.done ? '▶ 다시 보기' : '▶ 재생'}
        </button>
        <button type="button" onClick={() => engineRef.current?.jump(state.step - 1)} className="min-h-11 rounded-full border border-zinc-300 px-4 text-sm dark:border-zinc-700">◀ 이전</button>
        <button type="button" onClick={() => engineRef.current?.jump(state.step + 1)} className="min-h-11 rounded-full border border-zinc-300 px-4 text-sm dark:border-zinc-700">다음 ▶</button>
        <span className="ml-auto text-xs text-zinc-500">{Math.min(state.step + 1, total)} / {total}</span>
        <button
          type="button"
          onClick={toggleFull}
          aria-label={full ? '전체화면 닫기' : '전체화면'}
          className="min-h-11 rounded-full border border-zinc-300 px-4 text-sm dark:border-zinc-700"
        >
          {full ? '✕ 닫기' : '⛶ 전체화면'}
        </button>
      </div>
      </div>
    </div>
  )
}
