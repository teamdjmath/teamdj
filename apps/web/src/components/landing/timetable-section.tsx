/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";

// 시간표 이미지 준비되면 이 경로에 파일을 두고 문자열을 채우세요 (예: "/timetable.png").
// public/ 폴더 바로 아래에 두면 "/파일명" 그대로 씁니다.
// 채워지면 데스크톱은 그래픽 대신 이 이미지를 그대로 씁니다.
const TIMETABLE_IMAGE = "";

const DAYS = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"];

type TimetableEvent = { day: number; start: string; end: string; title: string; sub: string };
type TimetableRow = { grade: string; name: string; day: string; time: string };
type Schedule = { events: TimetableEvent[]; rows: TimetableRow[]; notes: string[] };

// 현재 시간표 — 아래 SCHEDULED_PERIODS가 시작되기 전까지, 그리고 향후 기간이 새로 안 잡혀있는
// 공백기에는 이게 기본값으로 보인다.
const CURRENT_EVENTS: TimetableEvent[] = [
  { day: 0, start: "9:00", end: "12:30", title: "2028 수능대비\n고3 팀 스파르타 3기", sub: "월수금 주3회 · 24강 완성" },
  { day: 1, start: "9:00", end: "13:00", title: "고2,3 미적분2", sub: "특강 팀수업 기본+ · 화목 주2회 14강 완성" },
  { day: 2, start: "9:00", end: "12:30", title: "2028 수능대비\n고3 팀 스파르타 3기", sub: "월수금 주3회 · 24강 완성" },
  { day: 3, start: "9:00", end: "13:00", title: "고2,3 미적분2", sub: "특강 팀수업 기본+ · 화목 주2회 14강 완성" },
  { day: 4, start: "9:00", end: "12:30", title: "2028 수능대비\n고3 팀 스파르타 3기", sub: "월수금 주3회 · 24강 완성" },
  { day: 5, start: "9:00", end: "13:00", title: "고2 대수", sub: "내신 집중 팀수업 실력심화" },
  { day: 6, start: "9:00", end: "13:00", title: "고2 미적1", sub: "내신 집중 팀수업 실력심화" },
  { day: 0, start: "13:00", end: "17:00", title: "고1,2 대수", sub: "특강 팀수업 실력+ · 월목 주2회 14강 완성" },
  { day: 1, start: "13:00", end: "17:00", title: "고1,2 미적분1", sub: "특강 팀수업 실력+ · 화금 주2회 14강 완성" },
  { day: 2, start: "13:00", end: "17:00", title: "고1,2 확통", sub: "특강 팀수업 실력+ · 수 주1회 7강 완성" },
  { day: 3, start: "13:00", end: "17:00", title: "고1,2 대수", sub: "특강 팀수업 실력+ · 월목 주2회 14강 완성" },
  { day: 4, start: "13:00", end: "17:00", title: "고1,2 미적분1", sub: "특강 팀수업 실력+ · 화금 주2회 14강 완성" },
  { day: 5, start: "13:00", end: "17:00", title: "고2 대수", sub: "내신 집중 팀수업 실력심화" },
  { day: 6, start: "13:00", end: "17:00", title: "고2 미적1", sub: "내신 집중 팀수업 실력심화" },
  { day: 0, start: "18:00", end: "22:00", title: "고1 공통수학", sub: "내신 집중 팀수업 심화" },
  { day: 1, start: "18:00", end: "22:00", title: "고1 공통수학", sub: "내신 집중 팀수업 심화+" },
  { day: 3, start: "18:00", end: "22:00", title: "고1 공통수학", sub: "내신 집중 팀수업 심화" },
  { day: 4, start: "18:00", end: "22:00", title: "고1 공통수학", sub: "내신 집중 팀수업 심화+" },
  { day: 5, start: "18:00", end: "22:00", title: "고2,3 확통", sub: "내신 집중 팀수업 실력심화" },
  { day: 6, start: "18:00", end: "22:00", title: "2028 수능대비\n고3 팀 스파르타", sub: "전용 클리닉" },
];

