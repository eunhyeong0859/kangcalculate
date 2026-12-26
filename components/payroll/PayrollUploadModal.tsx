"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { addCompany, errText, listExisting, savePayroll, updateCompany, type Company } from "@/lib/data";
import { norm } from "@/lib/payroll/analyze";
import { excelErrorStatus, isExcel, readPayrollFile } from "@/lib/payroll/read";
import { encodeSheet, sheetHash, sheetProblems, type StoredSheet } from "@/lib/payroll/store";
import type { PayrollSheet } from "@/lib/payroll/types";
import { isShown, periodLabel } from "@/lib/payroll/view";
import { useLoad } from "@/lib/useLoad";
import { useApp } from "../app/AppProvider";
import { DropZone } from "../ui";
import PayrollTable from "./PayrollTable";
import PayrollWarnings from "./PayrollWarnings";

interface Item {
  id: string;
  file: string;
  /** 같은 파일에서 나온 시트끼리 같다 */
  fileId: string;
  sheet: PayrollSheet;
  stored: StoredSheet;
  hash: string;
  problems: string[];
  /** 회원사 id · "new"(새로 등록) · ""(아직 고르지 않음) */
  company: string;
  period: string;
  payType: string;
  result?: { ok: boolean; text: string };
}
interface Failed { id: string; file: string; text: string }

const matchCompany = (list: Company[], name: string) => {
  const k = norm(name);
  return k ? list.find((c) => norm(c.name) === k || c.aliases.some((a) => norm(a) === k)) : undefined;
};
const okPeriod = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
const OPT = { showZero: false, showRrn: false };

