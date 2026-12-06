"use client";

import { useMemo, useState } from "react";
import { fmt, numOf, signed } from "@/lib/format";
import { nextDay, nhisSettle } from "@/lib/nhis";
import { parsePage, type ParseCfg, type Parsed, type Period, type TextContent } from "@/lib/parser";
import { isPdf, pdfErrorStatus, readPdfPages } from "@/lib/pdfjs";
import { useStored } from "@/lib/useStored";
import { CopyButton, DropZone, FileList, Ico, IcoFile, NumCell, useToast, usePageDrop, type UploadEntry } from "./ui";

const DEFAULT_NONTAX = ["식대"];
const SUGGEST = ["식대", "차량유지비", "자가운전보조금", "육아수당", "보육수당", "연구활동비", "야간근로수당"];
const ALIASES = {
  gross: ["지급합계", "지급총액", "급여총액"],
  health: ["건강보험", "건강보험료"],
  ltc: ["장기요양보험", "장기요양보험료", "장기요양"],
};

interface RowSrc {
  id: number;
  file: string;
  page: number;
  text: TextContent;
  period: Period | null;
  name: string;
}
type Row = RowSrc & Parsed;

const FIELDS = [
  { k: "year", label: "정산년도", sub: "4자리" },
  { k: "hired", label: "입사일", sub: "숫자 8자리" },
  { k: "lost", label: "상실일", sub: "퇴사일 다음 날 8자리" },
  { k: "taxable", label: "정산년도 보수총액", main: true },
  { k: "months", label: "정산년도 근무월수" },
  { k: "health", label: "납부한 보험료 · 건강" },
  { k: "ltc", label: "납부한 보험료 · 요양" },
] as const;
type FieldKey = (typeof FIELDS)[number]["k"];

const XL_COLS = ["gross", "health", "ltc", "nt0", "nt1", "nt2"] as const;
type XlCol = (typeof XL_COLS)[number];
const XL_NAMES: Record<XlCol, string> = { gross: "월급여", health: "건강보험", ltc: "장기요양", nt0: "비과세1", nt1: "비과세2", nt2: "비과세3" };

interface XlRow {
  m: number;
  has: boolean;
  gross: number | null;
  health: number | null;
  ltc: number | null;
  nt: (number | null)[];
  ntExtra: number;
}

const xlAuto = (g: XlRow, c: XlCol): number | null => (c.startsWith("nt") ? g.nt[+c[2]] : g[c as "gross" | "health" | "ltc"]);
// 직접 입력한 값이 명세서에서 읽은 값보다 우선한다
const xlEff = (g: XlRow, c: XlCol, manual: Record<string, string>): number | null => {
  const k = g.m + ":" + c;
  if (!(k in manual)) return xlAuto(g, c);
  const d = manual[k].replace(/[^\d-]/g, "");
  return d === "" || d === "-" ? null : Number(d);
};

