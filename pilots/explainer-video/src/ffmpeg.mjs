import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const exec = promisify(execFile)

export async function run(args) {
  await exec('ffmpeg', ['-y', '-loglevel', 'error', ...args], { maxBuffer: 64 * 1024 * 1024 })
}

export async function probeDuration(file) {
  const { stdout } = await exec('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
  return parseFloat(stdout)
}
