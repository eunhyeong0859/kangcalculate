// 급여내역 엑셀 분석 테스트: node --test (npm test)
// 실제 첨부파일 검증은 PAYROLL_SAMPLE 환경변수로 파일 경로를 줄 때만 돈다 (개인정보가 있어 저장소에 넣지 않음).

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { readWorkbook } from "../lib/xlsx/workbook.ts";
import { renderDigitsFormat } from "../lib/xlsx/numfmt.ts";
import { analyzeWorkbook, cellHasData } from "../lib/payroll/analyze.ts";
import { displayCell, formatAmount, maskRrn } from "../lib/payroll/display.ts";
import { buildHeaderRows } from "../lib/payroll/headers.ts";
import { pickLatest } from "../lib/payroll/latest.ts";
import type { PayrollColumn, PayrollSheet, RawCell } from "../lib/payroll/types.ts";
import { makeXlsx, type TCell } from "./helpers/makeXlsx.ts";

const raw = (value: RawCell["value"], extra: Partial<RawCell> = {}): RawCell => ({ value, formula: false, hasValue: value != null, numFmt: "General", numFmtId: 0, ...extra });
const usedCols = (s: PayrollSheet) => s.columns.filter((c) => c.used || c.total);
const byLabel = (s: PayrollSheet, label: string) => s.columns.find((c) => c.label.replace(/\s/g, "") === label)!;

test("값 없음 판정: 빈칸·공백·'-'·0·'0'·수식 결과 0/빈 문자열은 값 없음, 음수·글자는 값 있음", () => {
  for (const v of [null, "", "  ", "-", 0, "0", "0.00"]) assert.equal(cellHasData(raw(v)), false, JSON.stringify(v));
  assert.equal(cellHasData(raw(0, { formula: true })), false);
  assert.equal(cellHasData(raw("", { formula: true })), false);
  assert.equal(cellHasData(undefined), false);
  for (const v of [-120000, 1500000, "월급1", "○"]) assert.equal(cellHasData(raw(v)), true, JSON.stringify(v));
  // 수식인데 결과가 저장되지 않은 셀은 0원으로 치지 않는다
  assert.equal(cellHasData({ value: null, formula: true, hasValue: false, numFmt: "General", numFmtId: 0 }), "unknown");
});

test("표시: 0원·'-'·null은 빈칸, 금액은 쉼표, 음수 유지, 주요 합계는 0도 표시, 주민번호 가림", () => {
  assert.equal(formatAmount(1500000, false), "1,500,000");
  assert.equal(formatAmount(-120000, false), "-120,000");
  assert.equal(formatAmount(0, false), "");
  assert.equal(formatAmount(0, true), "0");
  const amount: PayrollColumn = { col: 1, letter: "A", label: "x", sub: "", path: [], role: "amount", kind: "number", used: true, total: false, emphasis: false, uncomputed: 0 };
  const total: PayrollColumn = { ...amount, role: "total", total: true, emphasis: true };
  const opt = { showZero: false, showRrn: false };
  assert.equal(displayCell(raw(0), amount, opt).text, "");
  assert.equal(displayCell(raw("-"), amount, opt).text, "");
  assert.equal(displayCell(undefined, amount, opt).text, "");
  assert.deepEqual(displayCell(raw(-120000), amount, opt), { text: "-120,000", negative: true });
  assert.equal(displayCell(raw(0), total, opt).text, "0");
  assert.equal(maskRrn("990101-1234567"), "990101-1******");
  assert.equal(renderDigitsFormat(202611, `####"년  "##"월  급여내역 (월급제)"`), "2026년  11월  급여내역 (월급제)");
});

