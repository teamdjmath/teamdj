// "고른 과목과 다른 과목 문제라 자동 답변을 막음" 표시 — qna_chalk_videos.error에 이 접두어로 남긴다(DB 변경 없이).
// 클라이언트 컴포넌트도 쓰므로 서버 전용 코드를 import하지 않는다.
export const OFF_SUBJECT_PREFIX = 'OFF_SUBJECT:'

export function offSubjectLabel(error: string | null | undefined): string | null {
  if (!error?.startsWith(OFF_SUBJECT_PREFIX)) return null
  return error.slice(OFF_SUBJECT_PREFIX.length).trim() || '다른 과목'
}
