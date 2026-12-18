-- 질문 등록 폼 선택지 정리 (2026-12 선생님 요청)
-- 1) 교재 선택지: DEVELOP, DEEP, ALPHA, BETA, GAMMA, OMEGA, 내신대비서 — 없으면 만들고, 보관돼 있으면 다시 켠다.
--    (다른 교재는 지우거나 보관하지 않는다 — 폼에서만 이 목록으로 보여 준다. 기존 질문 연결 유지)
insert into public.textbooks (name)
values ('DEVELOP'), ('DEEP'), ('ALPHA'), ('BETA'), ('GAMMA'), ('OMEGA'), ('내신대비서')
on conflict (name) do update set is_active = true;

-- 2) 과목 선택지: 공통수학1, 공통수학2, 미적분1, 대수, 미적분2, 기하, 확통(= 기존 '확률과 통계' 행을 그대로 씀)
insert into public.subjects (name)
values ('공통수학1'), ('공통수학2'), ('미적분1'), ('대수'), ('미적분2'), ('기하'), ('확률과 통계')
on conflict (name) do nothing;

-- 3) 질문이 어느 연도·학기 수업의 교재 문제인지
alter table public.qna_questions
  add column if not exists course_year integer,
  add column if not exists course_term text check (course_term in ('1학기', '2학기', '여름방학', '겨울방학'));

comment on column public.qna_questions.course_year is '질문한 교재가 쓰인 수업 연도 (예: 2027)';
comment on column public.qna_questions.course_term is '1학기 / 2학기 / 여름방학 / 겨울방학';
