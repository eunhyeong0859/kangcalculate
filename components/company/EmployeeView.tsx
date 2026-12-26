"use client";

import { useMemo, useState } from "react";
import { addEmployee, errText, listEmployees, listLines, setEmployeeRrn, updateEmployee, type Employee } from "@/lib/data";
import { periodLabel } from "@/lib/payroll/view";
import { useLoad } from "@/lib/useLoad";
import { useApp } from "../app/AppProvider";
import { useCompanyGate } from "../app/NeedCompany";
import BlurInput from "./BlurInput";

export default function EmployeeView() {
  const gate = useCompanyGate();
  const { selected } = useApp();
  return gate ?? <Roster key={selected!.id} />;
}

type Show = "in" | "out" | "all";
const today = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const squash = (s: string) => s.replace(/\s+/g, "");

// 근로자명부: 급여내역을 올리면 새 사람이 추가된다. 급여내역에서 빠졌다고 퇴사 처리하지 않고 표시만 한다
function Roster() {
  const { selected, dataVersion, rrns, showRrns, hideRrns, notify } = useApp();
  const company = selected!;
  const { data, error, mutate } = useLoad(`${company.id}:${dataVersion}`, () => listEmployees(company.id));
  const lines = useLoad(`${company.id}:${dataVersion}`, () => listLines(company.id));
  const [show, setShow] = useState<Show>("in");
  const [q, setQ] = useState("");
  const [name, setName] = useState("");

  // 근로자별 마지막 급여 달, 회원사의 가장 최근 달
  const { last, newest } = useMemo(() => {
    const m = new Map<string, string>();
    let top = "";
    for (const l of lines.data ?? []) {
      if (l.period > top) top = l.period;
      if (l.employee_id && l.period > (m.get(l.employee_id) ?? "")) m.set(l.employee_id, l.period);
    }
    return { last: m, newest: top };
  }, [lines.data]);

  const now = today();
  const gone = (e: Employee) => !!e.leave_date && e.leave_date < now;
  const all = data ?? [];
  const counts = { in: all.filter((e) => !gone(e)).length, out: all.filter(gone).length, all: all.length };
  const rows = all.filter((e) => (show === "all" || gone(e) === (show === "out")) && (!q.trim() || squash(e.name).includes(squash(q))));

  async function attempt(f: () => Promise<void>): Promise<boolean> {
    try { await f(); return true; } catch (e) { notify(errText(e), { bad: true }); return false; }
  }
  const save = (id: string, patch: Partial<Omit<Employee, "id" | "rrn_masked">>) => attempt(async () => {
    await updateEmployee(id, patch);
    mutate((l) => l.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  });
  const saveRrn = (id: string, v: string) => attempt(async () => {
    if (v.includes("*")) return; // 가려진 채로 둔 것은 바꾸지 않는다
    const masked = await setEmployeeRrn(id, v);
    mutate((l) => l.map((e) => (e.id === id ? { ...e, rrn_masked: masked } : e)));
    if (rrns) await showRrns();
  });
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    void attempt(async () => {
      const n = await addEmployee(company.id, name);
      mutate((l) => [...l, n].sort((a, b) => a.name.localeCompare(b.name, "ko")));
      setName(""); setShow("in"); setQ("");
      notify(`${n.name}님을 추가했습니다.`);
    });
  };
  const remove = (e: Employee) => attempt(async () => {
    await updateEmployee(e.id, { deleted_at: new Date().toISOString() });
    mutate((l) => l.filter((x) => x.id !== e.id));
    notify(`${e.name}님을 명부에서 삭제했습니다.`, {
      undo: () => void attempt(async () => {
        await updateEmployee(e.id, { deleted_at: null });
        mutate((l) => [...l, e].sort((a, b) => a.name.localeCompare(b.name, "ko")));
      }),
    });
  });

  return (
    <main>
      <div className="page-head">
        <h1>{company.name} 근로자명부</h1>
        <div className="seg" role="radiogroup" aria-label="재직 상태">
          {([["in", "재직"], ["out", "퇴사"], ["all", "전체"]] as const).map(([k, t]) => (
            <label key={k}><input type="radio" name="emp-show" checked={show === k} onChange={() => setShow(k)} />{t} {counts[k]}</label>
          ))}
        </div>
        <div className="pv-acts">
          <input type="search" className="pxl-search" placeholder="근로자명 검색" aria-label="근로자명 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="btn ghost" aria-pressed={!!rrns} onClick={() => (rrns ? hideRrns() : void showRrns())}>{rrns ? "주민번호 가리기" : "주민번호 보기"}</button>
          <form className="add-row" onSubmit={add}>
            <input type="text" value={name} maxLength={50} placeholder="새 근로자명" aria-label="새 근로자명" onChange={(e) => setName(e.target.value)} />
            <button className="btn" type="submit" disabled={!name.trim()}>추가</button>
          </form>
        </div>
      </div>
      {error ? <p className="err" role="alert">{error}</p> : !data ? <p className="hint">불러오는 중…</p> : (
        <div className="sheet grid-wrap">
          <table className="grid-table edit">
            <thead>
              <tr><th>순번</th><th>성명</th><th>주민번호</th><th>입사일</th><th>퇴사일</th><th>상태</th><th>급여유형</th><th>부서</th><th>직위</th><th>최근 급여</th><th>메모</th><th aria-label="삭제"></th></tr>
            </thead>
            <tbody>
              {rows.map((e, i) => {
                const seen = last.get(e.id) ?? "";
                const missing = !gone(e) && !!newest && seen < newest;
                return (
                  <tr key={e.id}>
                    <td className="c muted">{i + 1}</td>
                    <td><BlurInput type="text" value={e.name} maxLength={50} aria-label={`${i + 1}번 성명`} onSave={async (v) => (v ? save(e.id, { name: v }) : false)} /></td>
                    <td><BlurInput type="text" className="mono" value={rrns?.get(e.id) ?? e.rrn_masked} placeholder="000000-0000000" aria-label={`${e.name} 주민번호`} onSave={(v) => saveRrn(e.id, v)} /></td>
                    <td><BlurInput type="date" value={e.hire_date ?? ""} max="2100-12-31" aria-label={`${e.name} 입사일`} onSave={(v) => save(e.id, { hire_date: v || null })} /></td>
                    <td><BlurInput type="date" value={e.leave_date ?? ""} max="2100-12-31" aria-label={`${e.name} 퇴사일`} onSave={(v) => save(e.id, { leave_date: v || null })} /></td>
                    <td className="c">{gone(e) ? <span className="muted">퇴사</span> : e.leave_date ? "퇴사 예정" : "재직"}</td>
                    <td><BlurInput type="text" value={e.pay_type} maxLength={20} aria-label={`${e.name} 급여유형`} onSave={(v) => save(e.id, { pay_type: v })} /></td>
                    <td><BlurInput type="text" value={e.department} maxLength={50} aria-label={`${e.name} 부서`} onSave={(v) => save(e.id, { department: v })} /></td>
                    <td><BlurInput type="text" value={e.position} maxLength={50} aria-label={`${e.name} 직위`} onSave={(v) => save(e.id, { position: v })} /></td>
                    <td className="c" title={missing ? `${periodLabel(newest)} 급여내역에 없습니다. 퇴사했다면 퇴사일을 입력해 주세요.` : undefined}>
                      {seen ? periodLabel(seen) : <span className="muted">없음</span>}{missing && <span className="warn-t"> 확인</span>}
                    </td>
                    <td><BlurInput type="text" value={e.memo} maxLength={500} title={e.memo} aria-label={`${e.name} 메모`} onSave={(v) => save(e.id, { memo: v })} /></td>
                    <td className="c"><button type="button" className="x" aria-label={`${e.name} 삭제`} onClick={() => void remove(e)}>×</button></td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={12} className="empty-state">{all.length ? "해당하는 근로자가 없습니다." : "등록된 근로자가 없습니다. 급여내역을 올리면 자동으로 채워집니다."}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">칸을 벗어나면 바로 저장됩니다. 급여내역에 없는 근로자도 자동으로 퇴사 처리하지 않습니다.</p>
    </main>
  );
}
