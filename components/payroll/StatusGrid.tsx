import Link from "next/link";
import type { PayrollMetaRow } from "@/lib/data";
import { periodLabel } from "@/lib/payroll/view";

export interface StatusRow { key: string; label: string; company: string; year: number; on?: boolean }

// 1~12월 등록 여부 표. 등록된 달을 누르면 그 급여내역으로 간다
export default function StatusGrid({ rows, metas, head }: { rows: StatusRow[]; metas: PayrollMetaRow[]; head: string }) {
  const by = new Map<string, PayrollMetaRow[]>();
  // 회원사마다 처음 등록한 달: 그 전 달은 누락으로 보지 않는다
  const first = new Map<string, string>();
  for (const m of metas) {
    if (m.period < (first.get(m.company_id) ?? "9999")) first.set(m.company_id, m.period);
    const k = `${m.company_id}|${m.period}`;
    by.set(k, [...(by.get(k) ?? []), m]);
  }
  return (
    <div className="sheet grid-wrap">
      <table className="grid-table status">
        <thead><tr><th>{head}</th>{Array.from({ length: 12 }, (_, i) => <th key={i}>{i + 1}월</th>)}<th>등록</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const months = Array.from({ length: 12 }, (_, i) => by.get(`${r.company}|${r.year}-${String(i + 1).padStart(2, "0")}`));
            const last = months.findLastIndex(Boolean) + 1;
            const isGap = (i: number) => i < last && !months[i] && `${r.year}-${String(i + 1).padStart(2, "0")}` > (first.get(r.company) ?? "");
            const gaps = months.filter((_, i) => isGap(i)).length;
            return (
              <tr key={r.key} className={r.on ? "on" : ""}>
                <th scope="row" title={r.label}>{r.label}</th>
                {months.map((ms, i) => {
                  if (!ms) return <td key={i} className={"c none" + (isGap(i) ? " gap" : "")}>{isGap(i) ? "누락" : ""}</td>;
                  const ok = ms.every((m) => m.verified), n = ms.reduce((s, m) => s + m.employee_count, 0);
                  return (
                    <td key={i} className="c">
                      <Link href={`/payroll/${r.company}?period=${ms[0].period}`} className={ok ? "st-ok" : "st-warn"}
                        title={`${periodLabel(ms[0].period)} · ${ms.map((m) => `${m.pay_type || "유형 없음"} ${m.employee_count}명 v${m.version}`).join(", ")}${ok ? "" : " · 확인 필요"}`}>
                        {n}명{ok ? "" : "!"}
                      </Link>
                    </td>
                  );
                })}
                <td className="c">{last ? <>{last}월까지{gaps > 0 && <span className="warn-t"> · {gaps}달 누락</span>}</> : <span className="muted">없음</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
