# 해설 동영상 자동 제작 — 시범 파이프라인

수학 문제(JSON) 하나를 넣으면 칠판형 풀이 해설 영상(mp4)을 만든다. TeamDJ 앱과 분리된 시범 폴더이며 pnpm 워크스페이스에 포함되지 않는다.

```
문제 JSON ─▶ 1. 대본 생성 ─▶ 2. 내레이션 ─▶ 3. 칠판 렌더링 ─▶ 4. 영상 합성 ─▶ mp4
             (Gemini)        (Gemini TTS)    (KaTeX+Playwright)  (ffmpeg)
```

## 실행

```bash
cd pilots/explainer-video
npm install
npm run demo                         # 샘플 문제 → out/problem-01/problem-01.mp4
node src/index.mjs <문제.json> [출력폴더]
```

필요: Node 22, ffmpeg, Playwright(Chromium).

## 모드

| 환경변수 | 동작 |
|---|---|
| (없음) | 샘플 대본 + 무음 + 자막. 키 없이 화면 흐름 확인용 |
| `GEMINI_API_KEY` | Gemini로 대본 생성 + Gemini TTS 음성 |
| `USE_SAMPLE_SCRIPT=1` | 키가 있어도 샘플 대본 사용 (음성만 시험) |
| `NO_TTS=1` | 키가 있어도 무음 |
| `NO_SUBTITLES=1` | 자막 끄기 |
| `THEME=classic` | 분필 칠판(기본 `chalk`) 대신 깔끔한 슬라이드형 |
| `ELEVENLABS_API_KEY` + `ELEVENLABS_VOICE_ID` | 선생님 복제 음성으로 내레이션 (Gemini TTS보다 우선) |
| `SCRIPT_MODEL` / `TTS_MODEL` / `TTS_VOICE` | 모델·목소리 변경 (기본 `gemini-3.1-pro-preview` / `gemini-2.5-flash-preview-tts` / `Kore`) |

## 선생님 말투

`style/`에 강의 자막과 말투 요약을 넣으면 대본 생성 시 그 말투를 따라 한다. 자세한 건 `style/README.md`.

## 문제 JSON

```json
{
  "id": "problem-01",
  "grade": "고1",
  "unit": "이차방정식 · 근과 계수의 관계",
  "problem": "이차방정식 $x^2 - 5x + 6 = 0$ 의 ...",
  "answer": "13",
  "script": "samples/problem-01.script.json"
}
```

수식은 `$...$`(KaTeX). `answer`는 대본 생성 시 검산 기준으로 전달된다. `script`는 키 없을 때 쓸 샘플 대본(선택).

## 대본 구조

장면마다 칠판에 한 줄(`board`)이 추가되고 강사 멘트(`narration`)가 재생된다. 첫 장면은 문제 소개, `final: true` 장면은 답으로 강조된다. 생성된 대본은 출력 폴더의 `script.json`에 저장되어 사람이 고친 뒤 다시 돌릴 수 있다.

## 시범 이후 검토할 것

- 그래프·도형 문제: 대본에 그림 장면(함수 그래프, 도형 SVG) 추가
- 문제 이미지(사진/PDF) 입력 → OCR/비전 모델로 문제 텍스트 추출
- 장면 안에서 수식이 한 단계씩 써지는 애니메이션
- 생성 대본의 계산 오류 자동 검산 (SymPy 등)
- 선생님 검수 화면 → 승인 후 apps/web 학생 대시보드에 게시
