// 장면별 칠판 이미지(1280x720 PNG) 렌더링: KaTeX + Playwright
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import katex from 'katex'

const require = createRequire(import.meta.url)
// Playwright는 전역 설치본을 쓴다 (로컬 node_modules에 있으면 그쪽 우선)
export function loadChromium() {
  try { return require('playwright').chromium } catch {}
  return createRequire(path.join(process.execPath, '..', '..', 'lib', 'node_modules', 'x.js'))('playwright').chromium
}

const katexCss = pathToFileURL(require.resolve('katex/dist/katex.min.css')).href
const fontCss = pathToFileURL(require.resolve('@fontsource/noto-sans-kr/korean-500.css')).href
const fontCss2 = pathToFileURL(require.resolve('@fontsource/noto-sans-kr/korean-700.css')).href

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// "텍스트 $수식$ 텍스트" → HTML
export function mixed(text) {
  return text
    .split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g)
    .map((seg) => {
      if (seg.startsWith('$$')) return katex.renderToString(seg.slice(2, -2), { displayMode: true, throwOnError: false })
      if (seg.startsWith('$') && seg.endsWith('$') && seg.length > 1)
        return katex.renderToString(seg.slice(1, -1), { throwOnError: false })
      return esc(seg)
    })
    .join('')
}

const shell = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${katexCss}">
<link rel="stylesheet" href="${fontCss}"><link rel="stylesheet" href="${fontCss2}">
<style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 1280px; height: 720px; background: #1f3a2e; color: #f4f1e8;
         font-family: 'Noto Sans KR', sans-serif; font-weight: 500; overflow: hidden; position: relative }
  header { padding: 26px 48px 14px; border-bottom: 2px solid rgba(244,241,232,.18) }
  .meta { font-size: 16px; color: #c9d8b6; letter-spacing: .02em }
  .problem { margin-top: 8px; font-size: 25px; line-height: 1.55 }
  .board { padding: 18px 48px 0; display: flex; flex-direction: column; gap: 10px }
  .line { font-size: 28px; line-height: 1.5; opacity: .55; padding-left: 18px; border-left: 4px solid transparent }
  .line.now { opacity: 1; border-left-color: #f2c14e }
  .line.final { color: #f2c14e; font-weight: 700; font-size: 34px }
  .katex { font-size: 1.08em }
  .sub { position: absolute; left: 0; right: 0; bottom: 0; padding: 16px 60px 22px;
         background: rgba(0,0,0,.55); font-size: 23px; line-height: 1.5; text-align: center }
  .brand { position: absolute; right: 24px; top: 22px; font-size: 14px; color: #9fb79a }
</style></head><body>
<header><div class="meta" id="meta"></div><div class="problem" id="problem"></div></header>
<div class="board" id="board"></div><div class="sub" id="sub"></div><div class="brand">TeamDJ 해설</div>
</body></html>`

export async function renderScenes({ problem, script, outDir, subtitles = true }) {
  const browser = await loadChromium().launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  const shellPath = path.join(outDir, 'shell.html')
  await fs.writeFile(shellPath, shell)
  await page.goto(pathToFileURL(shellPath).href)
  await page.evaluate(() => document.fonts.ready)

  const meta = [problem.grade, problem.unit].filter(Boolean).join(' · ')
  const files = []
  for (let i = 0; i < script.scenes.length; i++) {
    // 칠판에는 첫 장면(문제 소개)을 제외하고 지금까지의 단계를 누적 표시
    const lines = script.scenes.slice(1, i + 1).map((sc, j) => {
      const cls = ['line', j + 1 === i ? 'now' : '', sc.final ? 'final' : ''].join(' ')
      return `<div class="${cls}">${mixed(sc.board)}</div>`
    })
    await page.evaluate(
      ({ meta, problemHtml, board, sub }) => {
        document.getElementById('meta').textContent = meta
        document.getElementById('problem').innerHTML = problemHtml
        document.getElementById('board').innerHTML = board
        const el = document.getElementById('sub')
        el.textContent = sub
        el.style.display = sub ? '' : 'none'
      },
      {
        meta,
        problemHtml: mixed(problem.problem),
        board: lines.join(''),
        sub: subtitles ? script.scenes[i].narration : '',
      },
    )
    // 내용이 넘치면 지난 단계부터 숨김
    await page.evaluate(() => {
      const board = document.getElementById('board')
      const limit = document.getElementById('sub').getBoundingClientRect().top - 10
      while (board.children.length > 1 && board.lastElementChild.getBoundingClientRect().bottom > limit) {
        board.firstElementChild.remove()
      }
    })
    const dir = path.join(outDir, `scene-${String(i + 1).padStart(2, '0')}`)
    await fs.mkdir(dir, { recursive: true })
    await page.screenshot({ path: path.join(dir, 'f-0001.png') })
    files.push({ pattern: path.join(dir, 'f-%04d.png'), fps: 1, frames: 1 })
  }
  await browser.close()
  return files
}
