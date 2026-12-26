// 급여내역 저장 모양·엑셀 내보내기·계산기 연동 테스트 (가짜 자료)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readWorkbook } from "../lib/xlsx/workbook.ts";
import { analyzeWorkbook } from "../lib/payroll/analyze.ts";
import { displayCell } from "../lib/payroll/display.ts";
import { payrollXlsx } from "../lib/payroll/export.ts";
import { mergeDc, nontaxOf, retireMonths, type LatestLine } from "../lib/payroll/link.ts";
import { decodeSheet, encodeSheet, keyColumns, sheetHash, sheetLines, sheetProblems } from "../lib/payroll/store.ts";
import { filterByName, matchFilter, sortRows } from "../lib/payroll/view.ts";
import { dcProblem, lastPaidMonth, emptyDc, payOf } from "../lib/dc.ts";
import { yearEndRows, yearEndXlsx } from "../lib/payroll/yearEnd.ts";
import { nhisSettle } from "../lib/nhis.ts";
import { monthsBetween, periodsText } from "../lib/period.ts";
import { sampleXlsx } from "./helpers/samplePayroll.ts";

const load = async (o?: Parameters<typeof sampleXlsx>[0], name = "가나의원_급여_ver2.xlsx") => analyzeWorkbook(await readWorkbook(sampleXlsx(o)), name)[0];

test("저장 모양: 되돌리면 값·헤더가 같고, 주민번호 뒷자리는 어디에도 남지 않는다", async () => {
  const s = await load();
  const enc = encodeSheet(s), text = JSON.stringify(enc);
  assert.doesNotMatch(text, /\d{6}-?[1-8]\d{6}/);
  const back = decodeSheet(JSON.parse(text));
  assert.deepEqual(back.columns, s.columns);
  assert.deepEqual(back.grid.map((g) => ({ ...g })), s.grid);
  const gross = keyColumns(s).gross!.col, rrn = keyColumns(s).rrn!.col;
  assert.deepEqual(back.rows.map((r) => r.cells[gross]?.value), s.rows.map((r) => r.cells[gross]?.value));
  assert.equal(back.totalsRow!.cells[gross]!.value, s.totalsRow!.cells[gross]!.value);
  assert.equal(back.rows[0].cells[rrn]!.value, "900101-1******");
});

test("내용 비교 값은 파일 이름이 달라도 같고, 금액이 바뀌면 달라진다", async () => {
  const h = async (o?: Parameters<typeof sampleXlsx>[0], n?: string) => sheetHash(encodeSheet(await load(o, n)));
  assert.equal(await h(), await h(undefined, "다른이름.xlsx"));
  assert.notEqual(await h(), await h({ raise: 1000 }));
});

test("근로자 요약: 지급합계·보험료·입사일·주민번호, 숫자로 저장된 주민번호도 가린다", async () => {
  const s = await load(), l = sheetLines(s);
  assert.deepEqual([l[0].name, l[0].rrn, l[0].hire, l[0].gross, l[0].health, l[0].ltc], ["김하나", "900101-1234567", "2024-03-01", 3200000, 107850, 14170]);
  assert.deepEqual(sheetProblems(s), []);
  const col = keyColumns(s).rrn!;
  const cell = { value: 0, formula: false, hasValue: true, numFmt: "General", numFmtId: 0 };
  // 13자리 숫자(900101-1234567)는 쉼표 금액으로 새지 않고, 앞자리 0이 빠진 숫자도 되살린다
  const show = (value: number) => displayCell({ ...cell, value }, { ...col, kind: "number" }, { showZero: false, showRrn: false }).text;
  assert.equal(show(9001011234567), "900101-1******");
  assert.equal(show(101014234567), "010101-4******");
});

