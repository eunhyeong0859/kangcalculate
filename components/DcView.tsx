"use client";

import { useEffect, useRef, useState } from "react";
import { errText, listEmployees, listLines, type Company } from "@/lib/data";
import {
  DC_YEARS, dcProblem, dcYears, emptyDc, lastPaidMonth, monthTotal, newWorker, payOf, paySum, totalOf, wageOf, withWage, yearHas,
  type DcState, type DcTab, type Worker,
} from "@/lib/dc";
import { loadedVersion, readDc, setLoadedVersion, writeDc } from "@/lib/dcCache";
import { downloadDcPdf } from "@/lib/dcPdf";
import { digits, fmt } from "@/lib/format";
import { hasText, parsePage } from "@/lib/parser";
import { isPdf, pdfErrorStatus, readPdfPages } from "@/lib/pdfjs";
import { isExcel } from "@/lib/payroll/read";
import { norm } from "@/lib/payroll/analyze";
import { mergeDc } from "@/lib/payroll/link";
import { useStored } from "@/lib/useStored";
import { useApp } from "./app/AppProvider";
import PayrollExcelSection from "./payroll/PayrollExcelSection";
import { usePayrollFiles } from "./payroll/usePayrollFiles";
import { CopyButton, DropZone, FileList, Ico, IcoFile, NumCell, PDF_XLSX_ACCEPT, useToast, usePageDrop, type UploadEntry } from "./ui";

// 회원사를 고르지 않았을 때의 회사명만 이 브라우저에 기억한다. 근로자 명단·주민번호·임금은 저장하지 않는다(새로고침하거나 닫으면 사라짐).
const DEFAULT_SAVED = { company: "" };
const PARSE_CFG = { gross: ["지급합계", "지급총액", "급여총액"], health: [], ltc: [], nontax: [] };

type WorkerKey = "name" | "rrn" | "hired" | "left";
const WORKER_KEYS: WorkerKey[] = ["name", "rrn", "hired", "left"];

// 회원사를 바꾸면 화면을 새로 시작해 다른 회원사 자료가 섞이지 않게 한다
export default function DcView() {
  const { companies, companiesError, selected } = useApp();
  if (!companies && !companiesError) return <main><p className="hint">불러오는 중…</p></main>;
  return <DcCalculator key={selected?.id ?? "none"} client={selected} />;
}