const CURRENT_ROWS: TimetableRow[] = [
  { grade: "고3", name: "팀 스파르타 3기 (2028 수능대비)", day: "월·수·금", time: "9:00 ~ 12:30" },
  { grade: "고3", name: "팀 스파르타 전용 클리닉 (2028 수능대비)", day: "일", time: "18:00 ~ 22:00" },
  { grade: "고2,3", name: "미적분2 특강 기본+ (14강 완성)", day: "화·목", time: "9:00 ~ 13:00" },
  { grade: "고2,3", name: "확통 내신 집중 실력심화", day: "토", time: "18:00 ~ 22:00" },
  { grade: "고2", name: "대수 내신 집중 실력심화", day: "토", time: "9:00 ~ 17:00" },
  { grade: "고2", name: "미적분1 내신 집중 실력심화", day: "일", time: "9:00 ~ 17:00" },
  { grade: "고1,2", name: "대수 특강 실력+ (14강 완성)", day: "월·목", time: "13:00 ~ 17:00" },
  { grade: "고1,2", name: "미적분1 특강 실력+ (14강 완성)", day: "화·금", time: "13:00 ~ 17:00" },
  { grade: "고1,2", name: "확통 특강 실력+ (7강 완성)", day: "수", time: "13:00 ~ 17:00" },
  { grade: "고1", name: "공통수학 내신 집중 심화", day: "월·목", time: "18:00 ~ 22:00" },
  { grade: "고1", name: "공통수학 내신 집중 심화+", day: "화·금", time: "18:00 ~ 22:00" },
];

const CURRENT_NOTES: string[] = [];

const CURRENT_SCHEDULE: Schedule = { events: CURRENT_EVENTS, rows: CURRENT_ROWS, notes: CURRENT_NOTES };

// 예정된 시간표 — from~to(포함) 기간에 자동으로 노출된다. 날짜가 되면 별도 배포 없이도
// (클라이언트에서 오늘 날짜를 계산해) 바로 바뀐다.
type SchedulePeriod = Schedule & { from: string; to: string };

