"use client";

import { useState } from "react";
import { useWorkers } from "@/lib/workers";
import { ConfirmButton, useToast } from "./ui";

// 왼쪽 사이드바: 등록된 작업자. 이름을 눌러야 작업할 수 있고, 다른 사람이 쓰는 이름은 고를 수 없다.
export default function Sidebar() {
  const { workers, current, loaded, error, select, leave, remove } = useWorkers();
  const [msg, say] = useToast(); // 3초 뒤 사라지고, 새 안내가 오면 이전 타이머는 취소
  const [pending, setPending] = useState<string | null>(null); // 고르는 중인 이름 (서버 응답 전 두 번 누름 방지)

  return (
    <aside className="sidebar" aria-labelledby="h-side">
      <div className="side-head">
        <h2 id="h-side">작업자</h2>
        {current && <button type="button" className="side-leave" onClick={() => void leave()}>나가기</button>}
      </div>
      {error ? (
        <p className="hint side-empty">{error}</p>
      ) : !loaded ? (
        <p className="hint side-empty">불러오는 중…</p>
      ) : workers.length ? (
        <ul className="side-list">
          {workers.map((w) => {
            const on = current?.id === w.id;
            return (
              <li key={w.id} className={on ? "on" : w.in_use ? "busy" : undefined}>
                <button
                  type="button"
                  className="side-name"
                  aria-current={on ? "true" : undefined}
                  disabled={w.in_use}
                  aria-busy={pending === w.id || undefined}
                  title={`${w.name} · ` + (w.in_use ? "다른 사람이 작업 중" : on ? "작업 중" : "이 이름으로 작업하기")}
                  onClick={async () => {
                    if (pending) return;
                    setPending(w.id);
                    try { say(await select(w.id)); } finally { setPending(null); }
                  }}
                >
                  {w.name}
                  {w.in_use ? <span className="tag">사용 중</span> : pending === w.id && <span className="tag">여는 중…</span>}
                </button>
                {!w.in_use && (
                  <ConfirmButton className="x" label="×" confirmLabel="삭제?" aria-label={`${w.name} 삭제`} onConfirm={async () => say(await remove(w.id))} />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint side-empty">등록된 작업자가 없습니다. 위의 + 버튼으로 이름을 등록하세요.</p>
      )}
      <p className="toast side-empty" role="status">{msg}</p>
    </aside>
  );
}
