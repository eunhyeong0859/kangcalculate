// 퇴직연금(DC형) 납입액 산정: 시작년도부터 10개 연도, 연도마다 1~12월 임금을 더해 임금총액,
// 퇴직연금 납입액 = ROUNDUP(임금총액 / 12, 0), 근로자별 10개 연도 납입액 합계.
import { digits } from "./format.ts";
import { monthOf, monthsBetween, periodsText } from "./period.ts";

export const DC_YEARS = 10;

export interface Worker {
  id: string;
  name: string;
  rrn: string;
  hired: string;
  left: string;
}
export type Wages = Record<string, Record<number, Record<number, number>>>;
export type DcTab = "list" | number;
export interface DcState {
  start: number | null;
  workers: Worker[];
  wages: Wages;
  tab: DcTab;
}

export const emptyDc = (): DcState => ({ start: null, workers: [], wages: {}, tab: "list" });
export const newWorker = (init: Partial<Worker> = {}): Worker => ({
  id: "w" + crypto.randomUUID(),
  name: "",
  rrn: "",
  hired: "",
  left: "",
  ...init,
});

export const dcYears = (start: number | null): number[] =>
  start ? Array.from({ length: DC_YEARS }, (_, i) => start + i) : [];

export const wageOf = (wages: Wages, w: Worker, y: number, m: number): number | null =>
  wages[w.id]?.[y]?.[m] ?? null;

export const totalOf = (wages: Wages, w: Worker, y: number): number | null => {
  const o = wages[w.id]?.[y];
  if (!o) return null;
  const v = Object.values(o);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

export const payOf = (wages: Wages, w: Worker, y: number): number | null => {
  const t = totalOf(wages, w, y);
  return t == null ? null : Math.ceil(t / 12);
};

export const paySum = (wages: Wages, w: Worker, years: number[]): number =>
  years.reduce((s, y) => s + (payOf(wages, w, y) || 0), 0);

export const yearHas = (workers: Worker[], wages: Wages, y: number): boolean =>
  workers.some((w) => totalOf(wages, w, y) != null);

export const monthTotal = (workers: Worker[], wages: Wages, y: number, m: number): number | null => {
  const v = workers.map((w) => wageOf(wages, w, y, m)).filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

/** 임금이 입력된 가장 최근 달 ("YYYY-MM", 없으면 "") */
export const lastPaidMonth = (wages: Wages): string => {
  let top = "";
  for (const years of Object.values(wages)) for (const [y, ms] of Object.entries(years)) for (const m of Object.keys(ms)) {
    const p = `${y}-${m.padStart(2, "0")}`;
    if (p > top) top = p;
  }
  return top;
};

/** 납입액을 계산할 수 없는 이유 (계산할 수 있으면 "").
 *  입사한 달(시작년도보다 먼저 입사했으면 시작년도 1월)부터 퇴사한 달(재직 중이면 가장 최근 급여 달)까지 임금이 모두 있어야 한다 */
export function dcProblem(wages: Wages, w: Worker, start: number | null, latest: string): string {
  const hired = monthOf(digits(w.hired));
  if (!hired) return "입사일이 없어 계산할 수 없음";
  if (!start || !latest) return "급여내역이 없어 계산할 수 없음";
  const left = monthOf(digits(w.left)), first = `${start}-01`, end = `${start + DC_YEARS - 1}-12`;
  const to = left || latest;
  const need = monthsBetween(hired > first ? hired : first, to < end ? to : end);
  const lack = need.filter((p) => wageOf(wages, w, +p.slice(0, 4), +p.slice(5)) == null);
  return lack.length ? `${periodsText(lack)} 급여내역 없음` : "";
}

// 임금 한 칸을 바꾼 새 wages (빈 값이면 지운다)
export function withWage(wages: Wages, id: string, y: number, m: number, raw: string): Wages {
  const d = digits(raw);
  const byYear = { ...(wages[id] ?? {}) };
  const byMonth = { ...(byYear[y] ?? {}) };
  if (d === "") delete byMonth[m];
  else byMonth[m] = Number(d);
  byYear[y] = byMonth;
  return { ...wages, [id]: byYear };
}
