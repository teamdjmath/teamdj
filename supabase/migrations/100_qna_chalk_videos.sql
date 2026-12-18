-- 질문게시판 칠판 해설 영상 — 학생 질문마다 Gemini가 만든 판서 대본(steps)과 단계별
-- 내레이션 음성(ElevenLabs, 선생님 복제 목소리) URL을 저장한다. 웹 칠판 플레이어가 이
-- 대본을 재생하므로 MP4 파일은 만들지 않는다. 오디오 파일은 기존 qna-images 버킷의
-- chalk-audio/ 경로에 저장한다.
-- 읽기·쓰기는 서버(service role)에서만 한다 — 학생 화면은 서버 컴포넌트가 질문 소유를
-- 확인한 뒤 admin 클라이언트로 조회하므로 RLS 정책은 두지 않는다(기본 거부 — authenticated에
-- 권한을 줘도 정책이 없어 행은 보이지 않는다).
create table if not exists public.qna_chalk_videos (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null unique references public.qna_questions(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'generating', 'ready', 'failed')),
  script       jsonb,
  audio_urls   text[] not null default '{}',
  error        text,
  attempts     integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.qna_chalk_videos is 'QnA 칠판 해설 영상(판서 대본 + 단계별 음성)';
comment on column public.qna_chalk_videos.script is '판서 대본 JSON (lib/chalk/script.ts의 ChalkScript)';
comment on column public.qna_chalk_videos.audio_urls is '대본 steps와 같은 순서의 단계별 mp3 URL';

create index if not exists idx_qna_chalk_videos_status on public.qna_chalk_videos(status, updated_at);

alter table public.qna_chalk_videos enable row level security;

grant all on public.qna_chalk_videos to authenticated, service_role;