test("엑셀 내보내기: 다시 읽어도 회원사·귀속연월·금액·다단 헤더가 같다", async () => {
  const s = await load();
  const bytes = payrollXlsx(s, s.columns.map((c) => c.col), s.rows, { company: "가나의원", showRrn: false });
  const [b] = analyzeWorkbook(await readWorkbook(bytes), "x.xlsx");
  assert.deepEqual([b.meta.company, b.meta.period, b.meta.payType], ["가나의원", "2026-11", "월급제"]);
  assert.deepEqual(b.columns.map((c) => [c.path, c.label]), s.columns.map((c) => [c.path, c.label]));
  assert.deepEqual(sheetLines(b).map((x) => [x.name, x.gross, x.health]), sheetLines(s).map((x) => [x.name, x.gross, x.health]));
  assert.deepEqual(b.checks, []);
  assert.match(String(b.rows[0].cells[keyColumns(b).rrn!.col]!.value), /\*{6}$/);
});

test("정렬·필터: 빈칸은 맨 뒤, 금액 비교, 이름 검색", async () => {
  const s = await load(), k = keyColumns(s), opt = { showZero: false, showRrn: false };
  const names = (rows: typeof s.rows) => rows.map((r) => r.cells[k.name!.col]!.value);
  assert.deepEqual(names(sortRows(s.rows, { col: k.gross!.col, dir: 1 }, k.gross!, opt)), ["이두리", "박세찬", "김하나"]);
  assert.deepEqual(names(filterByName(s.rows, s.columns, "하 나")), ["김하나"]);
  const c = s.rows[0].cells[k.gross!.col];
  assert.equal(matchFilter(c, "3,200,000", ">=3,200,000"), true);
  assert.equal(matchFilter(c, "3,200,000", "<0"), false);
  assert.equal(matchFilter(undefined, "", "=0"), true);
  assert.equal(matchFilter(c, "3,200,000", "3200"), true);
});

const line = (o: Partial<LatestLine>): LatestLine => ({ id: 1, employee_id: "a", name: "김하나", period: "2026-01", pay_type: "", gross: 0, health: 0, ltc: 0, items: [], ...o });
test("DC형 연동: 같은 달 유형별 금액은 더하고, 납입액은 기존 공식 그대로", () => {
  const emp = [{ id: "a", name: "김하나", rrn_masked: "900101-1******", hire_date: "2024-03-01", leave_date: null }];
  const d = mergeDc(emptyDc(), [line({ gross: 3000000 }), line({ gross: 100001, pay_type: "시급제" }), line({ period: "2025-12", gross: 2000000 }), line({ period: "2025-11", gross: null })], emp);
  assert.equal(d.start, 2024); // 가장 이른 입사년도부터
  assert.equal(d.workers.length, 1);
  assert.deepEqual(d.wages[d.workers[0].id], { 2026: { 1: 3100001 }, 2025: { 12: 2000000 } });
  assert.equal(payOf(d.wages, d.workers[0], 2026), Math.ceil(3100001 / 12));
  assert.equal(d.workers[0].hired, "20240301");
  // 동명이인은 근로자 id로 따로 둔다
  const two = mergeDc(emptyDc(), [line({ gross: 1 }), line({ employee_id: "b", gross: 2 })], [...emp, { ...emp[0], id: "b" }]);
  assert.equal(two.workers.length, 2);
});

test("퇴직정산 연동: 비과세 항목과 월별 합계", () => {
  const items = [{ p: "지급", l: "식 대", v: 200000 }, { p: "지급", l: "기본급", v: 3000000 }];
  assert.deepEqual(nontaxOf(items, ["식대"]).map((i) => i.v), [200000]);
  assert.deepEqual(nontaxOf([{ p: "", l: "비과세", v: 5 }, ...items], []).map((i) => i.v), [5]);
  const m = retireMonths([line({ period: "2026-02", gross: 3200000, health: null, items }), line({ gross: 1000 }), line({ period: "2025-02", gross: 9 })], 2026, ["식대"]);
  assert.deepEqual(m, [{ month: 1, gross: 1000, nontax: 0, health: 0, ltc: 0 }, { month: 2, gross: 3200000, nontax: 200000, health: null, ltc: 0 }]);
});

