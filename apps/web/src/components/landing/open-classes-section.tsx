"use client";

import { motion } from "motion/react";

type Course = {
  name: string;
  tag: string;
  startDate: string;
  time: string;
  bullets: string[];
};

type ClassGroup = {
  gradeLabel: string;
  title: string;
  teacher: string;
  courses: Course[];
};

const GROUPS: ClassGroup[] = [
  {
    gradeLabel: "예비고1",
    title: "공통수학 내신 집중 팀수업",
    teacher: "이동재T + TeamDJ 클리닉팀",
    courses: [
      {
        name: "공통수학 내신 집중 팀수업",
        tag: "A반 · 화금",
        startDate: "1/5 (화·금)",
        time: "PM 6:00-10:00",
        bullets: [
          "전원 1등급을 목표로 하는 '최상위권 루트' — 주 2회 팀수업으로 완성하는 빈틈없는 내신대비",
          "대상: 공통수학을 2회독 이상 학습한 학생",
          "수업 구성: 심화개념 40% + 문제풀이 60% (월목반과 같은 교재, 난이도 높은 문항 중심)",
          "교재: 자체 교재 '감마(심화)' + 학생별 추가 심화문항 또는 추가 기본문항 제공",
          "클리닉: 이동재T 직접 참여 + 전담 클리닉팀의 개별 집중 관리",
        ],
      },
      {
        name: "공통수학 내신 집중 팀수업",
        tag: "B반 · 월목",
        startDate: "1/4 (월·목)",
        time: "PM 6:00-10:00",
        bullets: [
          "주 2회 팀수업으로 완성하는 빈틈없는 내신대비 — 심화 문제 해결에 필요한 파생 개념과 교과 과정 외 개념까지",
          "대상: 공통수학을 2회독 이상 학습한 학생",
          "수업 구성: 심화개념 60% + 문제풀이 40%",
          "교재: 자체 교재 '감마(심화)' · 클리닉: 이동재T 직접 참여 + 전담 클리닉팀",
        ],
      },
    ],
  },
  {
    gradeLabel: "예비고2",
    title: "내신 집중 정규 팀수업",
    teacher: "이동재T + TeamDJ 클리닉팀",
    courses: [
      {
        name: "대수 내신 집중 팀수업",
        tag: "A반",
        startDate: "12/19 (토)",
        time: "AM 9:00-PM 1:00",
        bullets: [
          "대상: 필수개념부터 심화개념까지 깊이 있는 이해를 바탕으로 내신 1등급 완성을 목표로 하는 학생",
          "대수·미적분1이 처음이면 방학특강 '실력+ 팀수업 특강' 수강 권장",
          "수업 구성: (12~2월) 대수 10강 · 개념 60% + 문제풀이 40%",
          "단원별 맞춤 운영: 어려운 단원은 진도 3시간 + 클리닉 1시간(테스트 생략), 쉬운 단원은 진도 2시간 + 테스트 30분 + 클리닉 1시간 30분",
          "교재: 자체 교재 '베타(실력)' + 개별 맞춤 심화 문항 또는 기본 문항 제공",
          "클리닉: 이동재T 직접 클리닉 + 전담 클리닉팀 개별 집중관리, 홈페이지 온라인 클리닉으로 추가 질의응답",
        ],
      },
      {
        name: "대수 내신 집중 팀수업",
        tag: "B반",
        startDate: "12/19 (토)",
        time: "PM 1:00-5:00",
        bullets: ["A반과 동일한 수업으로 진행"],
      },
      {
        name: "미적분1 내신 집중 팀수업",
        tag: "A반",
        startDate: "12/20 (일)",
        time: "AM 9:00-PM 1:00",
        bullets: ["(12~2월) 미적분1 10강, 대수반과 동일한 방식으로 진행"],
      },
      {
        name: "미적분1 내신 집중 팀수업",
        tag: "B반",
        startDate: "12/20 (일)",
        time: "PM 1:00-5:00",
        bullets: ["A반과 동일한 수업으로 진행"],
      },
    ],
  },
  {
    gradeLabel: "예비고1,2",
    title: "겨울방학 특강 팀수업 '실력+'",
    teacher: "이동재T + TeamDJ 클리닉팀",
    courses: [
      {
        name: "대수 특강 팀수업",
        tag: "실력+ · 14회",
        startDate: "1/4 (월·목)",
        time: "PM 1:00-5:00",
        bullets: [
          "대상: 예비고2, 예비고1 (진단평가 80점 이상)",
          "수업내용: 내신에 필요한 모든 개념을 꼼꼼하게 다루며, 필수유형 문제풀이까지 팀수업 내에서 완성",
          "교재: 자체 교재 '베타(실력)' + 방학 특강 교재는 문항수 30% 추가 구성",
          "클리닉: 이동재T 직접 참여 + 전담 클리닉팀의 개별 집중 관리",
          "휴강: 2/1(월), 2/8(월) — 2/4(목)는 정상 수업",
          "연계: 3월부터 고2 내신대비 팀수업",
        ],
      },
      {
        name: "미적분1 특강 팀수업",
        tag: "실력+ · 14회",
        startDate: "1/5 (화·금)",
        time: "PM 1:00-5:00",
        bullets: [
          "대수 특강과 동일한 방식으로 진행",
          "휴강: 2/2(화), 2/9(화) — 2/5(금)는 정상 수업",
        ],
      },
      {
        name: "확통 특강 팀수업",
        tag: "실력+ · 7회",
        startDate: "1/6 (수)",
        time: "PM 1:00-5:00",
        bullets: [
          "대상: 예비고2, 예비고1 (진단평가 80점 이상)",
          "교재: 자체 교재 '베타(실력)' · 클리닉: 이동재T 직접 참여 + 전담 클리닉팀",
          "휴강: 2/3(수)",
        ],
      },
    ],
  },
  {
    gradeLabel: "예비고2,3",
    title: "겨울방학 특강 팀수업 '기본+'",
    teacher: "이동재T + TeamDJ 클리닉팀",
    courses: [
      {
        name: "미적분2 특강 팀수업",
        tag: "기본+ · 14회",
        startDate: "1/5 (화·목)",
        time: "AM 9:00-PM 1:00",
        bullets: [
          "수업내용: 내신에 필요한 모든 개념을 꼼꼼하게 다루며, 필수유형 문제 풀이도 팀수업 내에서 진행",
          "교재: 자체 교재 '베타(실력)' + '알파(기초)' 문항 40% 추가 구성",
          "휴강: 2/1(화), 2/8(화)",
        ],
      },
      {
        name: "기하 특강 팀수업",
        tag: "기본+ · 10회",
        startDate: "12/19 (토)",
        time: "PM 6:00-10:00",
        bullets: [
          "수업내용: 모든 개념을 꼼꼼하게 다루며, 필수유형에 대한 문제 풀이도 팀수업 내에서 진행",
          "교재: 자체 교재 '베타(실력)' + '알파(기초)' 문항 40% 추가 구성",
        ],
      },
    ],
  },
  {
    gradeLabel: "예비고3",
    title: "2028 수능대비 고3 팀 스파르타 3기",
    teacher: "이동재T + TeamDJ 클리닉팀",
    courses: [
      {
        name: "2028 수능대비 팀스파르타 시즌1",
        tag: "방학 몰입기간",
        startDate: "12/20 (일)",
        time: "[12월] 일 PM 6:00-10:00 · [1~2월] 월수금 AM 9:00-PM 1:00",
        bullets: [
          "12월은 12/20(일)·12/27(일) 18-22시, 1~2월 방학기간은 월수금 오전에 수업 진행",
          "겨울방학, 수능 수학의 판을 바꾸는 예비고3 수능대비 TEAM SPARTA",
          "총 23강에 걸쳐 2월 말까지 (7개년) 대수·미적분1·확통 모의고사 주요 4점 기출 1회독",
          "휴강: 2/1(월), 2/3(수)",
        ],
      },
      {
        name: "고3 팀수업 시즌2~4",
        tag: "3월 개강",
        startDate: "3월",
        time: "매주 일 PM 6:00-10:00",
        bullets: [
          "1·2월 방학기간을 제외하고 26/12/20 ~ 27/10/24 매주 일요일 18:00~22:00 진행",
          "시즌2 (3월~6월 모의고사): 준킬러·킬러문항 2회독 + 유사문항 집중 훈련",
          "시즌3 (6월~9월 모의고사): 6월 평가원 경향을 반영한 수업",
          "시즌4 (9월 모의고사~수능): 6·9월 평가원 경향을 반영한 파이널 수업",
        ],
      },
    ],
  },
];

