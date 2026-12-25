'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { addQuestionPhotos } from '@/lib/actions/qna'
import { PHOTO_REQUEST_MESSAGE } from '@/lib/qna-photo-request'
import { Card, CardHeader, CardContent } from '@/components/ui/card'

const MAX_FILES = 3
const MAX_FILE_SIZE = 50 * 1024 * 1024

// 사진 없이 올린 질문에 답변 대신 보이는 카드 — 여기서 바로 문제 사진을 올릴 수 있다.
export function PhotoRequestCard({ questionId }: { questionId: string }) {
  const router = useRouter()
  const supabase = useMemo(() => createClient(), [])
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function pick(selected: File[]) {
    setError('')
    if (selected.length > MAX_FILES) return setError(`사진은 ${MAX_FILES}장까지 올릴 수 있어요.`)
    if (selected.some((f) => f.size > MAX_FILE_SIZE)) return setError('50MB 이하 사진만 올릴 수 있어요.')
    setFiles(selected)
  }

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const urls: string[] = []
      for (const file of files) {
        const name = `${Math.random().toString(36).substring(2)}_${Date.now()}.${file.name.split('.').pop()}`
        const { error: uploadError, data } = await supabase.storage.from('qna-images').upload(name, file)
        if (uploadError) throw new Error('사진을 올리지 못했어요. 다시 시도해 주세요.')
        urls.push(supabase.storage.from('qna-images').getPublicUrl(data.path).data.publicUrl)
      }
      const res = await addQuestionPhotos(questionId, urls)
      if (res.error) throw new Error(res.error)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '사진을 올리지 못했어요. 다시 시도해 주세요.')
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader title="문제 사진을 올려 주세요" />
      <CardContent>
        <p className="text-[15px] font-medium leading-relaxed text-zinc-800">{PHOTO_REQUEST_MESSAGE}</p>
        <label className="mt-5 block text-xs font-semibold text-zinc-500">
          문제 사진 (최대 {MAX_FILES}장)
          <input
            type="file"
            accept="image/*"
            multiple
            disabled={busy}
            onChange={(e) => pick(Array.from(e.target.files ?? []))}
            className="mt-2 block w-full cursor-pointer text-sm text-zinc-500 file:mr-4 file:rounded-md file:border-0 file:bg-zinc-100 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-zinc-700 hover:file:bg-zinc-200"
          />
        </label>
        {error && <p className="mt-3 text-sm font-bold text-red-500">{error}</p>}
        <button
          type="button"
          onClick={submit}
          disabled={busy || files.length === 0}
          className="mt-4 min-h-11 w-full rounded-xl bg-zinc-950 px-4 text-sm font-bold text-white transition-colors hover:bg-zinc-800 disabled:pointer-events-none disabled:bg-zinc-300 disabled:text-zinc-500"
        >
          {busy ? '올리는 중...' : '사진 올리기'}
        </button>
      </CardContent>
    </Card>
  )
}