// 월 급여내역 업로드: 파일 읽기 → 회원사·귀속연월·유형 확인 → 기존 자료와 비교 → 미리보기 → 저장
export default function PayrollUploadModal({ onClose }: { onClose: () => void }) {
  const { companies, selected, reloadCompanies, bumpData, notify, select } = useApp();
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [reading, setReading] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [agreed, setAgreed] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedAny, setSavedAny] = useState(false);
  const list = useMemo(() => companies ?? [], [companies]);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);

  async function addFiles(files: File[]) {
    setReading((n) => n + files.length);
    for (const f of files) {
      const fileId = crypto.randomUUID();
      const fail = (text: string) => setFailed((p) => [...p, { id: fileId, file: f.name, text }]);
      try {
        if (!isExcel(f)) { fail("엑셀(.xlsx) 파일만 올릴 수 있습니다."); continue; }
        const sheets = await readPayrollFile(f);
        if (!sheets.length) { fail("급여내역 표(성명 열)를 찾지 못했습니다."); continue; }
        const made = await Promise.all(sheets.filter((s) => s.rows.length).map(async (sheet, i): Promise<Item> => {
          const stored = encodeSheet(sheet);
          return {
            id: `${fileId}-${i}`, file: f.name, fileId, sheet, stored, hash: await sheetHash(stored), problems: sheetProblems(sheet),
            company: matchCompany(list, sheet.meta.company)?.id ?? "", period: sheet.meta.period, payType: sheet.meta.payType,
          };
        }));
        if (!made.length) { fail("근로자가 한 명도 없습니다."); continue; }
        setItems((p) => [...p, ...made]);
        setOpenId((o) => o ?? made[0].id);
      } catch (e) { fail(excelErrorStatus(e)); }
      finally { setReading((n) => n - 1); }
    }
  }
  const patch = (id: string, p: Partial<Item>) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));

  // ── 기존 자료와 비교
  const todo = items.filter((x) => !x.result?.ok);
  const cs = [...new Set(todo.map((x) => x.company).filter((c) => c && c !== "new"))].sort();
  const ps = [...new Set(todo.map((x) => x.period).filter(okPeriod))].sort();
  const existing = useLoad(cs.length && ps.length ? JSON.stringify([cs, ps]) : null, () => listExisting(cs, ps));
  const nameOf = (x: Item) => (x.company === "new" ? x.sheet.meta.company : list.find((c) => c.id === x.company)?.name ?? "");
  const keyOf = (x: Item) => [x.company === "new" ? "new:" + norm(x.sheet.meta.company) : x.company, x.period, x.payType.trim()].join("|");

  // 같은 회원사·달·유형에서는 버전이 가장 높은 것을 쓴다. 파일명에 버전이 없으면 v1
  const verOf = (x: Item) => Math.max(1, x.sheet.version ?? 1);
  function compare(x: Item): { text: string; tone?: "warn" | "skip" } {
    if (!x.company || !okPeriod(x.period)) return { text: "–" };
    if (x.company !== "new" && existing.error) return { text: "비교하지 못함", tone: "warn" };
    if (x.company !== "new" && !existing.data) return { text: "확인 중…" };
    const v = verOf(x);
    const old = x.company === "new" ? [] : existing.data!.filter((e) => e.company_id === x.company && e.period === x.period && e.pay_type === x.payType.trim());
    const same = old.find((e) => e.version === v);
    if (same?.content_hash === x.hash) return { text: `v${v}와 내용이 같아 저장하지 않음`, tone: "skip" };
    const top = Math.max(v, ...old.map((e) => e.version), ...todo.filter((o) => keyOf(o) === keyOf(x)).map(verOf));
    const cur = old.length ? old.reduce((a, b) => (b.version > a.version ? b : a)) : null;
    const n = cur ? x.sheet.rows.length - cur.employee_count : 0;
    const diff = n ? ` · 인원 ${n > 0 ? "+" : ""}${n}명` : "";
    if (v < top) return { text: `v${top}가 더 높아 v${v}는 보관만`, tone: "warn" };
    if (same) return { text: `기존 v${v}를 이 파일로 교체${diff}`, tone: "warn" };
    return { text: cur ? `기존 v${cur.version} → v${v} 적용${diff}` : `새 자료 · v${v} 적용` };
  }
  function blocker(x: Item): string {
    if (!x.company) return "회원사를 골라 주세요";
    if (x.company === "new" && !x.sheet.meta.company) return "엑셀에 회원사명이 없습니다. 기존 회원사를 골라 주세요";
    if (!okPeriod(x.period)) return "귀속연월을 입력해 주세요";
    if (todo.some((o) => o.id !== x.id && o.fileId === x.fileId && keyOf(o) === keyOf(x))) return "한 파일에 같은 유형의 시트가 둘 이상입니다. 급여유형을 다르게 적어 주세요";
    if (todo.some((o) => o.id !== x.id && keyOf(o) === keyOf(x) && verOf(o) === verOf(x) && o.hash !== x.hash)) return `같은 달 v${verOf(x)} 파일이 둘 이상입니다. 하나만 남겨 주세요`;
    return "";
  }

  // ── 다른 회원사에 저장되는 것 확인
  const risky = todo.flatMap((x) => {
    if (!x.company) return [];
    const name = nameOf(x), excel = x.sheet.meta.company;
    const target = list.find((c) => c.id === x.company);
    if (target && excel && matchCompany([target], excel) == null) return [`${x.file}: 엑셀의 회사명은 ‘${excel}’인데 ‘${name}’에 저장합니다.`];
    if (selected && x.company !== selected.id) return [`${x.file}: 지금 선택한 ‘${selected.name}’이(가) 아니라 ‘${name}’에 저장합니다.`];
    return [];
  });
  const riskKey = risky.join("\n");
  const blocked = todo.filter(blocker).length;
  const unknown = todo.filter((x) => !x.company && x.sheet.meta.company);
  const canSave = todo.length > 0 && !blocked && !reading && !saving && (!risky.length || agreed === riskKey) && !existing.loading;

  async function save() {
    setSaving(true);
    const made = new Map<string, Company>();
    const done: { company: string; period: string; payType: string }[] = [];
    let bad = 0;
    // 같은 달 자료가 여럿이면 낮은 버전부터 넣어 가장 높은 버전이 최신이 되게
    for (const x of [...todo].sort((a, b) => verOf(a) - verOf(b))) {
      try {
        let company = x.company;
        const excel = x.sheet.meta.company;
        if (company === "new") {
          const k = norm(excel);
          const c = made.get(k) ?? await addCompany(excel);
          made.set(k, c);
          company = c.id;
          patch(x.id, { company });
        }
        const r = await savePayroll({ company, period: x.period, payType: x.payType.trim(), verified: !x.problems.length, sheet: x.sheet, stored: x.stored, hash: x.hash });
        // 담당자가 확인한 회사명 표기는 다음부터 자동으로 알아본다
        const target = list.find((c) => c.id === company);
        if (target && excel && !matchCompany([target], excel)) {
          target.aliases = [...target.aliases, excel];
          await updateCompany(company, { aliases: target.aliases }).catch(() => {});
        }
        done.push({ company, period: x.period, payType: x.payType.trim() });
        patch(x.id, { result: { ok: true, text: r.duplicate ? `이미 있는 자료 (v${r.saved_version})` : `v${r.saved_version} 저장${r.new_employees ? ` · 명부에 ${r.new_employees}명 추가` : ""}` } });
      } catch (e) { bad++; patch(x.id, { result: { ok: false, text: errText(e) } }); }
    }
    setSaving(false);
    if (!done.length) return;
    setSavedAny(true);
    await reloadCompanies();
    bumpData();
    if (bad || failed.length) return; // 실패한 것이 있으면 창을 열어 두고 보여 준다
    // 저장한 자료 화면으로: 선택한 회원사 것이 있으면 그 회원사, 가장 최근 달
    const mine = done.filter((d) => d.company === selected?.id);
    const go = (mine.length ? mine : done).sort((a, b) => b.period.localeCompare(a.period))[0];
    select(go.company);
    router.push(`/payroll/${go.company}?${new URLSearchParams({ period: go.period, ...(go.payType ? { type: go.payType } : {}) })}`);
    notify(`급여내역 ${done.length}건을 저장했습니다.`);
    onClose();
  }

  const open = items.find((x) => x.id === openId) ?? items[0];
  const previewCols = useMemo(() => open?.sheet.columns.filter((c) => isShown(c, true, {})).map((c) => c.col) ?? [], [open?.sheet]);

  return (
    <dialog ref={ref} className="dlg upload" aria-labelledby="up-t" onCancel={(e) => { e.preventDefault(); if (!saving) onClose(); }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void addFiles([...e.dataTransfer.files]); }}>
      <div className="dlg-head">
        <h2 id="up-t">월 급여내역 업로드</h2>
        <button type="button" className="iconbtn" aria-label="닫기" disabled={saving} onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div className="dlg-body">
        <DropZone id="pay-file" row accept=".xlsx,.xlsm" onFiles={(f) => void addFiles([...f])}>
          <span className="up" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg></span>
          <span><strong>급여내역 엑셀을 끌어다 놓거나 눌러서 선택</strong>
            <span className="hint" style={{ display: "block" }}>여러 회원사·여러 달 파일을 한 번에 올릴 수 있습니다. 저장하기 전에 회원사와 귀속연월을 확인합니다.</span></span>
        </DropZone>
        {reading > 0 && <p className="hint" role="status">파일 {reading}개 읽는 중…</p>}
        {failed.length > 0 && <ul className="files">{failed.map((f) => <li key={f.id} className="bad"><span className="fname">{f.file}</span><span className="st bad">{f.text}</span></li>)}</ul>}

        {items.length > 0 && (
          <>
            {unknown.length > 0 && !reading && (
              <p className="up-note">등록되지 않은 회원사 자료가 {unknown.length}건 있습니다. 기존 회원사를 고르거나 새로 등록하세요.
                <button type="button" className="btn ghost" onClick={() => setItems((l) => l.map((x) => (!x.company && x.sheet.meta.company ? { ...x, company: "new" } : x)))}>모두 새 회원사로 등록</button>
              </p>
            )}
            <div className="sheet up-list">
              <table className="grid-table">
                <thead><tr><th>파일</th><th>회원사</th><th>귀속연월</th><th>급여유형</th><th>근로자</th><th>검증</th><th>기존 자료 비교</th><th aria-label="빼기"></th></tr></thead>
                <tbody>
                  {items.map((x) => {
                    const lock = saving || !!x.result?.ok, c = compare(x), b = blocker(x);
                    return (
                      <tr key={x.id} className={x.id === open?.id ? "on" : ""}>
                        <td className="up-file"><button type="button" title={`${x.file} · ${x.sheet.sheetName}`} aria-pressed={x.id === open?.id} onClick={() => setOpenId(x.id)}>{x.file}<small>{x.sheet.sheetName}</small></button></td>
                        <td>
                          <select value={x.company} disabled={lock} aria-label={`${x.file} 회원사`} aria-invalid={!x.company} onChange={(e) => patch(x.id, { company: e.target.value, result: undefined })}>
                            <option value="">회원사 선택</option>
                            {x.sheet.meta.company && !matchCompany(list, x.sheet.meta.company) && <option value="new">새로 등록: {x.sheet.meta.company}</option>}
                            {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                          </select>
                        </td>
                        <td><input type="month" value={x.period} disabled={lock} aria-label={`${x.file} 귀속연월`} aria-invalid={!okPeriod(x.period)} onChange={(e) => patch(x.id, { period: e.target.value, result: undefined })} /></td>
                        <td><input type="text" className="up-type" value={x.payType} disabled={lock} list="paytypes" placeholder="없음" aria-label={`${x.file} 급여유형`} onChange={(e) => patch(x.id, { payType: e.target.value, result: undefined })} /></td>
                        <td className="n">{x.sheet.rows.length}명</td>
                        <td>{x.problems.length ? <span className="badge warn" title={x.problems.join(", ")}>{x.problems[0]}{x.problems.length > 1 ? ` 외 ${x.problems.length - 1}` : ""}</span> : <span className="badge">정상</span>}</td>
                        <td className={x.result && !x.result.ok ? "err" : x.result?.ok ? "ok-t" : b ? "warn-t" : c.tone === "warn" ? "warn-t" : ""}>{x.result?.text ?? (b || c.text)}</td>
                        <td>{!lock && <button type="button" className="x" aria-label={`${x.file} 빼기`} onClick={() => setItems((l) => l.filter((o) => o.id !== x.id))}>×</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <datalist id="paytypes">{["월급제", "시급제", "일급제", "연봉제", "일용직"].map((t) => <option key={t} value={t} />)}</datalist>
            </div>
            {open && (
              <div className="up-prev">
                <p className="hint"><strong>미리보기</strong> {open.sheet.meta.company || "회원사명 없음"} · {periodLabel(open.sheet.meta.period)} {open.sheet.meta.payType} · {open.file}</p>
                <PayrollWarnings sheet={open.sheet} />
                <div className="pxl-scroll" tabIndex={0} role="region" aria-label="업로드 미리보기 표">
                  <PayrollTable key={open.id} sheet={open.sheet} visibleCols={previewCols} rows={open.sheet.rows} options={OPT} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {items.length > 0 && (
        <div className="dlg-foot">
          {risky.length > 0 && (
            <label className="up-agree"><input type="checkbox" checked={agreed === riskKey} disabled={saving} onChange={(e) => setAgreed(e.target.checked ? riskKey : "")} />
              <span>{risky[0]}{risky.length > 1 && ` 외 ${risky.length - 1}건도 회원사가 다릅니다.`} <strong>저장할 회원사를 확인했습니다.</strong></span></label>
          )}
          {blocked > 0 && <span className="warn-t">확인할 자료 {blocked}건</span>}
          <button type="button" className="btn ghost" disabled={saving} onClick={onClose}>{savedAny ? "닫기" : "취소"}</button>
          <button type="button" className="btn" disabled={!canSave} onClick={() => void save()}>{saving ? "저장 중…" : `${todo.length}건 저장`}</button>
        </div>
      )}
    </dialog>
  );
}