function CourseBullets({ bullets }: { bullets: string[] }) {
  return (
    <ul className="space-y-1">
      {bullets.map((b, i) => (
        <li key={i} className="flex gap-1.5 text-[13px] leading-relaxed text-zinc-500 break-keep">
          <span className="text-emerald-600 shrink-0">·</span>
          {b}
        </li>
      ))}
    </ul>
  );
}

function GroupBlock({ group, idx }: { group: ClassGroup; idx: number }) {
  return (
    <motion.div
      className="mb-10 last:mb-0"
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: idx * 0.08 }}
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2.5">
          <span className="rounded-full bg-zinc-950 px-2.5 py-1 text-xs font-black text-white tracking-wide">
            {group.gradeLabel}
          </span>
          <h3 className="text-lg md:text-xl font-black tracking-tight text-zinc-950 break-keep">{group.title}</h3>
        </div>
        <span className="text-xs font-medium text-zinc-400">담당: {group.teacher}</span>
      </div>

      {/* 데스크톱 — 표 형식 */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50">
              <th className="w-[15%] px-5 py-3 text-xs font-semibold text-zinc-500">강좌명</th>
              <th className="w-[20%] px-5 py-3 text-xs font-semibold text-zinc-500">일정</th>
              <th className="px-5 py-3 text-xs font-semibold text-zinc-500">소개</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {group.courses.map((c, i) => (
              <tr key={i} className="align-top">
                <td className="px-5 py-4">
                  <p className="font-bold text-zinc-900 text-sm break-keep">{c.name}</p>
                  <span className="mt-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    {c.tag}
                  </span>
                </td>
                <td className="px-5 py-4">
                  <p className="text-sm font-semibold text-zinc-800 tabular-nums">{c.startDate} 개강</p>
                  {c.time.split(" · ").map((line, li) => (
                    <p key={li} className="mt-0.5 text-xs text-zinc-500 tabular-nums">{line}</p>
                  ))}
                </td>
                <td className="px-5 py-4">
                  <CourseBullets bullets={c.bullets} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 모바일 — 카드 형식 */}
      <div className="md:hidden space-y-3">
        {group.courses.map((c, i) => (
          <div key={i} className="rounded-2xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-zinc-900 text-sm break-keep">{c.name}</p>
              <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                {c.tag}
              </span>
            </div>
            <p className="mt-2 text-xs font-semibold text-zinc-700 tabular-nums">{c.startDate} 개강</p>
            {c.time.split(" · ").map((line, li) => (
              <p key={li} className="mt-0.5 text-xs text-zinc-500 tabular-nums">{line}</p>
            ))}
            <div className="mt-3 border-t border-zinc-100 pt-3">
              <CourseBullets bullets={c.bullets} />
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

export function OpenClassesSection() {
  return (
    <section className="w-full py-14 md:py-24 bg-zinc-50 overflow-hidden border-t border-zinc-100" id="open-classes">
      <div className="container max-w-5xl mx-auto px-4">
        <motion.div
          className="text-center mb-12 md:mb-16"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <span className="text-emerald-600 font-bold tracking-tight text-sm uppercase mb-4 block">
            This Semester
          </span>
          <h2 className="text-4xl md:text-5xl font-black tracking-tighter text-zinc-950 mb-6 break-keep">
            이번학기 개설반 안내
          </h2>
        </motion.div>

        {GROUPS.map((group, idx) => (
          <GroupBlock key={group.title} group={group} idx={idx} />
        ))}
      </div>
    </section>
  );
}
