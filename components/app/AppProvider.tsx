"use client";

import { useParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { checkApp, checkPin, enterApp, errText, leaveApp, listCompanies, revealRrns, type Company } from "@/lib/data";
import { useStored } from "@/lib/useStored";
import { clearDcCache } from "@/lib/dcCache";

// 화면 전체가 함께 쓰는 상태: 처음 비밀번호 확인, 회원사 목록, 선택된 회원사(메뉴와 따로 관리), 업로드 창, 주민번호 보기, 안내 문구

interface Notice { text: string; bad?: boolean; undo?: () => void }
type Gate = "checking" | "ask" | "error" | "open";
interface AppState {
  /** 처음 비밀번호 확인: 확인 중 / 물어보기 / 연결 오류 / 통과 */
  gate: Gate;
  gateError: string;
  recheck: () => void;
  enter: (pin: string) => Promise<void>;
  /** 이 브라우저를 다시 잠근다 */
  lock: () => void;
  companies: Company[] | null;
  companiesError: string;
  setCompanies: (f: (c: Company[]) => Company[]) => void;
  reloadCompanies: () => Promise<void>;
  selected: Company | null;
  select: (id: string) => void;
  /** 급여내역이 새로 저장될 때마다 늘어난다 (화면 자동 갱신용) */
  dataVersion: number;
  bumpData: () => void;
  uploadOpen: boolean;
  setUploadOpen: (v: boolean) => void;
  /** 비밀번호를 물어 맞으면 돌려준다 (취소하면 null) */
  askPin: () => Promise<string | null>;
  /** 선택한 회원사의 주민번호 전체 (보기를 켠 동안만) */
  rrns: Map<string, string> | null;
  showRrns: () => Promise<Map<string, string> | null>;
  hideRrns: () => void;
  notice: Notice | null;
  notify: (text: string, opt?: { bad?: boolean; undo?: () => void }) => void;
  closeNotice: () => void;
}
const Ctx = createContext<AppState | null>(null);
export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("AppProvider 밖에서 useApp을 불렀습니다.");
  return v;
}

export default function AppProvider({ children }: { children: React.ReactNode }) {
  const routeId = useParams<{ id?: string }>().id;
  const [gate, setGate] = useState<Gate>("checking");
  const [gateError, setGateError] = useState("");
  const [companies, setList] = useState<Company[] | null>(null);
  const [companiesError, setCompaniesError] = useState("");
  const [storedId, setStoredId] = useStored<string>("company", "");
  const [dataVersion, setDataVersion] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [rrnState, setRrnState] = useState<{ company: string; map: Map<string, string> } | null>(null);
  const pin = useRef<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const closeNotice = useCallback(() => setNotice(null), []);
  const notify = useCallback((text: string, opt: { bad?: boolean; undo?: () => void } = {}) => {
    setNotice({ text, ...opt });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), opt.undo ? 8000 : opt.bad ? 7000 : 4000);
  }, []);

  // ── 처음 비밀번호 확인
  const reloadCompanies = useCallback(async () => {
    try { setList(await listCompanies()); setCompaniesError(""); }
    catch (e) { setCompaniesError(errText(e)); }
  }, []);
  const open = useCallback(() => { setGate("open"); void reloadCompanies(); }, [reloadCompanies]);
  const close = useCallback(() => {
    // 보던 자료를 메모리에서 지운다
    setGate("ask"); setList(null); setRrnState(null); setUploadOpen(false); pin.current = null; clearDcCache();
  }, []);
  const verify = useCallback(() => checkApp().then(
    (ok) => (ok ? open() : setGate("ask")),
    (e) => { setGateError(errText(e)); setGate("error"); },
  ), [open]);
  useEffect(() => { void verify(); }, [verify]);
  const recheck = useCallback(() => { setGate("checking"); void verify(); }, [verify]);
  const enter = useCallback(async (p: string) => { await enterApp(p); open(); }, [open]);
  const lock = useCallback(() => { close(); void leaveApp(); }, [close]);
  // 켜 둔 화면의 열쇠를 이어 쓰고, 끝났거나 다른 탭에서 잠갔으면 다시 묻는다. 연결 오류는 다음에 다시 확인한다
  useEffect(() => {
    if (gate !== "open") return;
    const check = () => { if (document.visibilityState === "visible") checkApp().then((ok) => { if (!ok) close(); }, () => {}); };
    const t = setInterval(check, 30 * 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [gate, close]);

  // ── 선택된 회원사: 주소에 회원사가 있으면 그것, 없으면 마지막으로 고른 것, 그것도 없으면 첫 회원사
  const selected = useMemo(() => {
    if (!companies) return null;
    if (routeId) return companies.find((c) => c.id === routeId) ?? null;
    return companies.find((c) => c.id === storedId) ?? companies[0] ?? null;
  }, [companies, routeId, storedId]);
  const selId = selected?.id;
  useEffect(() => { if (selId && selId !== storedId) setStoredId(selId); }, [selId, storedId, setStoredId]);

  // ── 주민번호 보기
  const [asking, setAsking] = useState<{ done: (pin: string | null) => void } | null>(null);
  const askPin = useCallback(async () => {
    if (pin.current) return pin.current;
    const v = await new Promise<string | null>((res) => setAsking({ done: res }));
    setAsking(null);
    if (v) pin.current = v;
    return v;
  }, []);
  const showRrns = useCallback(async () => {
    if (!selId) return null;
    const p = await askPin();
    if (!p) return null;
    try {
      const map = await revealRrns(selId, p);
      setRrnState({ company: selId, map });
      return map;
    } catch (e) { pin.current = null; notify(errText(e), { bad: true }); return null; }
  }, [selId, askPin, notify]);
  const hideRrns = useCallback(() => setRrnState(null), []);
  const rrns = rrnState && rrnState.company === selId ? rrnState.map : null;

  const setCompanies = useCallback((f: (c: Company[]) => Company[]) => setList((p) => (p ? f(p) : p)), []);
  const bumpData = useCallback(() => setDataVersion((v) => v + 1), []);

  const value: AppState = {
    gate, gateError, recheck, enter, lock,
    companies, companiesError, setCompanies, reloadCompanies, selected, select: setStoredId,
    dataVersion, bumpData, uploadOpen, setUploadOpen, askPin, rrns, showRrns, hideRrns, notice, notify, closeNotice,
  };
  return (
    <Ctx.Provider value={value}>
      {children}
      {asking && <PinDialog onDone={asking.done} />}
    </Ctx.Provider>
  );
}

function PinDialog({ onDone }: { onDone: (pin: string | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [v, setV] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className="dlg small" aria-labelledby="pin-t" onCancel={(e) => { e.preventDefault(); onDone(null); }}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            if (await checkPin(v)) return onDone(v);
            setMsg("비밀번호가 맞지 않습니다.");
          } catch (err) { setMsg(errText(err)); }
          setBusy(false);
          setV("");
        }}
      >
        <h2 id="pin-t">주민번호 전체 보기</h2>
        <label className="fld">비밀번호
          <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={v} onChange={(e) => setV(e.target.value)} aria-describedby="pin-m" />
        </label>
        <p id="pin-m" className="err" role="alert">{msg}</p>
        <div className="dlg-foot">
          <button type="button" className="btn ghost" onClick={() => onDone(null)}>취소</button>
          <button type="submit" className="btn" disabled={busy || !v}>확인</button>
        </div>
      </form>
    </dialog>
  );
}