// ── 다른 회원사(B): 항목 구성·순서·헤더 방식(실제 병합 + 선택 영역의 가운데로)이 다른 엑셀
const H = 1, G = 2; // 헤더 칸, 헤더 그룹 칸
function bSheet(opts: { version?: string; wrongTotal?: boolean } = {}) {
  const rows: TCell[][] = [
    ["2026년 10월 급여대장(시급제)"],
    ["회사명: B의원"],
    [],
    ["인적사항", null, "지급항목", null, null, null, null, null, "지급합계", "공제", null, "공제합계", "차인지급액"],
    ["순번", "성명", "기본급", "차량유지비", "직책수당", "야간수당", "상여조정", "미사용수당", null, "소득세", "미처방공제", null, null],
    [1, "김가", 2000000, 200000, 0, 50000, 100000, 0, 2350000, 30000, "-", 30000, 2320000],
    [2, "이나", 1800000, 0, 150000, 0, -100000, "", 1850000, 20000, { f: "SUM(Z1)" }, 20000, 1830000],
    [3, "박다", 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // 무급휴직: 지급합계 0원이어도 남긴다
    [4, null, null, null, null, null, null, null, null, null, null, null, null], // 순번만 있는 줄
    [{ f: "ROW()-5", v: 5 }, { f: `IF(1,"","")`, v: "" }, { f: "0", v: 0 }, null, null, null, null, null, { f: "0", v: 0 }], // 수식만 있는 줄
    ["합계", null, 3800000, 200000, opts.wrongTotal ? 150001 : 150000, 50000, 0, 0, 4200000, 50000, 0, 50000, 4150000],
  ];
  const styles = [[], [], [], [H, H, G, G, G, G, G, G, H, G, G, H, H], [H, H, H, H, H, H, H, H, H, H, H, H, H]];
  return makeXlsx([{ name: "시급제 급여", rows, styles, merges: ["A4:B4"] }]);
}
async function analyzeBytes(bytes: Uint8Array, name: string) {
  return analyzeWorkbook(await readWorkbook(bytes), name);
}

test("다른 회원사 엑셀: 회원사·귀속연월·유형을 읽고 실제 쓰는 항목만 남긴다 (항목 하드코딩 없음)", async () => {
  const [s] = await analyzeBytes(bSheet(), "B의원_급여_ver2.xlsx");
  assert.deepEqual([s.meta.company, s.meta.period, s.meta.payType], ["B의원", "2026-10", "시급제"]);
  assert.equal(s.version, 2);
  assert.equal(s.sourceColumnCount, 13);
  // 근로자: 성명이 있는 줄만 (지급합계 0원인 박다 포함), 순번만·수식만 있는 줄은 뺀다
  assert.deepEqual(s.rows.map((r) => r.cells[2]?.value), ["김가", "이나", "박다"]);
  assert.equal(s.skippedRows, 2);
  // 미사용수당(0·빈칸뿐)만 숨김. 상여조정은 +10만·-10만으로 합계 0원이지만 표시
  assert.deepEqual(s.columns.filter((c) => !c.used && !c.total).map((c) => c.label), ["미사용수당"]);
  assert.equal(byLabel(s, "상여조정").used, true);
  // 결과가 저장되지 않은 수식 칸은 0원으로 치지 않고 표시·안내
  assert.equal(byLabel(s, "미처방공제").uncomputed, 1);
  assert.equal(byLabel(s, "미처방공제").used, true);
  // 다단 헤더: 실제 병합(인적사항)과 선택 영역의 가운데로(지급항목) 모두 인식, 숨긴 열만큼 colSpan을 줄인다
  const hr = buildHeaderRows(s, usedCols(s).map((c) => c.col));
  assert.deepEqual(hr[0].map((h) => [h.block.label, h.colSpan, h.rowSpan]), [
    ["인적사항", 2, 1], ["지급항목", 5, 1], ["지급합계", 1, 2], ["공제", 2, 1], ["공제합계", 1, 2], ["차인지급액", 1, 2],
  ]);
  assert.deepEqual(byLabel(s, "지급합계"), { ...byLabel(s, "지급합계"), total: true, emphasis: true });
  assert.equal(s.checks.length, 0);
});

test("합계행과 근로자별 합산이 다르면 확인 필요로 알린다", async () => {
  const [s] = await analyzeBytes(bSheet({ wrongTotal: true }), "B의원_급여.xlsx");
  assert.equal(s.checks.length, 1);
  assert.equal(s.checks[0].label, "직책수당");
  assert.equal(s.checks[0].diff, -1);
});

test("같은 회원사·귀속연월·유형은 최신 버전만 쓴다 (버전 → 나중에 올린 순)", async () => {
  const [v3] = await analyzeBytes(bSheet(), "B의원_급여_ver3.xlsx");
  const [v2] = await analyzeBytes(bSheet(), "B의원_급여_ver2.xlsx");
  const { latest, superseded } = pickLatest([{ id: "a", sheet: v3, seq: 1 }, { id: "b", sheet: v2, seq: 2 }]);
  assert.deepEqual(latest.map((e) => e.id), ["a"]);
  assert.deepEqual(superseded.map((e) => e.entry.id), ["b"]);
});

test("전체 항목 보기: 모든 열을 원본 순서로 다시 보여 준다", async () => {
  const [s] = await analyzeBytes(bSheet(), "B.xlsx");
  const hr = buildHeaderRows(s, s.columns.map((c) => c.col));
  assert.equal(hr[0].find((h) => h.block.label === "지급항목")!.colSpan, 6);
  assert.deepEqual(hr[1].map((h) => h.block.label), ["순번", "성명", "기본급", "차량유지비", "직책수당", "야간수당", "상여조정", "미사용수당", "소득세", "미처방공제"]);
});

// ── 실제 첨부파일 (PAYROLL_SAMPLE=파일경로 npm test)
const sample = process.env.PAYROLL_SAMPLE;
test("실제 첨부파일 검증", { skip: !sample || !existsSync(sample) ? "PAYROLL_SAMPLE 없음" : false }, async () => {
  const [s] = await analyzeBytes(new Uint8Array(readFileSync(sample!)), basename(sample!));
  const used = usedCols(s);
  const report = {
    회원사: s.meta.company,
    귀속연월: s.meta.period,
    유형: s.meta.payType,
    전체원본열: s.sourceColumnCount,
    실제사용열: used.length,
    실제근로자: s.rows.length,
    제외한빈행: s.skippedRows,
    지급합계: s.rows.reduce((n, r) => n + Number(r.cells[byLabel(s, "지급합계").col]?.value || 0), 0),
    숨긴급여항목: s.columns.filter((c) => !c.used && !c.total && c.path[0]?.replace(/\s/g, "") === "급여항목").map((c) => `${c.letter}:${c.label}${c.sub}`),
    숨긴공제항목: s.columns.filter((c) => !c.used && !c.total && c.path[0]?.replace(/\s/g, "").startsWith("공제")).map((c) => `${c.letter}:${c.label}`),
  };
  console.log(JSON.stringify(report, null, 1));

  assert.equal(s.meta.period, "2026-11");
  assert.equal(s.meta.payType, "월급제");
  assert.ok(s.meta.company.length > 0);
  assert.equal(s.sourceColumnCount, 65);
  // 합계행과 근로자별 합산이 모든 열에서 일치
  assert.deepEqual(s.checks, []);
  const pay = byLabel(s, "지급합계");
  assert.equal(report.지급합계, s.totalsRow!.cells[pay.col]!.value);
  // 사용하지 않는 급여·공제 항목은 숨김, 사용 열 + 숨김 열 = 원본
  assert.ok(report.숨긴급여항목.length > 0 && report.숨긴공제항목.length > 0);
  assert.equal(used.length + report.숨긴급여항목.length + report.숨긴공제항목.length, s.sourceColumnCount);
  // 음수 정산금액이 있는 열은 표시되고 빨간색(negative)으로
  const negCells = s.rows.flatMap((r) => used.map((c) => ({ c, d: displayCell(r.cells[c.col], c, { showZero: false, showRrn: false }), v: r.cells[c.col]?.value })))
    .filter((x) => typeof x.v === "number" && x.v < 0);
  assert.ok(negCells.length > 0, "음수 금액 칸");
  assert.ok(negCells.every((x) => x.d.negative && x.d.text.startsWith("-")));
  // 다단 헤더: 보이는 열마다 정확히 하나의 맨 아래 칸, 각 줄 colSpan 합 = 보이는 열 수(rowSpan 반영)
  const cols = used.map((c) => c.col);
  const hr = buildHeaderRows(s, cols);
  const occupied = hr.map(() => 0);
  hr.forEach((row, r) => row.forEach((h) => { for (let k = 0; k < h.rowSpan; k++) occupied[r + k] += h.colSpan; }));
  assert.ok(occupied.every((n) => n === cols.length), `헤더 줄별 칸 수 ${occupied} = ${cols.length}`);
  // 원본 엑셀과 표시 금액 일치: 표시 글자를 숫자로 되돌리면 원본 값 (빈칸은 0)
  for (const r of s.rows) for (const c of used) {
    const v = r.cells[c.col]?.value;
    if (c.kind !== "number" || c.role === "seq" || typeof v !== "number") continue;
    const shown = displayCell(r.cells[c.col], c, { showZero: false, showRrn: false }).text;
    assert.equal(shown === "" ? 0 : Number(shown.replace(/,/g, "")), Math.round(v), `${r.excelRow}행 ${c.letter}열`);
  }
  // 주민번호는 기본으로 가림
  const rrn = s.columns.find((c) => c.role === "rrn")!;
  assert.match(displayCell(s.rows[0].cells[rrn.col], rrn, { showZero: false, showRrn: false }).text, /^\d{6}-\d\*{6}$/);
});
