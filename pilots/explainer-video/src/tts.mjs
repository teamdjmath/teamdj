// 내레이션 음성 생성. GEMINI_API_KEY가 있으면 Gemini TTS, 없으면 무음 + 자막.
import fs from 'node:fs/promises'
import { run, probeDuration } from './ffmpeg.mjs'

const TTS_MODEL = process.env.TTS_MODEL || 'gemini-2.5-flash-preview-tts'
const TTS_VOICE = process.env.TTS_VOICE || 'Kore'

// 한국어 읽기 속도 대략 초당 7음절 + 앞뒤 여유
const estimateSeconds = (text) => Math.max(2.5, text.replace(/\s/g, '').length / 7 + 1.0)

export async function narrate(text, outWav) {
  // 선생님 본인 목소리(복제 음성): ElevenLabs
  if (process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID && !process.env.NO_TTS) {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${process.env.ELEVENLABS_VOICE_ID}?output_format=pcm_24000`,
      {
        method: 'POST',
        headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({
          text,
          model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
          voice_settings: { stability: 0.5, similarity_boost: 0.85 },
        }),
      },
    )
    if (!res.ok) throw new Error(`ElevenLabs TTS 실패: ${res.status} ${await res.text()}`)
    const pcm = outWav.replace(/\.wav$/, '.pcm')
    await fs.writeFile(pcm, Buffer.from(await res.arrayBuffer()))
    await run(['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', pcm, '-af', 'apad=pad_dur=0.6', outWav])
    return { seconds: await probeDuration(outWav), voiced: true }
  }
  if (process.env.GEMINI_API_KEY && !process.env.NO_TTS) {
    const { GoogleGenAI } = await import('@google/genai')
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    const res = await ai.models.generateContent({
      model: TTS_MODEL,
      contents: [{ parts: [{ text: `차분하고 친절한 수학 선생님 말투로 읽어 주세요: ${text}` }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: TTS_VOICE } } },
      },
    })
    const b64 = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data
    if (!b64) throw new Error('TTS 응답에 오디오가 없습니다.')
    const pcm = outWav.replace(/\.wav$/, '.pcm')
    await fs.writeFile(pcm, Buffer.from(b64, 'base64'))
    // Gemini TTS: 24kHz, 16-bit, mono PCM. 끝에 0.6초 여백.
    await run(['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', pcm, '-af', 'apad=pad_dur=0.6', outWav])
    return { seconds: await probeDuration(outWav), voiced: true }
  }
  const seconds = estimateSeconds(text)
  await run(['-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', seconds.toFixed(2), outWav])
  return { seconds, voiced: false }
}