function DcCalculator({ client }: { client: Company | null }) {
  const { dataVersion, rrns, showRrns } = useApp();
  const [saved, setSaved] = useStored("dc", DEFAULT_SAVED);
  const [typedCompany, setTypedCompany] = useState<string | null>(null);
  const company = client ? typedCompany ?? client.name : saved.company || "";
  const setCompany = (v: string) => (client ? setTypedCompany(v) : setSaved({ company: v }));
  const cacheKey = client?.id ?? "none";
  const [dc, setDcState] = useState<DcState>(() => readDc(cacheKey) ?? emptyDc());
  const dcRef = useRef(dc);
  const [files, setFiles] = useState<UploadEntry[]>([]);
  const [toast, showToast] = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  // 급여내역 엑셀(미리보기 전용, DC형 계산에는 쓰지 않음)
  const payroll = usePayrollFiles();

  // 비동기 PDF 읽기 도중에도 최신 상태에서 이어 쓰도록 ref를 함께 갱신한다
  const update = (fn: (d: DcState) => DcState): DcState => {
    const next = fn(dcRef.current);
    dcRef.current = next;
    writeDc(cacheKey, next);
    setDcState(next);
    return next;
  };

  const { workers, wages, start } = dc;
  const years = dcYears(start);
  const tab: DcTab = dc.tab !== "list" && !years.includes(dc.tab) ? "list" : dc.tab;
  // 입사일부터의 급여내역이 다 없는 근로자는 납입액을 계산하지 않고 합계에서도 뺀다
  const latest = lastPaidMonth(wages);
  const problems = new Map(workers.map((w) => [w.id, dcProblem(wages, w, start, latest)]));
  const ready = workers.filter((w) => !problems.get(w.id));
  const held = workers.length - ready.length;
  const sumReady = (f: (w: Worker) => number) => ready.reduce((s, w) => s + f(w), 0);

  // ── 저장된 급여내역 불러오기 (처음 열 때와 새 급여내역이 올라왔을 때 자동으로. 급여내역에 없는 달에 입력한 값은 그대로 둔다)
  const [loading, setLoading] = useState(false);
  async function loadPayroll(auto: boolean) {
    if (!client) return;
    setLoading(true);
    try {
      const [lines, employees] = await Promise.all([listLines(client.id), listEmployees(client.id)]);
      const months = new Set(lines.filter((l) => l.gross != null).map((l) => l.period)).size;
      setLoadedVersion(cacheKey, dataVersion);
      if (months) update((d) => mergeDc(d, lines, employees, rrns ?? undefined));
      if (months || !auto) showToast(months ? `저장된 급여내역 ${months}개월을 불러왔습니다.` : "저장된 급여내역이 없습니다.", true);
    } catch (e) { showToast(errText(e), true); }
    finally { setLoading(false); }
  }
  const loadRef = useRef(loadPayroll);
  useEffect(() => { loadRef.current = loadPayroll; });
  useEffect(() => {
    if (loadedVersion(cacheKey) !== dataVersion) void Promise.resolve().then(() => loadRef.current(true));
  }, [dataVersion, cacheKey]);
  // 주민번호 보기: 비밀번호가 맞으면 명부의 전체 번호로 채운다 (산정내역 PDF에도 들어간다)
  async function fillRrns() {
    const map = rrns ?? await showRrns();
    if (map) update((d) => ({ ...d, workers: d.workers.map((w) => ({ ...w, rrn: map.get(w.id.replace(/^p/, "")) ?? w.rrn })) }));
  }
  const masked = workers.some((w) => w.rrn.includes("*"));

  // ── PDF·엑셀 올리기 (엑셀은 아래 급여내역 표로)
  async function handleFiles(list: FileList) {
    const excels = [...list].filter(isExcel);
    if (excels.length) void payroll.addFiles(excels);
    const pdfs = [...list].filter(isPdf);
    if (!pdfs.length) { if (!excels.length) showToast("PDF 또는 엑셀(.xlsx) 파일만 올릴 수 있습니다."); return; }
    let outside = 0;
    let otherCompany = "";
    let lastYear: number | null = null;
    for (const f of pdfs) {
      const id = Date.now() + Math.random();
      const setStatus = (status: string, bad?: boolean) =>
        setFiles((prev) => prev.map((x) => (x.id === id ? { ...x, status, bad } : x)));
      setFiles((prev) => [...prev, { id, name: f.name, status: "읽는 중…" }]);
      try {
        const pages = await readPdfPages(f);
        if (!hasText(pages)) { setStatus("글자가 없는 PDF(스캔 이미지)라 읽을 수 없음", true); continue; }
        let found = 0, noMonth = 0, out = 0;
        for (const text of pages) {
          const r = parsePage(text, PARSE_CFG);
          if (r.gross == null) continue;
          if (!r.period) { noMonth++; continue; }
          const period = r.period;
          let skipped = false;
          update((d) => {
            const hy = +(r.hired || "").slice(0, 4);
            const s = d.start ?? Math.max(hy > 1900 ? Math.min(hy, period.year) : period.year, period.year - DC_YEARS + 1);
            if (period.year < s || period.year >= s + DC_YEARS) { skipped = true; return d.start ? d : { ...d, start: s }; }
            const name = (r.name || "").trim();
            // 가리지 않은 주민번호가 같으면 같은 사람. 아니면 이름으로 찾되, 주민번호가 다른 동명이인은 따로 둔다
            const full = (s: string) => /^\d{6}-\d{7}$/.test(s);
            const rrn = r.rrn || "";
            const existing =
              (full(rrn) && d.workers.find((x) => x.rrn === rrn)) ||
              d.workers.find((x) => x.name === name && !(full(rrn) && full(x.rrn) && x.rrn !== rrn));
            const base = existing ?? newWorker({ name });
            const w: Worker = {
              ...base,
              rrn: base.rrn || r.rrn || "",
              hired: base.hired || r.hired || "",
              left: r.left && (!base.left || r.left > base.left) ? r.left : base.left,
            };
            return {
              ...d,
              start: s,
              workers: existing ? d.workers.map((x) => (x === existing ? w : x)) : [...d.workers, w],
              wages: withWage(d.wages, w.id, period.year, period.month, String(r.gross)),
            };
          });
          if (skipped) { outside++; out++; continue; }
          if (r.company && !client) setSaved({ company: r.company });
          if (r.company && client && norm(r.company) !== norm(client.name)) otherCompany = r.company;
          lastYear = period.year;
          found++;
        }
        // 시작년도부터 10년 밖이라 뺀 쪽 수도 그 파일 옆에 남긴다 (아래 안내는 다음 파일을 올리면 바뀌므로)
        const notes = (noMonth ? ` · 월 못 읽음 ${noMonth}` : "") + (out ? ` · 10년 밖 ${out}개 제외` : "");
        setStatus(found ? `${found}개월 읽음` + notes : out ? `시작년도부터 10년 밖이라 넣지 않음 (${out}개)` : "지급합계를 찾지 못함" + notes, !found);
      } catch (e) {
        setStatus(pdfErrorStatus(e), true);
      }
    }
    showToast([
      otherCompany && `명세서의 회사명(${otherCompany})이 선택한 회원사(${client?.name})와 다릅니다. 확인해 주세요.`,
      outside && `시작년도(${dcRef.current.start}년)부터 10년 밖인 명세서 ${outside}개는 넣지 않았습니다.`,
    ].filter(Boolean).join(" "), true);
    if (lastYear) update((d) => ({ ...d, tab: lastYear! }));
  }
  usePageDrop(handleFiles);

  // ── 근로자 명단 / 연도 표 편집
  const setTab = (t: DcTab) => update((d) => ({ ...d, tab: t }));
  // 탭 사이를 ←→ / Home·End 로 옮긴다
  const tabList: DcTab[] = ["list", ...years];
  function onTabKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const i = tabList.indexOf(tab);
    const n =
      e.key === "ArrowRight" ? (i + 1) % tabList.length :
      e.key === "ArrowLeft" ? (i - 1 + tabList.length) % tabList.length :
      e.key === "Home" ? 0 : e.key === "End" ? tabList.length - 1 : -1;
    if (n < 0) return;
    e.preventDefault();
    setTab(tabList[n]);
    requestAnimationFrame(() => document.getElementById(`dc-tab-${tabList[n]}`)?.focus());
  }
  const setWorkerField = (id: string, k: WorkerKey, v: string) =>
    update((d) => ({ ...d, workers: d.workers.map((w) => (w.id === id ? { ...w, [k]: v } : w)) }));
  const setWage = (id: string, y: number, m: number, raw: string) => update((d) => ({ ...d, wages: withWage(d.wages, id, y, m, raw) }));
  const addWorker = () => {
    const w = newWorker();
    update((d) => ({ ...d, workers: [...d.workers, w] }));
    requestAnimationFrame(() => document.getElementById(`dcl-${w.id}-name`)?.focus());
  };
  const removeWorker = (id: string) =>
    update((d) => {
      const { [id]: _gone, ...rest } = d.wages;
      void _gone;
      return { ...d, workers: d.workers.filter((w) => w.id !== id), wages: rest };
    });

  // 엑셀에서 여러 칸을 복사해 붙여넣으면 그 칸부터 아래·오른쪽으로 채운다
  function onPaste(e: React.ClipboardEvent<HTMLDivElement>) {
    const el = e.target as HTMLInputElement;
    if (!el.classList?.contains("cin")) return;
    const text = e.clipboardData.getData("text") || "";
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map((l) => l.split("\t"));
    const r0 = workers.findIndex((w) => w.id === el.dataset.w);
    update((d) => {
      let { workers: ws, wages: wg } = d;
      if (el.dataset.m) {
        const y = tab as number;
        lines.forEach((cells, ri) => {
          const w = ws[r0 + ri];
          if (!w) return;
          cells.forEach((v, cj) => { const m = +(el.dataset.m as string) + cj; if (m <= 12) wg = withWage(wg, w.id, y, m, v); });
        });
      } else {
        const k0 = WORKER_KEYS.indexOf(el.dataset.k as WorkerKey);
        ws = [...ws];
        lines.forEach((cells, ri) => {
          let w = ws[r0 + ri];
          if (!w) { w = newWorker(); ws.push(w); }
          const patch: Partial<Worker> = {};
          cells.forEach((v, cj) => {
            const k = WORKER_KEYS[k0 + cj];
            if (k) patch[k] = k === "hired" || k === "left" ? digits(v) : v.trim();
          });
          ws[r0 + ri] = { ...w, ...patch };
        });
      }
      return { ...d, workers: ws, wages: wg };
    });
  }
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const el = e.target as HTMLInputElement;
    if (!el.classList?.contains("cin") || !el.dataset.m || !["Enter", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    const next = document.getElementById(`dcw-${+(el.dataset.r as string) + (e.key === "ArrowUp" ? -1 : 1)}-${el.dataset.m}`) as HTMLInputElement | null;
    if (next) { e.preventDefault(); next.focus(); next.select(); }
  }

  // ── 산정내역 PDF 현출
  async function savePdf(target: Worker[], key: string) {
    if (!target.length) { showToast(workers.length ? "납입액을 계산할 수 있는 근로자가 없습니다. 입사일부터의 급여내역을 먼저 올려 주세요." : "현출할 근로자가 없습니다."); return; }
    setBusy(key);
    try {
      const name = await downloadDcPdf({ workers: target, wages, start, company });
      showToast(`${name} 저장했습니다.${key === "all" && held ? ` 급여내역이 빠진 ${held}명은 제외했습니다.` : ""}`, true);
    } catch {
      showToast("PDF를 만들지 못했습니다.", true);
    } finally {
      setBusy(null);
    }
  }

  const copyLabel = tab === "list" ? "근로자 정보 복사" : `${tab}년 1~12월 복사`;
  const copyData = () =>
    tab === "list"
      ? workers.map((w) => [w.name, w.rrn, digits(w.hired), digits(w.left)].join("\t")).join("\n")
      : workers.map((w) => Array.from({ length: 12 }, (_, i) => wageOf(wages, w, tab, i + 1) ?? "").join("\t")).join("\n");

  const shownYears = years.filter((y) => yearHas(workers, wages, y));
  const cols = shownYears.length ? shownYears : years.slice(0, 1);
  const minW = 714 + cols.length * 112;

  return (
    <main>
      <div className="dc-top">
        <section className="panel" aria-labelledby="h-dc-set">
          <div className="ph">
            <h2 id="h-dc-set">
              <Ico><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Ico>
              설정
            </h2>
          </div>
          <label className="field" htmlFor="dc-company">
            회사명
            <input type="text" id="dc-company" className="t" autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
          <label className="field" htmlFor="dc-start">
            시작년도
            {/* 치는 동안은 친 그대로 보여 주고, 4자리가 되면 반영한다. 덜 친 채로 나가면 원래 연도로 돌아간다 */}
            <NumCell
              type="text"
              id="dc-start"
              maxLength={4}
              shown={start == null ? "" : String(start)}
              onType={(raw) => {
                const d = digits(raw);
                if (d.length === 4) update((s) => ({ ...s, start: +d }));
                else if (d === "") update((s) => ({ ...s, start: null }));
              }}
            />
          </label>
        </section>

        <section className="panel" aria-labelledby="h-dc-pdf">
          <div className="ph">
            <h2 id="h-dc-pdf"><IcoFile />급여명세서 PDF · 급여내역 엑셀</h2>
            {client && <button className="btn ghost" type="button" disabled={loading} onClick={() => void loadPayroll(false)}>{loading ? "불러오는 중…" : "저장된 급여내역 불러오기"}</button>}
            <button className="btn quiet" type="button" onClick={() => { update(() => emptyDc()); setFiles([]); payroll.clear(); showToast(""); }}>
              모두 지우기
            </button>
          </div>
          <DropZone id="dc-file" row accept={PDF_XLSX_ACCEPT} onFiles={handleFiles}>
            <span className="up" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>
            </span>
            <span>
              <strong>PDF·엑셀을 끌어다 놓거나 눌러서 선택</strong>
              <span className="hint" style={{ display: "block" }}>명세서의 지급합계를 그 달 임금으로 채웁니다. 회사명·이름·주민번호·입사일·퇴사일도 함께 등록됩니다. 급여내역 엑셀(.xlsx)은 아래에 표로 보여 줍니다.</span>
            </span>
          </DropZone>
          <FileList files={[...files, ...payroll.files]} />
          <div className="toast" role="status">{toast}</div>
        </section>

        <section className="panel" aria-labelledby="h-dc-sum">
          <div className="ph">
            <h2 id="h-dc-sum">
              <Ico><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></Ico>
              요약
            </h2>
          </div>
          <div className="stats">
            <div className="stat"><span className="k">근로자</span><span className="v">{workers.length}명</span></div>
            <div className="stat">
              <span className="k">{tab === "list" ? "입력된 연도" : `${tab}년 납입액`}</span>
              <span className="v">
                {tab === "list" ? `${years.filter((y) => yearHas(workers, wages, y)).length}개` : fmt(sumReady((w) => payOf(wages, w, tab) || 0)) || "–"}
              </span>
            </div>
            <div className="stat main"><span className="k">퇴직연금 납입액 합계</span><span className="v">{fmt(sumReady((w) => paySum(wages, w, years)))}</span></div>
          </div>
        </section>
      </div>

      <section className="panel dc-main" aria-labelledby="h-dc">
        <h2 id="h-dc" className="sr-only">퇴직연금(DC형) 납입액 산정내역</h2>
        <div className="tabs" role="tablist" aria-label="산정내역 보기" onKeyDown={onTabKey}>
          {tabList.map((t) => (
            <button
              key={t}
              id={`dc-tab-${t}`}
              className="tab"
              role="tab"
              type="button"
              aria-selected={tab === t}
              aria-controls="dc-panel"
              tabIndex={tab === t ? 0 : -1}
              onClick={() => setTab(t)}
            >
              {t === "list" ? "근로자 명단·합계" : t}
              {t !== "list" && yearHas(workers, wages, t) && (
                <>
                  <span className="dot" aria-hidden="true"></span>
                  <span className="sr-only"> (입력 있음)</span>
                </>
              )}
            </button>
          ))}
        </div>
        <div className="dc-bar">
          <p className="hint">
            {tab === "list" ? (
              <>엑셀 <strong>산정내역 시트 B8 칸</strong>을 누르고 붙여넣으세요. 근로자명·주민번호·입사일·최종 근로일이 들어갑니다.</>
            ) : (
              <>엑셀 <strong>‘{tab - (start ?? tab) + 1}’ 시트 F4 칸</strong>을 누르고 붙여넣으세요. 근로자 순서대로 1~12월이 들어갑니다. 칸을 눌러 직접 입력하거나 고칠 수 있습니다.</>
            )}
          </p>
          <div className="dc-actions">
            {client && masked && <button className="btn ghost" type="button" onClick={() => void fillRrns()}>주민번호 보기</button>}
            {tab === "list" && <button className="btn ghost" type="button" onClick={addWorker}>+ 근로자 추가</button>}
            <CopyButton label={copyLabel} getText={copyData} />
            <button className="btn" type="button" disabled={busy === "all"} onClick={() => savePdf(ready, "all")}>
              {busy === "all" ? "PDF 만드는 중…" : (
                <>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3" /></svg>
                  산정내역 PDF 현출
                </>
              )}
            </button>
          </div>
        </div>

        {held > 0 && (
          <p className="lack"><strong>{held}명은 급여내역이 빠져 납입액을 계산하지 않았습니다.</strong> 입사한 달부터 급여내역이 모두 있어야 합니다. 빠진 달을 올리거나 연도 탭에서 직접 입력해 주세요. 일부 연도만 계산하려면 시작년도를 바꾸세요.</p>
        )}
        <div
          id="dc-panel"
          role="tabpanel"
          tabIndex={0}
          aria-labelledby={`dc-tab-${tab}`}
          className={"sheet dc-scroll" + (tab === "list" && workers.length ? " fit" : "")}
          onPaste={onPaste}
          onKeyDown={onKeyDown}
        >
          {!workers.length ? (
            <p className="empty-state">
              {tab === "list"
                ? "아직 근로자가 없습니다. 급여명세서 PDF를 올리거나 ‘근로자 추가’를 누르세요."
                : "아직 근로자가 없습니다. 급여명세서 PDF를 올리거나 ‘근로자 명단’ 탭에서 추가하세요."}
            </p>
          ) : tab === "list" ? (
            <table className="dc-table" style={{ width: minW, minWidth: minW }}>
              <colgroup>
                <col style={{ width: 44 }} /><col style={{ width: 110 }} /><col style={{ width: 140 }} /><col style={{ width: 104 }} /><col style={{ width: 104 }} />
                {cols.map((y) => <col key={y} style={{ width: 112 }} />)}
                <col style={{ width: 120 }} /><col style={{ width: 92 }} />
              </colgroup>
              <thead>
                <tr>
                  <th className="l" style={{ textAlign: "center" }}>순번</th>
                  <th className="l">근로자명</th><th className="l">주민번호</th><th className="l">입사일</th><th className="l">최종 근로일(퇴사)</th>
                  {cols.map((y) => <th key={y}>{y} 납입액</th>)}
                  <th>납입액 합계</th><th aria-label="삭제"></th>
                </tr>
              </thead>
              <tbody>
                {workers.map((w, i) => (
                  <tr key={w.id}>
                    <td className="no">{i + 1}</td>
                    {([["name", "이름", "근로자명"], ["rrn", "000000-0000000", "주민번호"], ["hired", "YYYYMMDD", "입사일"], ["left", "YYYYMMDD", "최종 근로일"]] as [WorkerKey, string, string][]).map(([k, ph, col]) => (
                      <td key={k}>
                        <input
                          className="cin t"
                          id={`dcl-${w.id}-${k}`}
                          data-w={w.id}
                          data-k={k}
                          value={w[k]}
                          placeholder={ph}
                          autoComplete="off"
                          aria-label={`${i + 1}번 ${col}`}
                          onChange={(e) => setWorkerField(w.id, k, e.target.value)}
                        />
                      </td>
                    ))}
                    {problems.get(w.id) ? <td className="why" colSpan={cols.length + 1} title={problems.get(w.id)}>{problems.get(w.id)}</td> : (
                      <>
                        {cols.map((y) => <td key={y} className="calc">{fmt(payOf(wages, w, y))}</td>)}
                        <td className="calc pay">{fmt(paySum(wages, w, years))}</td>
                      </>
                    )}
                    <td className="del">
                      <button className="pdf1" type="button" disabled={busy === w.id || !!problems.get(w.id)} aria-label={`${w.name} 산정내역 PDF 현출`} onClick={() => savePdf([w], w.id)}>PDF</button>
                      <button className="x" type="button" aria-label={`${w.name} 삭제`} onClick={() => removeWorker(w.id)}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="lbl" colSpan={5}>총계</td>
                  {cols.map((y) => <td key={y} className="calc">{fmt(sumReady((w) => payOf(wages, w, y) || 0))}</td>)}
                  <td className="calc pay">{fmt(sumReady((w) => paySum(wages, w, years)))}</td><td></td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="dc-table" style={{ minWidth: 1180 }}>
              <colgroup>
                <col style={{ width: 44 }} /><col style={{ width: 96 }} />
                {Array.from({ length: 12 }, (_, i) => <col key={i} />)}
                <col style={{ width: 112 }} /><col style={{ width: 104 }} />
              </colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: "center" }}>순번</th><th className="l">근로자명</th>
                  {Array.from({ length: 12 }, (_, i) => <th key={i}>{i + 1}월</th>)}
                  <th>임금총액</th><th>퇴직연금 납입액</th>
                </tr>
              </thead>
              <tbody>
                {workers.map((w, i) => (
                  <tr key={w.id}>
                    <td className="no">{i + 1}</td>
                    <td className="name" title={w.name}>{w.name || <span className="hint">이름 없음</span>}</td>
                    {Array.from({ length: 12 }, (_, j) => {
                      const m = j + 1;
                      const v = wageOf(wages, w, tab, m);
                      return (
                        <td key={m}>
                          <NumCell
                            className={"cin" + (v != null ? " has" : "")}
                            id={`dcw-${i}-${m}`}
                            data-w={w.id}
                            data-r={i}
                            data-m={m}
                            aria-label={`${w.name} ${m}월 임금`}
                            shown={v == null ? "" : fmt(v)}
                            onType={(raw) => setWage(w.id, tab, m, raw)}
                          />
                        </td>
                      );
                    })}
                    <td className="calc">{fmt(totalOf(wages, w, tab))}</td>
                    <td className={"calc pay" + (problems.get(w.id) ? " held" : "")} title={problems.get(w.id) || undefined}>{problems.get(w.id) ? "계산 안 함" : fmt(payOf(wages, w, tab))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="lbl" colSpan={2}>총계</td>
                  {Array.from({ length: 12 }, (_, j) => <td key={j} className="calc">{fmt(monthTotal(workers, wages, tab, j + 1))}</td>)}
                  <td className="calc">{fmt(workers.reduce((s, w) => s + (totalOf(wages, w, tab) || 0), 0))}</td>
                  <td className="calc pay">{fmt(sumReady((w) => payOf(wages, w, tab) || 0))}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </section>
      <PayrollExcelSection payroll={payroll} />
    </main>
  );
}
