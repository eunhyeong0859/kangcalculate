"use client";

import { useState } from "react";
import { errText } from "@/lib/data";
import { useApp } from "./AppProvider";

// 처음 들어올 때 비밀번호 확인. 맞으면 이 브라우저에서는 12시간 쓰지 않을 때까지 다시 묻지 않는다
export default function PinGate() {
  const { gate, gateError, recheck, enter } = useApp();
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  if (gate === "checking") return <main className="gate"><p className="hint">불러오는 중…</p></main>;
  if (gate === "error") return (
    <main className="gate"><section className="panel auth"><div>
      <h1>연결하지 못했습니다</h1><p className="hint">{gateError}</p>
      <button type="button" className="btn" onClick={recheck}>다시 시도</button>
    </div></section></main>
  );
  return (
    <main className="gate">
      <section className="panel auth" aria-labelledby="h-gate">
        <form onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true); setMsg("");
          try { await enter(pin); } catch (err) { setMsg(errText(err)); setPin(""); }
          setBusy(false);
        }}>
          <h1 id="h-gate">강앤파트너스 인사급여관리</h1>
          <label className="fld">비밀번호
            <input type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} aria-describedby="gate-m" />
          </label>
          <p id="gate-m" className="err" role="alert">{msg}</p>
          <button type="submit" className="btn" disabled={busy || !pin}>{busy ? "확인 중…" : "들어가기"}</button>
        </form>
      </section>
    </main>
  );
}
