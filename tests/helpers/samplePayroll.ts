// 다단 헤더가 있는 가짜 급여내역 엑셀
import { makeXlsx, type TCell } from "./makeXlsx.ts";

export interface SamplePerson { name: string; rrn: string; hired: number; base: number; meal?: number; deduct?: number; health: number; ltc: number }
export const PEOPLE: SamplePerson[] = [
  { name: "김하나", rrn: "900101-1234567", hired: 20240301, base: 3000000, meal: 200000, health: 107850, ltc: 14170 },
  { name: "이두리", rrn: "850505-2345678", hired: 20230102, base: 2200000, meal: 200000, deduct: -120000, health: 79090, ltc: 10390 },
  { name: "박세찬", rrn: "010203-3456789", hired: 20260201, base: 2500000, meal: 200000, health: 89870, ltc: 11800 },
];

export function sampleXlsx(o: { company?: string; period?: string; type?: string; raise?: number; people?: SamplePerson[]; badTotal?: boolean } = {}): Uint8Array {
  const { company = "가나의원", period = "2026-11", type = "월급제", raise = 0, people = PEOPLE, badTotal } = o;
  const [y, m] = period.split("-");
  const rows: TCell[][] = [
    [`${y}년 ${+m}월 ${type} 급여내역`],
    [`회사명: ${company}`],
    ["순번", "성명", "주민등록번호", "입사일", "지급내역", null, null, null, "지급합계", "공제내역", null, null, "공제합계", "차인지급액"],
    [null, null, null, null, "기본급", "식대", "연장수당", "기타조정", null, "건강보험", "장기요양", "소득세", null, null],
  ];
  const n = 14;
  const sums = Array<number>(n).fill(0);
  people.forEach((p, i) => {
    const base = p.base + raise, meal = p.meal ?? 0, adj = p.deduct ?? 0;
    const gross = base + meal + adj, tax = Math.floor(base * 0.03 / 10) * 10, ded = p.health + p.ltc + tax;
    const row: TCell[] = [i + 1, p.name, p.rrn, p.hired, base, meal, 0, adj, gross, p.health, p.ltc, tax, ded, gross - ded];
    row.forEach((v, c) => { if (c > 3) sums[c] += v as number; });
    rows.push(row);
  });
  if (badTotal) sums[8] += 1000;
  rows.push(["합계", null, null, null, ...sums.slice(4)]);
  const styles = [[], [], Array(n).fill(1), Array(n).fill(1)] as number[][];
  const one = ["A", "B", "C", "D", "I", "M", "N"].map((c) => `${c}3:${c}4`);
  return makeXlsx([{ name: `${+m}월 ${type}`, rows, styles, merges: [...one, "E3:H3", "J3:L3"] }]);
}
