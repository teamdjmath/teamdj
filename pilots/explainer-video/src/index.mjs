// 사용법: node src/index.mjs <problem.json> [출력폴더]
import fs from 'node:fs/promises'
import path from 'node:path'
import { makeScript } from './script.mjs'
import { renderScenes } from './render.mjs'
import { renderChalk } from './chalk.mjs'
import { narrate } from './tts.mjs'
import { run } from './ffmpeg.mjs'

const problemPath = process.argv[2]
if (!problemPath) {
  console.error('사용법: node src/index.mjs <problem.json> [출력폴더]')
  process.exit(1)
}
const problem = JSON.parse(await fs.readFile(problemPath, 'utf8'))
const outDir = path.resolve(process.argv[3] || path.join('out', problem.id || 'video'))
await fs.mkdir(outDir, { recursive: true })
const t0 = Date.now()
const log = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`)

log('1/4 대본 생성')
const { script, source } = await makeScript(problem, path.resolve(problemPath))
await fs.writeFile(path.join(outDir, 'script.json'), JSON.stringify(script, null, 2))
log(`    ${source} · 장면 ${script.scenes.length}개`)

log('2/4 내레이션')
const audio = []
for (const [i, sc] of script.scenes.entries()) {
  audio.push(await narrate(sc.narration, path.join(outDir, `scene-${String(i + 1).padStart(2, '0')}.wav`)))
}
const voiced = audio.every((a) => a.voiced)
log(`    ${voiced ? 'TTS 음성' : '무음(키 없음) — 자막으로 대체'}`)

const theme = process.env.THEME || 'chalk'
log(`3/4 칠판 렌더링 (${theme})`)
const render = theme === 'classic' ? renderScenes : renderChalk
const scenes = await render({ problem, script, outDir, subtitles: !process.env.NO_SUBTITLES })

log('4/4 영상 합성')
const segs = []
for (let i = 0; i < scenes.length; i++) {
  const { pattern, fps, frames } = scenes[i]
  const base = path.join(outDir, `scene-${String(i + 1).padStart(2, '0')}`)
  // 장면 길이 = max(쓰기 애니메이션, 내레이션 + 여유)
  const t = Math.max(frames / fps + 0.4, audio[i].seconds).toFixed(2)
  await run([
    '-framerate', String(fps), '-i', pattern, '-i', `${base}.wav`,
    '-vf', `tpad=stop_mode=clone:stop_duration=${t},fps=30`, '-af', 'apad', '-t', t,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', `${base}.mp4`,
  ])
  segs.push(`${base}.mp4`)
}
const list = path.join(outDir, 'segments.txt')
await fs.writeFile(list, segs.map((s) => `file '${s}'`).join('\n'))
const final = path.join(outDir, `${problem.id || 'video'}.mp4`)
await run(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', final])
const total = audio.reduce((s, a) => s + a.seconds, 0)
log(`완료 → ${final} (약 ${total.toFixed(0)}초)`)