test("DC형: 입사일부터 급여내역이 다 있어야 계산한다", () => {
  const w = { id: "a", name: "가", rrn: "", hired: "20251115", left: "" };
  const wages = { a: { 2025: { 11: 1, 12: 1 }, 2026: { 1: 1, 3: 0 } } };
  assert.equal(lastPaidMonth(wages), "2026-03");
  assert.equal(dcProblem(wages, w, 2025, "2026-03"), "2026년 2월 급여내역 없음");
  assert.equal(dcProblem(wages, { ...w, left: "20260110" }, 2025, "2026-03"), "");
  assert.equal(dcProblem(wages, { ...w, hired: "20250901" }, 2025, "2026-01"), "2025년 9~10월 급여내역 없음");
  assert.equal(dcProblem(wages, { ...w, hired: "20200901" }, 2026, "2026-01"), ""); // 시작년도 전은 보지 않는다
  assert.match(dcProblem(wages, { ...w, hired: "" }, 2025, "2026-01"), /입사일/);
});
test("빠진 달 문구", () => {
  assert.deepEqual(monthsBetween("2025-11", "2026-02"), ["2025-11", "2025-12", "2026-01", "2026-02"]);
  assert.deepEqual(monthsBetween("2026-02", "2026-01"), []);
  assert.equal(periodsText(["2025-01", "2025-02", "2025-12", "2026-01", "2026-05"]), "2025년 1~2월, 2025년 12월~2026년 1월, 2026년 5월");
});

test("연말정산: 재직자만, 그해 근무한 달이 다 있어야 계산한다", async () => {
  const e = (id: string, hire: string | null, leave: string | null = null) => ({ id, name: id, rrn_masked: "", hire_date: hire, leave_date: leave });
  const months = (id: string, from: number) => Array.from({ length: 13 - from }, (_, i) => line({ employee_id: id, period: `2026-${String(from + i).padStart(2, "0")}`, gross: 3000000, health: 107000, ltc: 14000, items: [{ p: "", l: "식대", v: 200000 }] }));
  const all = [e("전체", "2020-01-01"), e("중도", "2026-03-02"), e("빠짐", "2020-01-01"), e("입사일없음", null), e("퇴사", "2020-01-01", "2026-12-31"), e("다음해퇴사", "2020-01-01", "2027-01-05"), e("다음해입사", "2027-01-02")];
  const rows = yearEndRows(all, [...months("전체", 1), ...months("중도", 3), ...months("빠짐", 1).filter((l) => l.period !== "2026-05"), ...months("입사일없음", 1), ...months("퇴사", 1), ...months("다음해퇴사", 1)], 2026, ["식대"]);
  assert.deepEqual(rows.map((r) => [r.name, r.problem]), [["전체", ""], ["중도", ""], ["빠짐", "2026년 5월 급여내역 없음"], ["입사일없음", "입사일 없음"], ["다음해퇴사", ""]]);
  assert.deepEqual([rows[0].total, rows[0].months, rows[0].paidHealth], [33600000, 12, 1284000]);
  const r = nhisSettle({ retire: false, year: 2026, hired: "20260302", lost: "", total: 28000000, months: 10, paidHealth: 1070000, paidLtc: 140000 });
  assert.deepEqual([rows[1].health, rows[1].ltc], [r.health, r.ltc]);
  assert.equal(r.calMonth, 9); // 2일 입사면 다음 달부터 부과
  const back = await readWorkbook(yearEndXlsx(rows, "가나의원", 2026)); assert.ok(back);
  assert.match(yearEndRows([e("앞섬", "2026-03-02")], months("앞섬", 2), 2026, [])[0].problem, /입사일보다 앞선 2026년 2월/);
});
