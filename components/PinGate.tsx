"use client";

import { useCallback, useEffect, useState } from "react";
import { checkApp, enterApp } from "@/lib/appKey";

type Gate = "checking" | "ask" | "error" | "open";
const text = (e: unknown) => (e instanceof Error ? e.message : "연결하지 못했습니다.");

// 처음 들어올 때 비밀번호 확인. 맞으면 이 브라우저에서는 12시간 쓰지 않을 때까지 다시 묻지 않는다
export default function PinGate({ children }: { children: React.ReactNode }) {
  const [gate, setGate] = useState<Gate>("checking");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const verify = useCallback(() => checkApp().then(
    (ok) => setGate(ok ? "open" : "ask"),
    (e) => { setMsg(text(e)); setGate("error"); },
  ), []);
  useEffect(() => { void verify(); }, [verify]);
  // 켜 둔 화면의 열쇠를 이어 쓴다. 끝났으면 다시 묻고, 연결 오류는 다음에 다시 확인한다
  useEffect(() => {
    if (gate !== "open") return;
    const check = () => { if (document.visibilityState === "visible") checkApp().then((ok) => { if (!ok) setGate("ask"); }, () => {}); };
    const t = setInterval(check, 30 * 60_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, [gate]);

  if (gate === "open") return children;
  if (gate === "checking") return <main className="gate"><p className="hint">불러오는 중…</p></main>;
  if (gate === "error") return (
    <main className="gate"><div className="panel">
      <h1>연결하지 못했습니다</h1>
      <p className="hint" role="alert">{msg}</p>
      <button type="button" className="btn" onClick={() => { setMsg(""); setGate("checking"); void verify(); }}>다시 시도</button>
    </div></main>
  );
  return (
    <main className="gate">
      <form className="panel" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setMsg("");
        try { await enterApp(pin); setGate("open"); } catch (err) { setMsg(text(err)); }
        setPin(""); setBusy(false);
      }}>
        <h1>급여 업무 도구</h1>
        <label className="field">비밀번호
          <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} aria-describedby="gate-m" />
        </label>
        <p id="gate-m" className="gate-err" role="alert">{msg}</p>
        <button type="submit" className="btn" disabled={busy || !pin}>{busy ? "확인 중…" : "들어가기"}</button>
      </form>
    </main>
  );
}
