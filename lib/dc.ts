// 퇴직연금(DC형) 납입액 산정: 시작년도부터 10개 연도, 연도마다 1~12월 임금을 더해 임금총액,
// 퇴직연금 납입액 = ROUNDUP(임금총액 / 12, 0), 근로자별 10개 연도 납입액 합계.
import { digits } from "./format";
import type { Version } from "./version";

export const DC_YEARS = 10;

export interface Worker {
  id: string;
  name: string;
  rrn: string;
  hired: string;
  left: string;
}
export type Wages = Record<string, Record<number, Record<number, number>>>;
/** 명세서로 채운 칸이 어느 파일의 몇 버전에서 왔는지 (열쇠: 근로자 id|연도|월) */
export type WageSrc = Record<string, { fileId: number; ver: Version }>;
export const srcKey = (id: string, y: number, m: number) => `${id}|${y}|${m}`;
export type DcTab = "list" | number;
export interface DcState {
  start: number | null;
  workers: Worker[];
  wages: Wages;
  src: WageSrc;
  tab: DcTab;
}

export const emptyDc = (): DcState => ({ start: null, workers: [], wages: {}, src: {}, tab: "list" });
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
