'use client'

// 질의응답 답변 글(마크다운 + 수식). 관리자·학생 화면이 같은 모양으로 보이게 한곳에서 그린다.
import ReactMarkdown from 'react-markdown'
import { prepareAnswerMarkdown, qnaMarkdownPlugins } from '@/lib/markdown-math'

export function AnswerMarkdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={qnaMarkdownPlugins.remark} rehypePlugins={qnaMarkdownPlugins.rehype}>
      {prepareAnswerMarkdown(children)}
    </ReactMarkdown>
  )
}
