'use client'

// 칠판 해설 영상 플레이어 — 판서 대본(ChalkScript)과 단계별 음성 mp3를 받아, 칠판 위에
// 분필 글씨가 써지고 그래프가 그려지는 애니메이션을 음성에 맞춰 재생한다. MP4가 아니라
// 브라우저에서 바로 그리므로 수식이 정확하고 용량이 작다. 애니메이션은 React 상태가 아니라
// DOM을 직접 다루는 작은 엔진으로 돌린다(프레임마다 리렌더하지 않기 위해).
import 'katex/dist/katex.min.css'
import katex from 'katex'
import { Do_Hyeon } from 'next/font/google'
import { useCallback, useEffect, useRef, useState } from 'react'
import { autoMath, continuesPrevious, isHeadingLine, koreanizeLabel, restoreTexEscapes, texToPlain, unwrapMathInText } from '@/lib/chalk/auto-math'
import type { ChalkScript, ChalkItem, ChalkColor } from '@/lib/chalk/script'
import { COLOR, GW, createGraphPanel, graphHeight, type GraphItem, type GraphPanel } from './graph-panel'

const chalkFont = Do_Hyeon({ weight: '400', subsets: ['latin'], display: 'swap' })

const HANGUL = /[\u3131-\uD79D]/

// 수식 그리기: 글 상자 속 수식을 풀어 보고, 그래도 안 되면 빨간 원문 대신 평범한 글자로
function tex2html(tex: string): string {
  const fixed = unwrapMathInText(tex)
  try {
    return katex.renderToString(fixed, { throwOnError: true, output: 'html' })
  } catch {
    return escapeHtml(texToPlain(fixed))
  }
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// 그래프 이름표: "y^2=12x" 같은 식은 통째로 수식으로, 한글이 섞이면 "$...$" 구간만 수식으로
function renderLabel(raw: string): string {
  const label = koreanizeLabel(restoreTexEscapes(raw))
  if (label.includes('$') || HANGUL.test(label)) return renderLine(label)
  return tex2html(label)
}

// \text{(16개) \times}처럼 글 상자 안에 수식 기호를 쓰면 KaTeX가 빨간 원문을 그대로 보여 준다 — 글자로 바꾼다
const TEXT_SYMBOLS: Record<string, string> = { times: '×', rightarrow: '→', to: '→', Rightarrow: '⇒', therefore: '∴', cdot: '·', le: '≤', ge: '≥', ne: '≠', pm: '±' }
const plainTextSymbols = (tex: string) =>
  tex.replace(/\\text\{[^{}]*\}/g, (box) => box.replace(/\\(?!text\{)([a-zA-Z]+)/g, (m, name: string) => TEXT_SYMBOLS[name] ?? m))

// 시그마·극한·적분은 글 속에 쓰면 범위가 기호 옆에 작게 붙는다 — 교과서처럼 기호 위아래에 크게 쓴다
const BIG_OPERATOR = /\\(?:sum|lim|int|prod)(?![a-zA-Z])/

// "$...$" 구간은 KaTeX, 나머지는 분필 글씨
function renderLine(text: string): string {
  return autoMath(restoreTexEscapes(text))
    .split(/(\$[^$]+\$)/g)
    .map((part) => {
      if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
        const tex = plainTextSymbols(part.slice(1, -1))
        return tex2html(BIG_OPERATOR.test(tex) ? `\\displaystyle ${tex}` : tex)
      }
      return escapeHtml(part)
    })
    .join('')
}

const scriptGraphs = (script: ChalkScript) => [script.graph, script.graph2].filter((v) => !!v)

type Engine = {
  play: () => void
  pause: () => void
  redraw: () => void
  jump: (n: number) => void
  destroy: () => void
}

function createEngine(
  script: ChalkScript,
  audioUrls: string[],
  els: { problem: HTMLDivElement; text: HTMLDivElement; graphs: Array<{ canvas: HTMLCanvasElement; labels: HTMLDivElement; title: HTMLElement | null }> },
  onState: (s: { playing: boolean; step: number; done: boolean }) => void,
): Engine {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let cur = 0
  let run = 0
  let playing = false
  let stoppers: Array<() => void> = []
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
  const graphs = scriptGraphs(script)
  // 각 좌표평면에 대본 전체에서 그릴 항목 — 이름표가 뒤 단계의 선까지 미리 피해서 처음 자리를 정하게
  const isGraphItem = (b: ChalkItem): b is GraphItem => b.kind === 'axes' || b.kind === 'curve' || b.kind === 'point' || b.kind === 'segment' || b.kind === 'slider'
  const planned = (i: number) => script.steps.flatMap((s) => s.board).filter(isGraphItem).filter((b) => (b.panel ?? 1) === i + 1)
  const panels: GraphPanel[] = els.graphs.map((e, i) => createGraphPanel(graphs[i], graphHeight(graphs.length), e, renderLabel, tween, planned(i)))
  const redraw = () => panels.forEach((p) => p.redraw())

  function fitWidth(div: HTMLElement, container: HTMLElement) {
    const avail = container.clientWidth
    const need = div.scrollWidth
    if (!avail || need <= avail + 1) return
    const size = parseFloat(getComputedStyle(div).fontSize)
    if (!size) return
    div.style.fontSize = `${Math.max(size * 0.55, (size * avail) / need - 0.5)}px`
    // px로 고정하면 화면 크기가 바뀔 때 어긋나므로 판 너비에 대한 비율로 바꿔 둔다
    const board = div.closest('.chalk-board') as HTMLElement | null
    if (board) {
      const cs = getComputedStyle(board)
      const inner = board.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      if (inner > 0) div.style.fontSize = `${(parseFloat(div.style.fontSize) / inner) * 100}cqw`
    }
  }

  async function writeHtml(container: HTMLElement, html: string, cls: string, color: string, inst: boolean, tok: number, src = '') {
    const div = document.createElement('div')
    div.className = cls
    div.style.color = color
    div.innerHTML = html
    container.appendChild(div)
    if (src && continuesPrevious(src)) div.dataset.cont = '1'
    // 한 줄로 쓰는 식이 판서 칸보다 길면(들여쓴 긴 식 등) 끝이 잘리지 않게 글자를 줄여 칸에 맞춘다
    if (container === els.text) fitWidth(div, container)
    if (src && isHeadingLine(src)) div.dataset.heading = '1'
    // 넘치면 판서 영역을 지우고 이 줄부터 다시 쓴다. "= …"처럼 앞 식에 이어지는 줄이면
    // 앞 식(과 그 위 제목)까지 같이 다음 화면으로 넘겨, 이어지는 식만 혼자 남지 않게 한다
    if (container === els.text && container.scrollHeight > container.clientHeight + 2 && container.children.length > 1) {
      let first: Element = div
      while (first.previousElementSibling && (first as HTMLElement).dataset.cont) first = first.previousElementSibling
      const before = first.previousElementSibling as HTMLElement | null
      if (before?.dataset.heading && !(first as HTMLElement).dataset.heading) first = before
      while (container.firstChild !== first) container.removeChild(container.firstChild!)
      // 같이 넘긴 줄까지 다 넣으면 넘칠 때는 이 줄만 남긴다
      if (container.scrollHeight > container.clientHeight + 2) while (container.firstChild !== div) container.removeChild(container.firstChild!)
    }
    const len = Math.min(div.textContent?.length ?? 10, 40)
    div.style.clipPath = 'inset(-20% 100% -20% 0)'
    await tween(inst ? 0 : Math.max(450, len * 55), (p) => { div.style.clipPath = `inset(-20% ${(1 - p) * 100}% -20% 0)` }, tok)
    div.style.clipPath = ''
    if (!inst) await sleep(200)
  }

  async function act(item: ChalkItem, tok: number, inst: boolean) {
    const col = (c?: ChalkColor, d: ChalkColor = 'white') => COLOR[c ?? d]
    switch (item.kind) {
      case 'text': {
        const cls = `chalk-line chalk-${item.size ?? 'normal'}${BIG_OPERATOR.test(item.text) ? ' chalk-tall' : ''}${item.indent ? ' chalk-indent' : ''}`
        return writeHtml(els.text, renderLine(item.text), cls, col(item.color), inst, tok, item.text)
      }
      case 'answer':
        return writeHtml(els.text, renderLine(item.text), 'chalk-line chalk-big chalk-answer', COLOR.yellow, inst, tok)
      case 'table': {
        // 판별 칸의 O는 파랑, X는 분홍으로 한눈에 보이게
        const mark = (c: string) => (/^[OoＯ○]$/.test(c.trim()) ? ' style="color:#b3e5ff"' : /^[XxＸ×]$/.test(c.trim()) ? ' style="color:#ffb4c8"' : '')
        const row = (cells: string[], tag: 'th' | 'td') => `<tr>${cells.map((c) => `<${tag}${tag === 'td' ? mark(c) : ''}>${renderLine(c)}</${tag}>`).join('')}</tr>`
        const html = `<table class="chalk-table">${item.header ? `<thead>${row(item.header, 'th')}</thead>` : ''}<tbody>${item.rows.map((r) => row(r, 'td')).join('')}</tbody></table>`
        return writeHtml(els.text, html, 'chalk-line chalk-table-wrap', col(item.color), inst, tok)
      }
      case 'clear':
        els.text.innerHTML = ''
        return
    }
    await panels[(item.panel ?? 1) - 1]?.act(item, tok, inst)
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
    panels.forEach((p) => p.reset())
    for (const line of script.problem) await writeHtml(els.problem, renderLine(line), `chalk-line chalk-problem${BIG_OPERATOR.test(line) ? ' chalk-tall' : ''}`, COLOR.white, true, tok)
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
    redraw,
    pause: () => { stopAll(); playing = false; onState({ playing, step: cur, done: false }) },
    jump: (n: number) => { cur = Math.max(0, Math.min(script.steps.length - 1, n)); void play() },
    destroy: () => { stopAll(); audio.src = '' },
  }
}

export function ChalkboardPlayer({ script, audioUrls }: { script: ChalkScript; audioUrls: string[] }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const problemRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const graphColRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const [state, setState] = useState({ playing: false, step: 0, done: false, started: false })
  const [full, setFull] = useState(false)
  const [portrait, setPortrait] = useState(false)

  useEffect(() => {
    if (!problemRef.current || !textRef.current) return
    const engine = createEngine(
      script,
      audioUrls,
      {
        problem: problemRef.current,
        text: textRef.current,
        graphs: Array.from(graphColRef.current?.querySelectorAll<HTMLElement>('[data-graph]') ?? []).map((cell) => ({
          canvas: cell.querySelector('canvas')!,
          labels: cell.querySelector<HTMLDivElement>('.chalk-labels')!,
          title: cell.querySelector<HTMLElement>('.chalk-graph-title'),
        })),
      },
      (s) => setState((prev) => ({ ...prev, ...s, started: true })),
    )
    engineRef.current = engine
    return () => engine.destroy()
  }, [script, audioUrls])

  // 그래프는 오른쪽 칸 안에서 가능한 가장 크게 (이름표 위치 계산이 가로세로 비율 GW:높이 기준)
  const graphs = scriptGraphs(script)
  const ratio = graphHeight(graphs.length) / GW
  useEffect(() => {
    const areas = Array.from(graphColRef.current?.querySelectorAll<HTMLElement>('[data-graph-area]') ?? [])
    if (areas.length === 0) return
    const fit = () => {
      for (const area of areas) {
        const box = area.firstElementChild as HTMLElement
        const w = Math.min(area.clientWidth, area.clientHeight / ratio)
        box.style.width = `${w}px`
        box.style.height = `${w * ratio}px`
        // 캔버스 픽셀 크기를 화면 크기×기기 배율에 맞춰야 선이 또렷하다
        const c = box.querySelector('canvas')
        if (c && w > 0) {
          const dpr = Math.min(window.devicePixelRatio || 1, 3)
          const px = Math.round(w * dpr), py = Math.round(w * ratio * dpr)
          if (c.width !== px || c.height !== py) { c.width = px; c.height = py }
        }
      }
      engineRef.current?.redraw()
    }
    fit()
    const ro = new ResizeObserver(fit)
    areas.forEach((a) => ro.observe(a))
    return () => ro.disconnect()
  }, [script, ratio])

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

  return (
    <div
      ref={rootRef}
      style={{ '--chalk-font': chalkFont.style.fontFamily } as React.CSSProperties}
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
        .chalk-chip{background:rgba(34,58,47,.85);padding:.08em .22em;border-radius:.18em}
        .chalk-line{line-height:1.25;white-space:nowrap;filter:url(#chalk-soft);text-shadow:0 0 .06em rgba(255,255,255,.25)}
        .chalk-line .katex,.chalk-label .katex{font-size:1em}
        .chalk-board .katex .hangul_fallback{font-family:var(--chalk-font)}
        .chalk-label{position:absolute;white-space:nowrap;line-height:1;filter:url(#chalk-soft);text-shadow:0 0 .06em rgba(255,255,255,.25)}
        .chalk-problem{font-size:2.9cqw;white-space:normal}
        .chalk-normal{font-size:2.9cqw;margin-top:.25em}
        .chalk-big{font-size:3.6cqw;margin-top:.3em}
        .chalk-small{font-size:2.3cqw;margin-top:.35em}
        .chalk-tall{line-height:1.5;padding:.12em 0}
        .chalk-table-wrap{font-size:2.5cqw;margin-top:.35em}
        .chalk-table{border-collapse:collapse}
        .chalk-table th,.chalk-table td{border:.09em solid rgba(253,251,245,.7);padding:.04em .55em;line-height:1.2;text-align:center;font-weight:400}
        .chalk-table th{color:#ffe16b}
        .chalk-tall+.chalk-tall{margin-top:.4em}
        .chalk-graph-title{font-size:2.3cqw;line-height:1.2;text-align:center;opacity:0;transition:opacity .3s}
        .chalk-graph-title .katex{font-size:1em}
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
            {graphs.length > 0 && (
              <div ref={graphColRef} className="flex h-full w-[44%] shrink-0 flex-col gap-[2%]">
                {graphs.map((graph, i) => (
                  <div key={i} data-graph className="flex min-h-0 flex-1 flex-col">
                    {graph.title && (
                      <div className="chalk-graph-title" style={{ color: COLOR.yellow }} dangerouslySetInnerHTML={{ __html: renderLine(graph.title) }} />
                    )}
                    <div data-graph-area className="flex min-h-0 flex-1 items-center justify-center">
                      <div className="relative shrink-0">
                        <canvas className="absolute inset-0 h-full w-full" aria-label={graph.title ? `풀이 그래프: ${graph.title}` : '풀이 그래프'} role="img" />
                        <div className="chalk-labels pointer-events-none absolute inset-0" />
                      </div>
                    </div>
                  </div>
                ))}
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
