"use client";

import Link from "next/link";
import { useState } from "react";
import { errText } from "@/lib/data";
import { createClient } from "@/lib/supabase/client";
import { useApp } from "./AppProvider";

const AUTH_MSG: Record<string, string> = {
  invalid_credentials: "이메일이나 비밀번호가 맞지 않습니다.",
  email_not_confirmed: "메일로 받은 확인 링크를 먼저 눌러 주세요.",
  user_already_exists: "이미 가입한 이메일입니다. 로그인해 주세요.",
  weak_password: "비밀번호가 너무 쉽습니다. 더 길고 복잡하게 정해 주세요.",
  over_email_send_rate_limit: "확인 메일을 너무 자주 보냈습니다. 한 시간 뒤에 다시 해 주세요.",
  email_address_invalid: "사용할 수 없는 이메일 주소입니다.",
  email_address_not_authorized: "이 주소로는 확인 메일을 보낼 수 없습니다. 관리자가 Supabase 메일 발송 설정을 해야 합니다.",
};

export default function LoginView() {
  const { ready, email: me, member, active, authError, join, signOut } = useApp();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(""); setOk("");
    const auth = createClient().auth;
    const { data, error } = mode === "in"
      ? await auth.signInWithPassword({ email: email.trim(), password: pw })
      : await auth.signUp({ email: email.trim(), password: pw, options: { emailRedirectTo: location.origin + "/login" } });
    setBusy(false);
    if (error) { setMsg(AUTH_MSG[error.code ?? ""] ?? (mode === "in" ? "로그인하지 못했습니다. 잠시 뒤 다시 해 주세요." : "가입하지 못했습니다. 잠시 뒤 다시 해 주세요.")); return; }
    if (mode === "up" && !data.session) { setOk("확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요."); setMode("in"); setPw(""); }
  }
  async function run(f: () => Promise<void>) {
    setBusy(true); setMsg("");
    try { await f(); } catch (e) { setMsg(errText(e)); }
    setBusy(false);
  }

  return (
    <main>
      <section className="panel auth" aria-labelledby="h-auth">
        {!ready ? <p className="hint">불러오는 중…</p> : !me ? (
          <form onSubmit={submit}>
            <h1 id="h-auth">{mode === "in" ? "담당자 로그인" : "담당자 가입"}</h1>
            <label className="fld">이메일<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="fld">비밀번호
              <input type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} value={pw} onChange={(e) => setPw(e.target.value)} />
              {mode === "up" && <small>8자 이상</small>}
            </label>
            <p className="err" role="alert">{msg}</p>
            <p className="hint" role="status">{ok}</p>
            <button className="btn" type="submit" disabled={busy}>{busy ? "처리 중…" : mode === "in" ? "로그인" : "가입"}</button>
            <button className="btn quiet" type="button" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(""); setOk(""); }}>
              {mode === "in" ? "처음이면 담당자 가입" : "로그인으로 돌아가기"}
            </button>
          </form>
        ) : active ? (
          <div>
            <h1 id="h-auth">로그인했습니다</h1>
            <p className="hint">{me}</p>
            <Link className="btn" href="/">급여내역으로 이동</Link>
          </div>
        ) : member?.needs_setup ? (
          <form onSubmit={(e) => { e.preventDefault(); void run(() => join(pin)); }}>
            <h1 id="h-auth">첫 관리자 등록</h1>
            <p className="hint">{member.org_name}에 아직 관리자가 없습니다. 주민번호 보기에 쓰는 비밀번호를 입력하면 이 계정이 관리자가 됩니다.</p>
            <label className="fld">확인 비밀번호<input type="password" required autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
            <p className="err" role="alert">{msg}</p>
            <button className="btn" type="submit" disabled={busy}>관리자로 등록</button>
          </form>
        ) : (
          <div>
            <h1 id="h-auth">관리자 승인 대기 중</h1>
            <p className="hint">{me} 계정으로 가입했습니다. 관리자가 ‘담당자 관리’에서 승인하면 회원사 자료를 볼 수 있습니다.</p>
            <p className="err" role="alert">{msg || authError}</p>
            <button className="btn" type="button" disabled={busy} onClick={() => void run(() => join())}>승인됐는지 다시 확인</button>
            <button className="btn quiet" type="button" onClick={() => void signOut()}>로그아웃</button>
          </div>
        )}
      </section>
    </main>
  );
}
