"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { errText, listEmployees, listLatest, updateCompany, type Company } from "@/lib/data";
import { periodLabel } from "@/lib/payroll/view";
import { useLoad } from "@/lib/useLoad";
import { useApp } from "../app/AppProvider";
import { useCompanyGate } from "../app/NeedCompany";
import StatusGrid from "../payroll/StatusGrid";

export default function CompanyInfoView() {
  const gate = useCompanyGate();
  const { selected } = useApp();
  return gate ?? <Info key={selected!.id} company={selected!} />;
}

type Field = "name" | "biz_no" | "representative" | "phone" | "address" | "manager" | "pay_day" | "memo";
const FIELDS: { k: Field; label: string; ph?: string; wide?: boolean }[] = [
  { k: "name", label: "회원사명" },
  { k: "biz_no", label: "사업자등록번호", ph: "000-00-00000" },
  { k: "representative", label: "대표자" },
  { k: "phone", label: "연락처" },
  { k: "manager", label: "담당자" },
  { k: "pay_day", label: "급여일", ph: "예: 매월 25일" },
  { k: "address", label: "주소", wide: true },
  { k: "memo", label: "메모", wide: true },
];

type Draft = Record<Field, string> & { aliases: string[] };
const draftOf = (c: Company): Draft => ({ ...(Object.fromEntries(FIELDS.map((f) => [f.k, c[f.k]])) as Record<Field, string>), aliases: c.aliases });

function Info({ company }: { company: Company }) {
  const { setCompanies, reloadCompanies, dataVersion, notify } = useApp();
  const router = useRouter();
  const pay = useLoad(`${company.id}:${dataVersion}`, () => listLatest({ company: company.id }));
  const people = useLoad(`${company.id}:${dataVersion}`, () => listEmployees(company.id));

  // 수정하기를 누른 동안만 고치고, 저장하기를 눌러야 저장한다
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = draft ?? draftOf(company);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || busy) return;
    const patch = { ...draft, ...(Object.fromEntries(FIELDS.map((f) => [f.k, draft[f.k].trim()])) as Record<Field, string>) };
    if (!patch.name) { notify("회원사명을 비울 수 없습니다.", { bad: true }); return; }
    setBusy(true);
    try {
      await updateCompany(company.id, patch);
      setCompanies((l) => l.map((c) => (c.id === company.id ? { ...c, ...patch } : c)).sort((a, b) => a.name.localeCompare(b.name, "ko")));
      setDraft(null);
      notify("회원사 정보를 저장했습니다.");
    } catch (err) { notify(errText(err), { bad: true }); }
    setBusy(false);
  }
  async function remove() {
    try {
      await updateCompany(company.id, { deleted_at: new Date().toISOString() });
      setCompanies((l) => l.filter((c) => c.id !== company.id));
      router.replace("/");
      notify(`${company.name}을(를) 목록에서 삭제했습니다.`, {
        undo: () => { updateCompany(company.id, { deleted_at: null }).then(reloadCompanies, (e) => notify(errText(e), { bad: true })); },
      });
    } catch (e) { notify(errText(e), { bad: true }); }
  }
  const years = [...new Set((pay.data ?? []).map((m) => +m.period.slice(0, 4)))].sort((a, b) => b - a);
  const last = pay.data?.[0];
  const working = people.data?.filter((e) => !e.leave_date).length;
  return (
    <main>
      <div className="page-head">
        <h1>{company.name}</h1>
        <span className="hint">
          {working != null && <>재직 {working}명</>}
          {last && <> · 최근 급여 <Link href={`/payroll/${company.id}`}>{periodLabel(last.period)}</Link></>}
        </span>
        <button type="button" className="btn quiet push" onClick={() => void remove()}>회원사 삭제</button>
      </div>
      <form className="block" onSubmit={save} onKeyDown={(e) => { if (e.key === "Escape" && !busy) setDraft(null); }}>
        <div className="block-head info-head">
          <h2>기본 정보</h2>
          {draft ? (
            <div className="acts">
              <button type="button" className="btn ghost" disabled={busy} onClick={() => setDraft(null)}>취소</button>
              <button key="save" type="submit" className="btn" disabled={busy}>{busy ? "저장 중…" : "저장하기"}</button>
            </div>
          ) : <button key="edit" type="button" className="btn" onClick={() => setDraft(draftOf(company))}>수정하기</button>}
        </div>
        <div className="info-grid">
          {FIELDS.map((f) => (
            <label key={f.k} className={"fld" + (f.wide ? " wide" : "")}>{f.label}
              <input type="text" value={shown[f.k]} readOnly={!draft} placeholder={draft ? f.ph : "–"} maxLength={f.k === "memo" ? 1000 : 100} autoComplete="off"
                onChange={(e) => { const v = e.target.value; setDraft((d) => d && { ...d, [f.k]: v }); }} />
            </label>
          ))}
        </div>
        {shown.aliases.length > 0 && (
          <div className="chips">
            <span className="hint">엑셀에서 이 회원사로 알아보는 이름:</span>
            {shown.aliases.map((a) => (
              <span className={"chip soft" + (draft ? "" : " plain")} key={a}>{a}{draft && <button type="button" aria-label={`${a} 빼기`} onClick={() => setDraft((d) => d && { ...d, aliases: d.aliases.filter((x) => x !== a) })}>×</button>}</span>
            ))}
          </div>
        )}
      </form>
      <section className="block">
        <h2>급여내역 등록현황</h2>
        {pay.error ? <p className="err" role="alert">{pay.error}</p> : !pay.data ? <p className="hint">불러오는 중…</p>
          : years.length ? <StatusGrid head="연도" metas={pay.data} rows={years.map((y) => ({ key: String(y), label: `${y}년`, company: company.id, year: y }))} />
          : <p className="hint">등록된 급여내역이 없습니다. 오른쪽 아래 + 버튼으로 올려 주세요.</p>}
      </section>
    </main>
  );
}