export default function InsuranceView() {
  const [nontax, setNontax] = useStored<string[]>("nontax", DEFAULT_NONTAX);
  const [rows, setRows] = useState<RowSrc[]>([]);
  const [files, setFiles] = useState<UploadEntry[]>([]);
  const [manual, setManual] = useState<Partial<Record<FieldKey, string>>>({});
  const [xlManual, setXlManual] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"year" | "retire" | null>(null);
  const [ntInput, setNtInput] = useState("");
  const [toast, showToast] = useToast();

  const cfg = useMemo<ParseCfg>(() => ({ ...ALIASES, nontax }), [nontax]);
  const data = useMemo<Row[]>(() => rows.map((r) => ({ ...r, ...parsePage(r.text, cfg), period: r.period, name: r.name })), [rows, cfg]);

  // 정산년도: 직접 입력(4자리) 우선, 없으면 명세서 중 가장 늦은 해
  const year = useMemo(() => {
    if (/^\d{4}$/.test(manual.year || "")) return Number(manual.year);
    const ys = data.filter((r) => r.period).map((r) => r.period!.year);
    return ys.length ? Math.max(...ys) : null;
  }, [data, manual.year]);

  // ── 엑셀 월별 표
  const xlGrid = useMemo<XlRow[]>(() => {
    const items = nontax.slice(0, 3);
    return Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const rs = data.filter((r) => r.period && r.period.year === year && r.period.month === m);
      const has = rs.length > 0;
      const sum = (k: "gross" | "health" | "ltc") => (has ? rs.reduce((s, r) => s + (r[k] || 0), 0) : null);
      const nt = [0, 1, 2].map((j) => {
        if (!has || !items[j]) return null;
        return rs.reduce((s, r) => s + (r.nontaxDetail.find((d) => d.name === items[j])?.v || 0), 0);
      });
      // 비과세 항목이 4개 이상이면 표에 없는 나머지 비과세도 보수총액 계산에서 빼야 하므로 따로 둔다
      const ntExtra = has ? rs.reduce((s, r) => s + r.nontax, 0) - nt.reduce<number>((s, v) => s + (v || 0), 0) : 0;
      return { m, has, gross: sum("gross"), health: sum("health"), ltc: sum("ltc"), nt, ntExtra };
    });
  }, [data, year, nontax]);

  // ── 정산 입력값 (명세서에서 읽은 값; 직접 고친 값이 우선)
  const { auto, left } = useMemo(() => {
    const inYear = data.filter((r) => r.period && r.period.year === year);
    const sum = (k: "health" | "ltc") => inYear.reduce((s, r) => s + (r[k] || 0), 0);
    const taxable = inYear.reduce((s, r) => s + (r.gross != null ? r.gross - (r.nontax || 0) : 0), 0);
    const freq: Record<string, number> = {};
    data.forEach((r) => { if (r.hired) freq[r.hired] = (freq[r.hired] || 0) + 1; });
    const hired = Object.keys(freq).sort((a, b) => freq[b] - freq[a])[0] || "";
    const left = data.map((r) => r.left).filter(Boolean).sort().pop() || "";
    const a: Record<FieldKey, string> = {
      year: year ? String(year) : "",
      hired,
      lost: nextDay(left),
      taxable: inYear.length ? fmt(taxable) : "",
      months: inYear.length ? String(new Set(inYear.map((r) => r.period!.month)).size) : "",
      health: inYear.length ? fmt(sum("health")) : "",
      ltc: inYear.length ? fmt(sum("ltc")) : "",
    };
    // 엑셀 월별 표에 직접 입력한 값이 있으면 표의 1~12월 값(직접 입력 우선)으로 다시 더한다
    if (Object.keys(xlManual).length) {
      const eff = (g: XlRow, c: XlCol) => xlEff(g, c, xlManual);
      const ms = xlGrid
        .map((g) => {
          const gross = eff(g, "gross"), health = eff(g, "health"), ltc = eff(g, "ltc");
          const nt = (["nt0", "nt1", "nt2"] as const).reduce((t, c) => t + (eff(g, c) || 0), 0) + g.ntExtra;
          return { gross, health, ltc, nt, any: g.has || gross != null || health != null || ltc != null };
        })
        .filter((x) => x.any);
      const add = (f: (x: (typeof ms)[number]) => number) => ms.reduce((t, x) => t + f(x), 0);
      a.taxable = ms.length ? fmt(add((x) => (x.gross != null ? x.gross - x.nt : 0))) : "";
      a.months = ms.length ? String(ms.length) : "";
      a.health = ms.length ? fmt(add((x) => x.health || 0)) : "";
      a.ltc = ms.length ? fmt(add((x) => x.ltc || 0)) : "";
    }
    return { auto: a, left };
  }, [data, year, xlManual, xlGrid]);

  const val = (k: FieldKey) => manual[k] ?? auto[k];
  const m = mode ?? (left || val("lost").trim() ? "retire" : "year");

  const hired = val("hired").replace(/\D/g, "");
  const lost = val("lost").replace(/\D/g, "");
  const r = nhisSettle({
    retire: m === "retire",
    year: numOf(val("year")),
    hired,
    lost,
    total: numOf(val("taxable")),
    months: numOf(val("months")),
    paidHealth: numOf(val("health")),
    paidLtc: numOf(val("ltc")),
  });
  const ready =
    !!val("year").trim() && /^\d{8}$/.test(hired) && !!val("taxable").trim() && !!numOf(val("months")) && (m === "year" || /^\d{8}$/.test(lost));
  const stateOf = (n: number) => (n > 0 ? "pay" : n < 0 ? "refund" : "zero");
  const stateLabel = (n: number) => (n > 0 ? "추가 납부" : n < 0 ? "환급" : "차액 없음");

  const names = new Set(data.map((x) => x.name).filter(Boolean));
  const mixedWarning = names.size > 1 ? `서로 다른 직원(${[...names].join(", ")})의 명세서가 섞여 있습니다.` : "";

  // ── PDF 올리기
  async function handleFiles(list: FileList) {
    const pdfs = [...list].filter(isPdf);
    if (!pdfs.length) { showToast("PDF 파일만 올릴 수 있습니다."); return; }
    for (const f of pdfs) {
      const id = Date.now() + Math.random();
      const setStatus = (status: string, bad?: boolean) =>
        setFiles((prev) => prev.map((x) => (x.id === id ? { ...x, status, bad } : x)));
      setFiles((prev) => [...prev, { id, name: f.name, status: "읽는 중…" }]);
      try {
        const pages = await readPdfPages(f);
        const found: RowSrc[] = [];
        pages.forEach((text, i) => {
          const p = parsePage(text, cfg);
          if (p.gross == null && p.health == null && p.ltc == null) return;
          found.push({ id: id + i / 100, file: f.name, page: i + 1, text, period: p.period, name: p.name });
        });
        setRows((prev) => {
          let next = prev;
          for (const n of found) {
            // 같은 사람·같은 달 명세서를 다시 올리면 앞의 것을 바꾼다
            if (n.period) next = next.filter((x) => !(x.period && x.period.year === n.period!.year && x.period.month === n.period!.month && (x.name || "") === (n.name || "")));
            next = [...next, n];
          }
          return next;
        });
        if (found.length) setStatus(`${found.length}개월 읽음`);
        else setStatus("항목을 찾지 못함", true);
      } catch (e) {
        setStatus(pdfErrorStatus(e), true);
      }
    }
  }
  usePageDrop(handleFiles);

  function reset() {
    setRows([]); setFiles([]); setManual({}); setXlManual({}); setMode(null);
  }

  // ── 엑셀 월별 표 편집
  const clearFormOverrides = () =>
    setManual((p) => {
      const { taxable: _t, months: _m, health: _h, ltc: _l, ...rest } = p;
      void _t; void _m; void _h; void _l;
      return rest;
    });
  const setXl = (k: string, v: string) => { setXlManual((p) => ({ ...p, [k]: v })); clearFormOverrides(); };
  const xlText = (cols: XlCol[]) => xlGrid.map((g) => cols.map((c) => String(xlEff(g, c, xlManual) ?? "")).join("\t")).join("\n");

  function xlPaste(e: React.ClipboardEvent<HTMLTableSectionElement>) {
    const el = e.target as HTMLInputElement;
    if (!el.classList?.contains("xl-in")) return;
    const text = e.clipboardData.getData("text") || "";
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const [m0, c0] = (el.dataset.k as string).split(":");
    const ci = XL_COLS.indexOf(c0 as XlCol);
    const add: Record<string, string> = {};
    text.replace(/\r/g, "").replace(/\n+$/, "").split("\n").forEach((line, ri) => {
      line.split("\t").forEach((v, cj) => {
        const mm = +m0 + ri, c = XL_COLS[ci + cj];
        if (mm <= 12 && c) add[mm + ":" + c] = v.trim();
      });
    });
    setXlManual((p) => ({ ...p, ...add }));
    clearFormOverrides();
  }
  function xlKey(e: React.KeyboardEvent<HTMLTableSectionElement>) {
    const el = e.target as HTMLInputElement;
    if (!el.classList?.contains("xl-in") || !["Enter", "ArrowDown", "ArrowUp"].includes(e.key)) return;
    const [mm, c] = (el.dataset.k as string).split(":");
    const next = document.getElementById(`xl-${+mm + (e.key === "ArrowUp" ? -1 : 1)}-${c}`) as HTMLInputElement | null;
    if (next) { e.preventDefault(); next.focus(); next.select(); }
  }

  const items = nontax.slice(0, 3);
  const addNontax = (v: string) => { const t = v.trim(); if (t && !nontax.includes(t)) setNontax([...nontax, t]); };

  return (
    <main>
      <div className="layout">
        <div className="col">
          <section className="panel" aria-labelledby="h-nontax">
            <div className="ph">
              <h2 id="h-nontax">
                <Ico><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" /><circle cx="7.5" cy="7.5" r="1.5" /></Ico>
                비과세 항목명
              </h2>
            </div>
            <p className="hint">명세서에 적힌 항목명과 똑같이 입력하세요. 띄어쓰기는 무시합니다.</p>
            <div className="chips">
              {!nontax.length && <span className="hint">입력한 비과세 항목이 없습니다. 지급합계 전체가 과세급여가 됩니다.</span>}
              {nontax.map((n, i) => (
                <span className="chip" key={n}>
                  {n}
                  <button type="button" aria-label={n + " 삭제"} onClick={() => setNontax(nontax.filter((_, j) => j !== i))}>×</button>
                </span>
              ))}
            </div>
            <form className="add-row" onSubmit={(e) => { e.preventDefault(); addNontax(ntInput); setNtInput(""); }}>
              <input type="text" value={ntInput} onChange={(e) => setNtInput(e.target.value)} placeholder="예: 식대" aria-label="비과세 항목명" />
              <button className="btn" type="submit">추가</button>
            </form>
            <div className="suggest">
              자주 쓰는 항목:
              {SUGGEST.filter((s) => !nontax.includes(s)).map((s) => (
                <button type="button" key={s} onClick={() => addNontax(s)}>+ {s}</button>
              ))}
            </div>
          </section>

          <section className="panel" aria-labelledby="h-upload">
            <div className="ph"><h2 id="h-upload"><IcoFile />급여명세서 PDF</h2></div>
            <DropZone id="file" onFiles={handleFiles}>
              <span className="up" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M6 10l6-6 6 6M4 20h16" /></svg>
              </span>
              <strong>PDF를 끌어다 놓거나 눌러서 선택</strong>
              <span className="hint">여러 달 치를 한 번에 올릴 수 있습니다. 여러 쪽짜리 PDF는 쪽마다 한 달로 읽습니다.</span>
            </DropZone>
            <FileList files={files} />
            <div className="toast" role="status">{mixedWarning || toast}</div>
            <div className="upload-foot"><span></span><button className="btn quiet" type="button" onClick={reset}>모두 지우기</button></div>
          </section>
        </div>

        <div className="col">
          <section className="panel" aria-labelledby="h-form">
            <div className="ph">
              <h2 id="h-form">
                <Ico><rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h6" /></Ico>
                정산 입력값
              </h2>
            </div>
            <dl className="form-list">
              {FIELDS.map((f) => {
                const isLost = f.k === "lost";
                const hide = isLost && m !== "retire";
                return (
                  <div className={"frow" + ("main" in f && f.main ? " main" : "")} key={f.k}>
                    <dt>
                      <label htmlFor={"fv-" + f.k}>{f.label}</label>
                      {"sub" in f && <small>{f.sub}</small>}
                    </dt>
                    <dd>
                      <input
                        type="text"
                        id={"fv-" + f.k}
                        inputMode="numeric"
                        autoComplete="off"
                        hidden={hide}
                        value={val(f.k)}
                        onChange={(e) => setManual((p) => ({ ...p, [f.k]: e.target.value }))}
                      />
                      {isLost && <span className="year-note" hidden={!hide}>연말정산은 입력하지 않습니다.</span>}
                    </dd>
                    <CopyButton hidden={hide} getText={() => val(f.k).replace(/[,\s원]/g, "")} />
                  </div>
                );
              })}
            </dl>
          </section>

          <section className="panel" aria-labelledby="h-calc">
            <div className="ph">
              <h2 id="h-calc">
                <Ico><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4" /></Ico>
                정산보험료
              </h2>
              <div className="seg" role="radiogroup" aria-label="정산 구분">
                <label><input type="radio" name="mode" value="year" checked={m === "year"} onChange={() => setMode("year")} />연말정산</label>
                <label><input type="radio" name="mode" value="retire" checked={m === "retire"} onChange={() => setMode("retire")} />퇴직정산</label>
              </div>
            </div>
            <div className="settle">
              <div className="settle-box">
                <div className="top"><span className="k">건강보험 정산</span><span className={"s " + (ready ? stateOf(r.health) : "")}>{ready ? stateLabel(r.health) : ""}</span></div>
                <span className={"v" + (ready ? " ready" : "")}>{ready ? signed(r.health) : "–"}</span>
              </div>
              <div className="settle-box">
                <div className="top"><span className="k">장기요양 정산</span><span className={"s " + (ready ? stateOf(r.ltc) : "")}>{ready ? stateLabel(r.ltc) : ""}</span></div>
                <span className={"v" + (ready ? " ready" : "")}>{ready ? signed(r.ltc) : "–"}</span>
              </div>
            </div>
          </section>
        </div>

        <div className="col c3">
          <section className="panel" aria-labelledby="h-xl">
            <div className="ph">
              <h2 id="h-xl">
                <Ico><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18" /></Ico>
                엑셀 월별 붙여넣기<span className="sub">{year ? `${year}년` : ""}</span>
              </h2>
            </div>
            <div className="xl-actions">
              <CopyButton label="월급여 복사" getText={() => xlText(["gross"])} />
              <CopyButton label="건강·요양 복사" getText={() => xlText(["health", "ltc"])} />
              <CopyButton label="비과세1~3 복사" getText={() => xlText(["nt0", "nt1", "nt2"])} />
            </div>
            <p className="hint">엑셀에서 해당 열의 <strong>1월 칸</strong>을 클릭하고 Ctrl+V 하세요. 표의 칸은 눌러서 직접 입력하거나 고칠 수 있습니다.</p>
            <div className="sheet">
              <table className="xl-table">
                <thead>
                  <tr>
                    <th>월</th><th>월급여</th><th>건강보험</th><th>장기요양</th>
                    {[0, 1, 2].map((i) => (
                      <th key={i}>{items[i] ? `비과세${i + 1} (${items[i]})` : `비과세${i + 1}`}{i === 2 && nontax.length > 3 ? " 외" : ""}</th>
                    ))}
                  </tr>
                </thead>
                <tbody onPaste={xlPaste} onKeyDown={xlKey}>
                  {xlGrid.map((g) => (
                    <tr key={g.m} className={g.has ? "has" : ""}>
                      <td className="m">{g.m}월</td>
                      {XL_COLS.map((c) => {
                        const k = g.m + ":" + c;
                        const edited = k in xlManual;
                        const auto = xlAuto(g, c);
                        return (
                          <td key={c}>
                            <NumCell
                              className={"xl-in" + (edited ? " edited" : "")}
                              id={`xl-${g.m}-${c}`}
                              data-k={k}
                              aria-label={`${g.m}월 ${XL_NAMES[c]}`}
                              shown={edited ? xlManual[k] : auto == null ? "" : fmt(auto)}
                              onType={(v) => setXl(k, v)}
                              onLeave={(v) => {
                                const d = v.replace(/[^\d-]/g, "");
                                setXlManual((p) => ({ ...p, [k]: d === "" || d === "-" ? "" : fmt(Number(d)) }));
                              }}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="xl-foot">
              <div className="legend"><span><i></i>명세서에서 읽은 값</span><span><i className="e"></i>직접 입력한 값</span></div>
              <button className="btn quiet" type="button" hidden={!Object.keys(xlManual).length} onClick={() => { setXlManual({}); clearFormOverrides(); }}>직접 입력 지우기</button>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
