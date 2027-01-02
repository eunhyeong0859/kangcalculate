import { test } from "node:test";
import assert from "node:assert/strict";
import { compareVersion, versionOf } from "../lib/version.ts";

test("파일명에서 버전을 읽는다", () => {
  const cases: [string, number[]][] = [
    ["2026년 5월 급여명세서(ver2).pdf", [2]],
    ["급여명세서ver3.pdf", [3]],
    ["급여명세서_Ver.10_홍길동.pdf", [10]],
    ["급여명세서 (ver 4) (1).pdf", [4]],
    ["명세서 v1.2.pdf", [1, 2]],
    ["ver2_2026.05.pdf", [2]],
    ["ver2.2026.05.pdf", [2]],
    ["2026년 5월 급여명세서.pdf", [1]],
    ["nov5 급여.pdf", [1]],
  ];
  for (const [name, v] of cases) assert.deepEqual(versionOf(name), v, name);
});

test("버전은 숫자 크기로 비교한다", () => {
  assert.ok(compareVersion([10], [9]) > 0);
  assert.ok(compareVersion([1, 2], [1]) > 0);
  assert.ok(compareVersion([1], [2]) < 0);
  assert.equal(compareVersion([2], [2, 0]), 0);
});
