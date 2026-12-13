// 칠판 + 분필 글씨 테마: 장면마다 새 줄이 왼쪽→오른쪽으로 "써지는" 프레임을 렌더링한다.
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { mixed, loadChromium } from './render.mjs'

const require = createRequire(import.meta.url)
const css = (p) => pathToFileURL(require.resolve(p)).href

export const FPS = 24

const shell = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${css('katex/dist/katex.min.css')}">
<link rel="stylesheet" href="${css('@fontsource/nanum-pen-script/korean-400.css')}">
<link rel="stylesheet" href="${css('@fontsource/nanum-pen-script/latin-400.css')}">
<link rel="stylesheet" href="${css('@fontsource/gaegu/korean-400.css')}">
<link rel="stylesheet" href="${css('@fontsource/gaegu/latin-400.css')}">
<link rel="stylesheet" href="${css('@fontsource/noto-sans-kr/korean-500.css')}">
<style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 1280px; height: 720px; overflow: hidden; background: #6b4a2b; font-family: 'Nanum Pen Script', cursive }
  /* 나무 틀 */
  .frame { position: absolute; inset: 0; padding: 18px 18px 34px;
           background: linear-gradient(180deg, #8a6038, #5e3f22 60%, #4d331b) }
  .tray { position: absolute; left: 0; right: 0; bottom: 0; height: 34px;
          background: linear-gradient(180deg, #a9784a, #6b4a2b); box-shadow: 0 -3px 6px rgba(0,0,0,.35) inset }
  .stick { position: absolute; bottom: 12px; height: 9px; border-radius: 4px; background: #f2efe6 }
  /* 칠판 면 */
  .slate { position: relative; width: 100%; height: 100%; overflow: hidden;
           background:
             radial-gradient(ellipse 420px 160px at 30% 40%, rgba(255,255,255,.05), transparent 70%),
             radial-gradient(ellipse 380px 140px at 75% 65%, rgba(255,255,255,.04), transparent 70%),
             radial-gradient(ellipse at 50% 50%, #2f4d3c, #223a2d 75%, #1b2f24);
           box-shadow: 0 0 0 3px #3c2814, 0 0 40px rgba(0,0,0,.55) inset }
  .slate::after { content: ''; position: absolute; inset: 0; opacity: .22; mix-blend-mode: screen;
                  filter: url(#grain); background: #000 }
  /* 분필 글씨 */
  .ink { position: relative; z-index: 1; padding: 22px 46px 0; filter: url(#chalk); color: #f3f1ea }
  .tag { font-size: 26px; color: #b8d4b0 }
  .problem { font-size: 40px; line-height: 1.35; color: #f6e27a; margin-top: 2px }
  .rule { height: 2px; margin: 14px 0 10px; background: rgba(243,241,234,.35); border-radius: 2px }
  .board { display: flex; flex-direction: column; gap: 6px }
  .line { font-size: 46px; line-height: 1.35; white-space: nowrap; width: max-content }
  .line.final { color: #f6e27a; font-size: 56px }
  .line.final .box { border: 3px solid #f6e27a; border-radius: 10px 14px 8px 12px; padding: 0 14px }
  /* 수식도 손글씨 느낌으로: 문자·숫자는 Gaegu, 기호와 구조는 KaTeX 유지 */
  .katex { font-size: .95em }
  .katex .mathnormal, .katex .mord, .katex .mbin, .katex .mrel { font-family: 'Gaegu', 'KaTeX_Main', cursive; font-style: normal }
  .katex .mord.mathnormal { font-style: italic }
  .sub { position: absolute; z-index: 2; left: 18px; right: 18px; bottom: 34px; padding: 10px 60px 12px;
         background: rgba(0,0,0,.5); color: #fff; font: 500 21px/1.5 'Noto Sans KR', sans-serif; text-align: center }
</style></head><body>
<svg width="0" height="0" style="position:absolute">
  <filter id="chalk" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="2.6" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="8" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.75" result="mask"/>
    <feComposite in="d" in2="mask" operator="in"/>
  </filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="2"/>
    <feColorMatrix type="saturate" values="0"/></filter>
</svg>
<div class="frame"><div class="slate">
  <div class="ink"><div class="tag" id="tag"></div><div class="problem" id="problem"></div>
  <div class="rule"></div><div class="board" id="board"></div></div>
</div>
<div class="tray"><div class="stick" style="left:120px;width:70px"></div><div class="stick" style="left:220px;width:46px;background:#f6e27a"></div></div></div>
<div class="sub" id="sub"></div>
</body></html>`

const writeSeconds = (board) => Math.min(2.6, Math.max(0.9, board.replace(/\$|\\[a-z]+|\s/g, '').length * 0.07))

export async function renderChalk({ problem, script, outDir, subtitles = true }) {
  const chromium = loadChromium()
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const shellPath = path.join(outDir, 'chalk.html')
  await fs.writeFile(shellPath, shell)
  await page.goto(pathToFileURL(shellPath).href)
  await page.evaluate(() => document.fonts.ready)

  await page.evaluate(
    ({ tag, problemHtml }) => {
      document.getElementById('tag').textContent = tag
      document.getElementById('problem').innerHTML = problemHtml
    },
    { tag: [problem.grade, problem.unit].filter(Boolean).join(' · '), problemHtml: mixed(problem.problem) },
  )

  const scenes = []
  for (let i = 0; i < script.scenes.length; i++) {
    const sc = script.scenes[i]
    const dir = path.join(outDir, `scene-${String(i + 1).padStart(2, '0')}`)
    await fs.rm(dir, { recursive: true, force: true })
    await fs.mkdir(dir, { recursive: true })

    // 첫 장면(문제 소개)은 칠판에 줄을 쓰지 않는다
    const writes = i > 0
    if (writes) {
      const html = sc.final ? `<span class="box">${mixed(sc.board)}</span>` : mixed(sc.board)
      await page.evaluate(
        ({ html, final }) => {
          const board = document.getElementById('board')
          const el = document.createElement('div')
          el.className = 'line' + (final ? ' final' : '')
          el.innerHTML = html
          el.style.clipPath = 'inset(-20% 100% -20% -2%)'
          board.appendChild(el)
          // 넘치면 오래된 줄부터 지운다
          const limit = document.querySelector('.slate').getBoundingClientRect().bottom - 70
          while (board.children.length > 1 && el.getBoundingClientRect().bottom > limit) board.firstElementChild.remove()
        },
        { html, final: !!sc.final },
      )
    }
    await page.evaluate((sub) => {
      const el = document.getElementById('sub')
      el.textContent = sub
      el.style.display = sub ? '' : 'none'
    }, subtitles ? sc.narration : '')

    const n = writes ? Math.round(writeSeconds(sc.board) * FPS) : 1
    for (let f = 1; f <= n; f++) {
      if (writes) {
        // 살짝 감속하는 진행률로 손으로 쓰는 속도감
        const t = f / n
        const p = 1 - Math.pow(1 - t, 1.6)
        await page.evaluate((right) => {
          document.getElementById('board').lastElementChild.style.clipPath = `inset(-20% ${right}% -20% -2%)`
        }, ((1 - p) * 102).toFixed(2))
      }
      await page.screenshot({ path: path.join(dir, `f-${String(f).padStart(4, '0')}.png`) })
    }
    if (writes) await page.evaluate(() => (document.getElementById('board').lastElementChild.style.clipPath = ''))
    scenes.push({ pattern: path.join(dir, 'f-%04d.png'), fps: FPS, frames: n })
  }
  await browser.close()
  return scenes
}