const SCHEDULED_PERIODS: SchedulePeriod[] = [
  {
    from: "2026-11-01",
    to: "2026-12-18",
    events: [
      { day: 0, start: "18:00", end: "20:00", title: "예비고1 월목", sub: "" },
      { day: 0, start: "20:00", end: "22:00", title: "고1 월목", sub: "" },
      { day: 1, start: "18:00", end: "20:00", title: "예비고1 화금", sub: "" },
      { day: 1, start: "20:00", end: "22:00", title: "고1 화금", sub: "" },
      { day: 3, start: "18:00", end: "20:00", title: "예비고1 월목", sub: "" },
      { day: 3, start: "20:00", end: "22:00", title: "고1 월목", sub: "" },
      { day: 4, start: "18:00", end: "20:00", title: "예비고1 화금", sub: "" },
      { day: 4, start: "20:00", end: "22:00", title: "고1 화금", sub: "" },
      { day: 5, start: "9:00", end: "12:00", title: "고2 미적분2", sub: "" },
      { day: 5, start: "13:00", end: "16:00", title: "고2 확률과통계", sub: "" },
      { day: 5, start: "16:00", end: "19:00", title: "고2 미적분2", sub: "" },
      { day: 5, start: "19:00", end: "22:00", title: "고2 미적분1", sub: "" },
      { day: 6, start: "13:00", end: "16:00", title: "고2 확률과통계", sub: "" },
      { day: 6, start: "16:00", end: "19:00", title: "고2 확률과통계", sub: "" },
    ],
    rows: [
      { grade: "예비고1", name: "예비고1 월목", day: "월·목", time: "18:00 ~ 20:00" },
      { grade: "예비고1", name: "예비고1 화금", day: "화·금", time: "18:00 ~ 20:00" },
      { grade: "고1", name: "고1 월목", day: "월·목", time: "20:00 ~ 22:00" },
      { grade: "고1", name: "고1 화금", day: "화·금", time: "20:00 ~ 22:00" },
      { grade: "고2", name: "미적분2", day: "토", time: "9:00 ~ 12:00" },
      { grade: "고2", name: "확률과통계", day: "토", time: "13:00 ~ 16:00" },
      { grade: "고2", name: "미적분2", day: "토", time: "16:00 ~ 19:00" },
      { grade: "고2", name: "미적분1", day: "토", time: "19:00 ~ 22:00" },
      { grade: "고2", name: "확률과통계", day: "일", time: "13:00 ~ 16:00" },
      { grade: "고2", name: "확률과통계", day: "일", time: "16:00 ~ 19:00" },
    ],
    notes: [],
  },
  // 2027 겨울방학 (예비고1·2·3) — 주말 정규 12/19~20 개강, 평일 특강·정규 1/4~1/6 개강
  {
    from: "2026-12-19",
    to: "2027-02-28",
    events: [
      { day: 0, start: "9:00", end: "13:00", title: "2028 수능대비\n팀 스파르타 3기", sub: "예비고3 · 월수금 (1~2월)" },
      { day: 2, start: "9:00", end: "13:00", title: "2028 수능대비\n팀 스파르타 3기", sub: "예비고3 · 월수금 (1~2월)" },
      { day: 4, start: "9:00", end: "13:00", title: "2028 수능대비\n팀 스파르타 3기", sub: "예비고3 · 월수금 (1~2월)" },
      { day: 1, start: "9:00", end: "13:00", title: "미적분2 특강\n기본+", sub: "예비고2,3 · 화목 14회" },
      { day: 3, start: "9:00", end: "13:00", title: "미적분2 특강\n기본+", sub: "예비고2,3 · 화목 14회" },
      { day: 0, start: "13:00", end: "17:00", title: "대수 특강\n실력+", sub: "예비고1,2 · 월목 14회" },
      { day: 3, start: "13:00", end: "17:00", title: "대수 특강\n실력+", sub: "예비고1,2 · 월목 14회" },
      { day: 1, start: "13:00", end: "17:00", title: "미적분1 특강\n실력+", sub: "예비고1,2 · 화금 14회" },
      { day: 4, start: "13:00", end: "17:00", title: "미적분1 특강\n실력+", sub: "예비고1,2 · 화금 14회" },
      { day: 2, start: "13:00", end: "17:00", title: "확통 특강\n실력+", sub: "예비고1,2 · 수 7회" },
      { day: 0, start: "18:00", end: "22:00", title: "공통수학\n팀수업 B", sub: "예비고1 · 월목" },
      { day: 3, start: "18:00", end: "22:00", title: "공통수학\n팀수업 B", sub: "예비고1 · 월목" },
      { day: 1, start: "18:00", end: "22:00", title: "공통수학\n팀수업 A", sub: "예비고1 · 화금" },
      { day: 4, start: "18:00", end: "22:00", title: "공통수학\n팀수업 A", sub: "예비고1 · 화금" },
      { day: 5, start: "9:00", end: "13:00", title: "대수 정규 A", sub: "예비고2 · 실력심화" },
      { day: 5, start: "13:00", end: "17:00", title: "대수 정규 B", sub: "예비고2 · 실력심화" },
      { day: 5, start: "18:00", end: "22:00", title: "기하 특강\n기본+", sub: "예비고2,3 · 10회" },
      { day: 6, start: "9:00", end: "13:00", title: "미적분1 정규 A", sub: "예비고2 · 실력심화" },
      { day: 6, start: "13:00", end: "17:00", title: "미적분1 정규 B", sub: "예비고2 · 실력심화" },
      { day: 6, start: "18:00", end: "22:00", title: "고3 팀수업", sub: "예비고3 · 12월 · 3월~" },
    ],
    rows: [
      { grade: "예비고3", name: "2028 수능대비 팀 스파르타 3기 (1~2월)", day: "월·수·금", time: "9:00 ~ 13:00" },
      { grade: "예비고3", name: "고3 팀수업 (12월 · 3월~)", day: "일", time: "18:00 ~ 22:00" },
      { grade: "예비고2,3", name: "미적분2 특강 기본+ (14회)", day: "화·목", time: "9:00 ~ 13:00" },
      { grade: "예비고2,3", name: "기하 특강 기본+ (10회)", day: "토", time: "18:00 ~ 22:00" },
      { grade: "예비고2", name: "대수 내신 집중 팀수업 A", day: "토", time: "9:00 ~ 13:00" },
      { grade: "예비고2", name: "대수 내신 집중 팀수업 B", day: "토", time: "13:00 ~ 17:00" },
      { grade: "예비고2", name: "미적분1 내신 집중 팀수업 A", day: "일", time: "9:00 ~ 13:00" },
      { grade: "예비고2", name: "미적분1 내신 집중 팀수업 B", day: "일", time: "13:00 ~ 17:00" },
      { grade: "예비고1,2", name: "대수 특강 실력+ (14회)", day: "월·목", time: "13:00 ~ 17:00" },
      { grade: "예비고1,2", name: "미적분1 특강 실력+ (14회)", day: "화·금", time: "13:00 ~ 17:00" },
      { grade: "예비고1,2", name: "확통 특강 실력+ (7회)", day: "수", time: "13:00 ~ 17:00" },
      { grade: "예비고1", name: "공통수학 내신 집중 팀수업 A", day: "화·금", time: "18:00 ~ 22:00" },
      { grade: "예비고1", name: "공통수학 내신 집중 팀수업 B", day: "월·목", time: "18:00 ~ 22:00" },
    ],
    notes: [
      "주말 정규·기하 특강은 12/19(토)·12/20(일) 개강, 평일 특강·공통수학 팀수업은 1/4~1/6 개강",
      "팀 스파르타 3기는 12월(12/20·12/27)과 3월부터는 일요일 18:00~22:00, 1~2월 방학에는 월수금 오전에 진행",
    ],
  },
];

function toDateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// 오늘 날짜에 맞는 시간표를 고른다. 정해진 기간 이전이면 현재 시간표, 기간 중이면 그 기간 시간표,
// 마지막 기간 이후(다음 기간이 아직 안 잡혔을 때)면 최신 기간을 계속 보여준다(옛 시간표로 되돌아가지 않도록).
function getActiveSchedule(now: Date): Schedule {
  const today = toDateKey(now);
  const period = SCHEDULED_PERIODS.find((p) => today >= p.from && today <= p.to);
  if (period) return period;
  const first = SCHEDULED_PERIODS[0];
  if (!first || today < first.from) return CURRENT_SCHEDULE;
  return SCHEDULED_PERIODS[SCHEDULED_PERIODS.length - 1];
}

const START_HOUR = 9;
const END_HOUR = 22;
const SLOT_MIN = 30;
const SLOT_COUNT = ((END_HOUR - START_HOUR) * 60) / SLOT_MIN;
const ROW_PX = 22;

function toMinutes(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
// 9:00 기준 경과 슬롯 수(30분=1) — 정수로 안 떨어지는 시각(11:50 등)도 그대로 소수로 반환.
// px 위치 계산에만 쓰므로 정수일 필요가 없다 (CSS grid-row 라인 번호는 정수만 되고, 이게 예전 버그 원인이었다).
function slotOffset(t: string) {
  return (toMinutes(t) - START_HOUR * 60) / SLOT_MIN;
}
function fmtMin(m: number) {
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
const SLOTS = Array.from({ length: SLOT_COUNT }, (_, i) => {
  const startMin = START_HOUR * 60 + i * SLOT_MIN;
  return { start: fmtMin(startMin), end: fmtMin(startMin + SLOT_MIN) };
});

function TimetableGrid({ events }: { events: TimetableEvent[] }) {
  const bodyHeight = SLOT_COUNT * ROW_PX;

  return (
    <div className="overflow-hidden rounded-2xl border border-zinc-200 text-xs">
      {/* 헤더 */}
      <div className="flex">
        <div className="w-[76px] shrink-0 border-b border-zinc-200 bg-zinc-50" />
        {DAYS.map((d) => (
          <div
            key={d}
            className="flex-1 flex items-center justify-center border-b border-l border-zinc-200 bg-zinc-50 py-2 text-sm font-bold text-zinc-700"
          >
            {d}
          </div>
        ))}
      </div>

      <div className="flex">
        {/* 시간축 라벨 */}
        <div className="w-[76px] shrink-0">
          {SLOTS.map((slot, i) => (
            <div
              key={i}
              className="flex items-center justify-center gap-1 border-b border-zinc-100 text-[9px] text-zinc-400 tabular-nums"
              style={{ height: ROW_PX }}
            >
              <span>{slot.start}</span>
              <span>{slot.end}</span>
            </div>
          ))}
        </div>

        {/* 요일 컬럼 — 배경 격자(flow) + 수업 블록(절대 위치, px 기반이라 11:50처럼 30분 경계가 아닌 시각도 정확히 맞는다) */}
        {DAYS.map((_, di) => (
          <div key={di} className="relative flex-1 border-l border-zinc-100" style={{ height: bodyHeight }}>
            {SLOTS.map((_, i) => (
              <div key={i} className="border-b border-zinc-100" style={{ height: ROW_PX }} />
            ))}
            {events.filter((ev) => ev.day === di).map((ev, i) => {
              // 위아래로 살짝 여백을 둬서 바로 이어지는 블록끼리 안 붙어보이게 한다
              const top = slotOffset(ev.start) * ROW_PX + 2;
              const height = Math.max((slotOffset(ev.end) - slotOffset(ev.start)) * ROW_PX - 4, 4);
              return (
                <div
                  key={i}
                  className="absolute inset-x-0.5 flex flex-col items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-1 text-center overflow-hidden"
                  style={{ top, height }}
                >
                  {ev.title.split("\n").map((line, li) => (
                    <p key={li} className="text-[11px] font-bold text-zinc-900 break-keep leading-tight">{line}</p>
                  ))}
                  {ev.sub && ev.sub.split(" · ").map((line, li) => (
                    <p key={li} className="text-[10px] text-emerald-700 break-keep leading-tight">{line}</p>
                  ))}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TimetableSection() {
  // SSR/빌드 시점엔 항상 CURRENT_SCHEDULE로 렌더(정적 페이지라 배포 시점 날짜로 굳어있음) —
  // 마운트 직후 클라이언트의 실제 오늘 날짜로 다시 계산해서, 재배포 없이도 기간이 되면 바로 바뀐다.
  const [schedule, setSchedule] = useState<Schedule>(CURRENT_SCHEDULE);
  useEffect(() => {
    // ?asOf=2026-11-15 처럼 붙이면 그 날짜 기준으로 미리보기 가능 (테스트용, 없으면 실제 오늘 날짜 사용)
    const asOf = new URLSearchParams(window.location.search).get("asOf");
    const now = asOf ? new Date(asOf) : new Date();
    requestAnimationFrame(() => setSchedule(getActiveSchedule(now)));
  }, []);

  return (
    <section className="w-full py-14 md:py-24 bg-white overflow-hidden" id="timetable">
      <div className="container max-w-5xl mx-auto px-4">
        <motion.div
          className="text-center mb-12 md:mb-16"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <span className="text-emerald-600 font-bold tracking-tight text-sm uppercase mb-4 block">
            Timetable
          </span>
          <h2 className="text-4xl md:text-5xl font-black tracking-tighter text-zinc-950 mb-6 break-keep">
            주간 시간표
          </h2>
        </motion.div>

        {/* 데스크탑 · 태블릿: 표 이미지 준비되면 이미지로, 아니면 반응형 그래픽 */}
        <div className="hidden sm:block">
          {TIMETABLE_IMAGE ? (
            <img src={TIMETABLE_IMAGE} alt="주간 시간표" className="w-full h-auto rounded-2xl border border-zinc-200" />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[720px]">
                <TimetableGrid events={schedule.events} />
              </div>
            </div>
          )}
        </div>

        {/* 모바일: 블록으로 나열 */}
        <div className="sm:hidden space-y-6">
          {Object.entries(
            schedule.rows.reduce<Record<string, TimetableRow[]>>((acc, row) => {
              (acc[row.grade] ??= []).push(row);
              return acc;
            }, {}),
          ).map(([grade, rows]) => (
            <div key={grade}>
              <p className="text-sm font-black text-zinc-950 mb-2">{grade}</p>
              <div className="space-y-2">
                {rows.map((row, i) => (
                  <div key={i} className="rounded-xl border border-zinc-200 px-4 py-3.5 flex items-center justify-between gap-3">
                    <p className="font-bold text-zinc-950 text-sm break-keep">{row.name}</p>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-emerald-600">{row.day}</p>
                      <p className="text-xs text-zinc-500">{row.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* 안내사항 */}
        {schedule.notes.length > 0 && (
          <div className="mt-8 rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
            <ol className="space-y-1.5">
              {schedule.notes.map((note, i) => (
                <li key={i} className="flex gap-2 text-xs leading-relaxed text-zinc-500 break-keep">
                  <span className="shrink-0 font-bold text-zinc-400">{i + 1}.</span>
                  {note}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
