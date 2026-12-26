"use client";

import { useMemo, useState } from "react";
import { listEmployees, listLines, type Company } from "@/lib/data";
import { dbErrorText } from "@/lib/errors";
import { digits, fmt, numOf, signed } from "@/lib/format";
import { nextDay, nhisSettle, settleError } from "@/lib/nhis";
import { DEFAULT_NONTAX, retireMonths } from "@/lib/payroll/link";
import { createClient } from "@/lib/supabase/client";
import { useLoad } from "@/lib/useLoad";
import { useStored } from "@/lib/useStored";
import { useApp } from "../app/AppProvider";
import { CopyButton, Ico } from "../ui";

type Key = "hired" | "lost" | "total" | "months" | "health" | "ltc";
const FIELDS: { k: Key; label: string; sub?: string }[] = [
  { k: "hired", label: "입사일", sub: "숫자 8자리" },
  { k: "lost", label: "상실일", sub: "퇴사일 다음 날 8자리" },
  { k: "total", label: "정산년도 보수총액" },
  { k: "months", label: "정산년도 근무월수" },
  { k: "health", label: "납부한 보험료 · 건강" },
  { k: "ltc", label: "납부한 보험료 · 요양" },
];
const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;

// 급여명세서를 올리지 않고 저장된 급여내역으로 퇴직정산 (계산식은 보험료 합산기와 같은 lib/nhis.ts)
export default function RetireFromPayroll({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const { dataVersion, notify } = useApp();
  const [nontax] = useStored<string[]>("nontax", DEFAULT_NONTAX);
  const q = useLoad(`${company.id}:${dataVersion}`, async () => {
    const [lines, employees] = await Promise.all([listLines(company.id), listEmployees(company.id)]);
    return { lines, employees };
  });
  const [who, setWho] = useState("");
  const [yearSel, setYear] = useState<number | null>(null);
  const [manual, setManual] = useState<Partial<Record<Key, string>>>({});
  const [busy, setBusy] = useState(false);

  // 급여내역이 있는 근로자만, 퇴사일이 적힌 사람 먼저
  const people = useMemo(() => {
    const has = new Set(q.data?.lines.map((l) => l.employee_id));
    return (q.data?.employees ?? []).filter((e) => has.has(e.id)).sort((a, b) => (b.leave_date ?? "").localeCompare(a.leave_date ?? "") || a.name.localeCompare(b.name, "ko"));
  }, [q.data]);
  const emp = people.find((e) => e.id === who);
  const mine = useMemo(() => q.data?.lines.filter((l) => l.employee_id === who) ?? [], [q.data, who]);
  const years = [...new Set(mine.map((l) => +l.period.slice(0, 4)))].sort((a, b) => b - a);
  const year = yearSel && years.includes(yearSel) ? yearSel : years[0] ?? 0;
  const months = retireMonths(mine, year, nontax);
  const paid = months.filter((m) => m.gross != null);
  const lack = (["health", "ltc"] as const).filter((k) => months.some((m) => m[k] == null));
  const sum = (f: (m: (typeof months)[number]) => number | null) => months.reduce((s, m) => s + (f(m) ?? 0), 0);

  const auto: Record<Key, string> = {
    hired: digits(emp?.hire_date),
    lost: nextDay(digits(emp?.leave_date)),
    total: paid.length ? fmt(paid.reduce((s, m) => s + m.gross! - m.nontax, 0)) : "",
    months: paid.length ? String(paid.length) : "",
    health: months.length && !lack.includes("health") ? fmt(sum((m) => m.health)) : "",
    ltc: months.length && !lack.includes("ltc") ? fmt(sum((m) => m.ltc)) : "",
  };
  const val = (k: Key) => manual[k] ?? auto[k];
  const hired = digits(val("hired")), lost = digits(val("lost"));
  const filled = !!emp && FIELDS.every((f) => val(f.k).trim() !== "") && hired.length === 8 && lost.length === 8;
  const input = { retire: true, year, hired, lost, total: numOf(val("total")), months: numOf(val("months")), paidHealth: numOf(val("health")), paidLtc: numOf(val("ltc")) };
  const problem = filled ? settleError(input) : "";
  const r = filled && !problem ? nhisSettle(input) : null;
  const state = (n: number) => (n > 0 ? "pay" : n < 0 ? "refund" : "zero");
  const label = (n: number) => (n > 0 ? "추가 납부" : n < 0 ? "환급" : "차액 없음");
  // 근무 기간 안인데 급여내역이 없는 달
  const from = hired.slice(0, 4) === String(year) ? +hired.slice(4, 6) : 1;
  const end = months.at(-1)?.month ?? 0;
  const holes = Array.from({ length: Math.max(0, end - from + 1) }, (_, i) => from + i).filter((m) => !months.some((x) => x.month === m));

  async function remember() {
    if (!r || !emp) return;
    setBusy(true);
    const { error } = await createClient().from("retirement_settlements").insert({
      company_name: company.name.slice(0, 100), employee_name: emp.name, settlement_year: year, hire_date: iso(hired), loss_date: iso(lost),
      total_pay: input.total, months_worked: input.months, paid_health_premium: input.paidHealth, paid_care_premium: input.paidLtc,
      health_settlement: r.health, care_settlement: r.ltc, files: [],
    });
    setBusy(false);
    if (error) { notify(dbErrorText(error, "보수총액을 저장하지 못했습니다."), { bad: true }); return; }
    notify(`${emp.name}님의 보수총액을 기억했습니다.`);
    onSaved();
  }

  return (
    <section className="panel" aria-labelledby="h-rp">
      <div className="ph">
        <h2 id="h-rp"><Ico><path d="M3 3h18v18H3zM3 9h18M9 3v18" /></Ico>{company.name} 퇴직정산</h2>
        <button type="button" className="btn" disabled={!r || busy} onClick={() => void remember()}>보수총액 기억하기</button>
      </div>
      {q.error ? <p className="err" role="alert">{q.error}</p> : !q.data ? <p className="hint">불러오는 중…</p> : !people.length ? (
        <p className="hint">저장된 급여내역이 없습니다. 오른쪽 아래 + 버튼으로 급여내역을 올리면 명세서 없이 계산할 수 있습니다.</p>
      ) : (
        <>
          <div className="rp-pick">
            <label className="fld">근로자
              <select value={who} onChange={(e) => { setWho(e.target.value); setYear(null); setManual({}); }}>
                <option value="">근로자 선택</option>
                {people.map((e) => <option key={e.id} value={e.id}>{e.name}{e.rrn_masked ? ` (${e.rrn_masked.slice(0, 6)})` : ""}{e.leave_date ? ` · 퇴사 ${e.leave_date}` : ""}</option>)}
              </select>
            </label>
            {emp && <label className="fld">정산년도
              <select value={year} onChange={(e) => { setYear(+e.target.value); setManual({}); }}>{years.map((y) => <option key={y} value={y}>{y}년</option>)}</select>
            </label>}
          </div>
          {emp && (
            <>
              <div className="sheet">
                <table className="grid-table">
                  <thead><tr><th>월</th><th>지급합계</th><th>비과세</th><th>과세 보수</th><th>건강보험</th><th>장기요양</th></tr></thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.month}><td className="c">{m.month}월</td><td className="n">{fmt(m.gross) || "–"}</td><td className="n">{fmt(m.nontax)}</td><td className="n">{m.gross == null ? "–" : fmt(m.gross - m.nontax)}</td><td className="n">{fmt(m.health) || "–"}</td><td className="n">{fmt(m.ltc) || "–"}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="hint">비과세 항목: {nontax.length ? nontax.join(", ") : "없음"} · 급여명세서 보험료 합산기에서 바꿀 수 있습니다.</p>
              {holes.length > 0 && <p className="warn-t">{holes.join(", ")}월 급여내역이 없어 보수총액에서 빠졌습니다.</p>}
              {lack.length > 0 && <p className="warn-t">급여내역에서 {lack.map((k) => (k === "health" ? "건강보험" : "장기요양")).join("·")} 열을 찾지 못한 달이 있습니다. 납부한 보험료를 직접 입력해 주세요.</p>}
              <dl className="form-list">
                {FIELDS.map((f) => (
                  <div className={"frow" + (f.k === "total" ? " main" : "")} key={f.k}>
                    <dt><label htmlFor={"rp-" + f.k}>{f.label}</label>{f.sub && <small>{f.sub}</small>}</dt>
                    <dd><input type="text" id={"rp-" + f.k} inputMode="numeric" autoComplete="off" value={val(f.k)} onChange={(e) => setManual((p) => ({ ...p, [f.k]: e.target.value }))} /></dd>
                    <CopyButton aria-label={f.label + " 복사"} getText={() => val(f.k).replace(/[,\s원]/g, "")} />
                  </div>
                ))}
              </dl>
              {!lost && <p className="hint">퇴사일이 명부에 없습니다. 상실일을 입력하면 정산액을 계산합니다.</p>}
              {problem && <p className="settle-problem" role="alert">{problem}</p>}
              <div className="settle">
                {([["건강보험 정산", r?.health], ["장기요양 정산", r?.ltc]] as const).map(([t, v]) => (
                  <div className="settle-box" key={t}>
                    <div className="top"><span className="k">{t}</span><span className={"s " + (v == null ? "" : state(v))}>{v == null ? "" : label(v)}</span></div>
                    <span className={"v" + (v == null ? "" : " ready")}>{v == null ? "–" : signed(v)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
