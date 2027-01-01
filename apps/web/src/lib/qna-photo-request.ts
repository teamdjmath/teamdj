// "문제 사진 없이 올린 질문이라 사진을 요청함" 표시 — qna_chalk_videos.error에 이 값으로 남긴다(DB 변경 없이).
// 답변(qna_answers)으로 저장하지 않는 이유: 답변이 달리면 학생이 질문을 지울 수 없고,
// 같은 문항을 올린 다른 학생에게 이 안내문이 "이전 답변"으로 연결될 수 있다.
// 클라이언트 컴포넌트도 쓰므로 서버 전용 코드를 import하지 않는다.
export const PHOTO_REQUEST_MARK = 'NEED_PHOTO'
export const PHOTO_REQUEST_MESSAGE = '질문 잘 받았어요. 정확하게 풀이해 줄 수 있도록 문제 사진을 올려 주세요!'

// 질문 등록은 문제 사진이 있어야만 된다 — 폼(new-question-form)과 서버(createQuestion)가 같은 문구를 쓴다.
export const PHOTO_REQUIRED_MESSAGE = '질문할 문항을 사진 찍어 올려주세요!'

export function isPhotoRequested(error: string | null | undefined): boolean {
  return error === PHOTO_REQUEST_MARK
}
