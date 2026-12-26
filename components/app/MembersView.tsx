"use client";

import { errText, listMembers, removeMember, updateMember, type Member } from "@/lib/data";
import { useLoad } from "@/lib/useLoad";
import { useApp } from "./AppProvider";

// 담당자 관리(관리자 전용): 가입한 계정을 승인하고 내보낸다
export default function MembersView() {
  const { active, member, email, notify } = useApp();
  const admin = active && member?.role === "admin";
  const { data, error, loading, mutate } = useLoad(admin ? "members" : null, listMembers);
  const run = async (f: () => Promise<void>, next: (m: Member[]) => Member[], done: string) => {
    try { await f(); mutate(next); notify(done); } catch (e) { notify(errText(e), { bad: true }); }
  };
  const set = (m: Member, patch: Partial<Pick<Member, "role" | "status">>, done: string) =>
    run(() => updateMember(m.user_id, patch), (l) => l.map((x) => (x.user_id === m.user_id ? { ...x, ...patch } : x)), done);
  if (!admin) return <main><div className="blank"><h1>관리자만 볼 수 있습니다</h1></div></main>;
  return (
    <main>
      <div className="page-head"><h1>담당자 관리</h1></div>
      {error && <p className="err" role="alert">{error}</p>}
      {loading && <p className="hint">불러오는 중…</p>}
      {data && (
        <div className="sheet grid-wrap">
          <table className="grid-table">
            <thead><tr><th>이메일</th><th>상태</th><th>권한</th><th>가입일</th><th aria-label="관리"></th></tr></thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.user_id}>
                  <td>{m.email}</td>
                  <td className="c">{m.status === "active" ? "사용 중" : <strong className="warn-t">승인 대기</strong>}</td>
                  <td className="c">{m.role === "admin" ? "관리자" : "담당자"}</td>
                  <td className="c">{m.created_at.slice(0, 10)}</td>
                  <td className="acts">
                    {m.email !== email && (
                      <>
                        {m.status === "pending"
                          ? <button className="btn" type="button" onClick={() => void set(m, { status: "active" }, `${m.email} 계정을 승인했습니다.`)}>승인</button>
                          : <button className="btn ghost" type="button" onClick={() => void set(m, { role: m.role === "admin" ? "member" : "admin" }, "권한을 바꿨습니다.")}>{m.role === "admin" ? "담당자로 변경" : "관리자로 변경"}</button>}
                        <button className="btn quiet" type="button" onClick={() => void run(() => removeMember(m.user_id), (l) => l.filter((x) => x.user_id !== m.user_id), `${m.email} 계정을 내보냈습니다.`)}>내보내기</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
