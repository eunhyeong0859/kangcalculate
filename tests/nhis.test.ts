import { test } from "node:test";
import assert from "node:assert/strict";
import { nhisSettle, settleError, type SettleInput } from "../lib/nhis.ts";

const base: SettleInput = { retire: false, year: 2027, hired: "20200101", lost: "", total: 36_000_000, months: 12, paidHealth: 0, paidLtc: 0 };

test("2027년 월 300만원: 건강 107,850원, 장기요양 14,990원", () => {
  assert.equal(settleError(base), "");
  const r = nhisSettle(base);
  assert.equal(r.dueHealth, 107_850 * 12);
  assert.equal(r.dueLtc, 14_990 * 12);
});

test("2027년 상한: 근로자 몫이 고시의 4,715,790원", () => {
  assert.equal(nhisSettle({ ...base, total: 12 * 200_000_000 }).dueHealth, 4_715_790 * 12);
});

test("2026년 결과는 그대로", () => {
  const r = nhisSettle({ ...base, year: 2026 });
  assert.equal(r.dueHealth, 107_850 * 12);
  assert.equal(r.dueLtc, 14_170 * 12);
  assert.equal(nhisSettle({ ...base, year: 2026, total: 12 * 200_000_000 }).dueHealth, 4_591_740 * 12);
});

test("2026년 12월 31일 퇴직(상실일 2027-01-01)은 공단 방식대로 2027년 상한, 2026년 요율", () => {
  const p = { ...base, retire: true, year: 2026, lost: "20270101", total: 12 * 200_000_000 };
  assert.equal(settleError(p), "");
  const r = nhisSettle(p);
  assert.equal(r.mPay, 131_176_357);
  assert.equal(r.calMonth, 12);
});

test("2028년은 아직 계산하지 않는다", () => assert.match(settleError({ ...base, year: 2028 }), /2007~2027년/));
