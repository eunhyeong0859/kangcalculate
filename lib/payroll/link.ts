// 저장된 급여내역을 기존 계산기(DC형·퇴직정산)의 입력으로 바꾼다. 계산 공식은 lib/dc.ts·lib/nhis.ts를 그대로 쓴다.

import { DC_YEARS, type DcState, type Worker } from "../dc.ts";
import type { PayItem } from "./store.ts";

export const DEFAULT_NONTAX = ["식대"];

export interface LatestLine {
  id: number;
  employee_id: string | null;
  name: string;
  period: string;
  pay_type: string;
  gross: number | null;
  health: number | null;
  ltc: number | null;
  items: PayItem[];
}
export interface EmployeeLite {
  id: string;
  name: string;
  rrn_masked: string;
  hire_date: string | null;
  leave_date: string | null;
}

const squash = (s: string) => s.replace(/\s+/g, "");
const ymd = (iso: string | null) => (iso ?? "").replace(/-/g, "");
const personOf = (l: LatestLine) => l.employee_id ?? "name:" + squash(l.name);

/** 급여내역 → DC형 근로자·월별 임금. 이미 입력된 달은 급여내역 값으로 바꾸고, 급여내역에 없는 달은 그대로 둔다 */
export function mergeDc(d: DcState, lines: LatestLine[], employees: EmployeeLite[], rrns?: Map<string, string>): DcState {
  const paid = lines.filter((l) => l.gross != null);
  if (!paid.length) return d;
  const ys = paid.map((l) => +l.period.slice(0, 4));
  const byId = new Map(employees.map((e) => [e.id, e]));
  // 시작년도: 급여내역이 있는 근로자 중 가장 이른 입사년도 (10년 안에서)
  const hiredYears = paid.flatMap((l) => { const y = +(byId.get(l.employee_id ?? "")?.hire_date ?? "").slice(0, 4); return y > 1900 ? [y] : []; });
  const start = d.start ?? Math.max(Math.min(...ys, ...hiredYears), Math.max(...ys) - DC_YEARS + 1);
  const workers = [...d.workers];
  const wages = { ...d.wages };
  // 월급제·시급제처럼 같은 달 자료가 여럿이면 더한다
  const sums = new Map<string, Map<string, number>>();
  const names = new Map<string, string>();
  for (const l of paid) {
    const y = +l.period.slice(0, 4);
    if (y < start || y >= start + DC_YEARS) continue;
    const p = personOf(l);
    names.set(p, l.name);
    const m = sums.get(p) ?? new Map<string, number>();
    m.set(l.period, (m.get(l.period) ?? 0) + l.gross!);
    sums.set(p, m);
  }
  const order = [...sums.keys()].sort((a, b) => names.get(a)!.localeCompare(names.get(b)!, "ko"));
  for (const p of order) {
    const e = byId.get(p);
    const id = "p" + p;
    const name = e?.name ?? names.get(p)!;
    let i = workers.findIndex((w) => w.id === id);
    // PDF로 먼저 등록한 같은 이름은 한 사람일 때만 이어 쓴다
    if (i < 0) {
      const same = workers.flatMap((w, j) => (!w.id.startsWith("p") && squash(w.name) === squash(name) ? [j] : []));
      const twins = order.filter((q) => squash(byId.get(q)?.name ?? names.get(q)!) === squash(name)).length;
      if (same.length === 1 && twins === 1) i = same[0];
    }
    const cur: Worker = i >= 0 ? workers[i] : { id, name, rrn: "", hired: "", left: "" };
    const w: Worker = {
      ...cur,
      rrn: rrns?.get(p) ?? (cur.rrn || e?.rrn_masked || ""),
      hired: cur.hired || ymd(e?.hire_date ?? null),
      left: cur.left || ymd(e?.leave_date ?? null),
    };
    if (i >= 0) workers[i] = w; else workers.push(w);
    const mine = { ...(wages[w.id] ?? {}) };
    for (const [period, v] of sums.get(p)!) {
      const y = +period.slice(0, 4);
      mine[y] = { ...(mine[y] ?? {}), [+period.slice(5)]: v };
    }
    wages[w.id] = mine;
  }
  return { ...d, start, workers, wages };
}

/** 비과세: 항목명이 목록에 있거나 '비과세' 분류 아래에 있는 지급항목. 따로 없으면 '비과세'라고 적힌 열 */
export function nontaxOf(items: PayItem[], names: string[]): PayItem[] {
  const set = new Set(names.map(squash));
  const hit = items.filter((i) => set.has(squash(i.l)) || (/비과세/.test(i.p) && !/^비과세/.test(squash(i.l))));
  return hit.length ? hit : items.filter((i) => /^비과세/.test(squash(i.l)));
}

export interface RetireMonth { month: number; gross: number | null; nontax: number; health: number | null; ltc: number | null }
/** 한 사람의 정산년도 월별 금액 */
export function retireMonths(lines: LatestLine[], year: number, nontax: string[]): RetireMonth[] {
  const add = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
  const out = new Map<number, RetireMonth>();
  for (const l of lines) {
    if (+l.period.slice(0, 4) !== year) continue;
    const month = +l.period.slice(5);
    const cur = out.get(month) ?? { month, gross: null, nontax: 0, health: null, ltc: null };
    out.set(month, {
      month,
      gross: add(cur.gross, l.gross),
      nontax: cur.nontax + nontaxOf(l.items, nontax).reduce((s, i) => s + i.v, 0),
      health: add(cur.health, l.health),
      ltc: add(cur.ltc, l.ltc),
    });
  }
  return [...out.values()].sort((a, b) => a.month - b.month);
}
