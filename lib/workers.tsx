"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { dbErrorText } from "./errors";
import { createClient } from "./supabase/client";

// 작업자: 이름을 골라야 작업할 수 있고, 한 이름은 한 번에 한 탭만 쓴다(겹침 방지).
// 고른 탭은 20초마다 신호를 보내고, 90초 동안 신호가 없으면 다른 사람이 그 이름을 쓸 수 있다.
export interface Worker {
  id: string;
  name: string;
  in_use: boolean; // 다른 탭이 쓰는 중
  mine: boolean; // 이 탭이 쓰는 중
}

interface Ctx {
  workers: Worker[];
  current: Worker | null;
  loaded: boolean;
  error: string;
  add: (name: string) => Promise<string>; // 실패하면 안내 문구, 성공하면 ""
  select: (id: string) => Promise<string>;
  leave: () => Promise<void>;
  remove: (id: string) => Promise<string>;
}

const WorkerCtx = createContext<Ctx | null>(null);
const BEAT_MS = 20_000;
const SESSION_KEY = "worker-session";
const CURRENT_KEY = "worker-id";

// 탭마다 다른 값. 새로고침해도 같은 탭이면 유지되므로 쓰던 이름을 다시 잡을 수 있다.
// 지금 작업자 이름을 잡고 있는 탭인지 서버가 확인할 때도 쓴다 (퇴직정산 찾기).
export function sessionId(): string {
  let s = sessionStorage.getItem(SESSION_KEY);
  if (!s) {
    s = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, s);
  }
  return s;
}

export function WorkerProvider({ children }: { children: React.ReactNode }) {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const db = useRef<ReturnType<typeof createClient> | null>(null);
  const client = () => (db.current ??= createClient());
  const currentRef = useRef<string | null>(null);

  const setCurrent = (id: string | null) => {
    currentRef.current = id;
    setCurrentId(id);
    if (id) sessionStorage.setItem(CURRENT_KEY, id);
    else sessionStorage.removeItem(CURRENT_KEY);
  };

  const refresh = useCallback(async () => {
    const { data, error } = await client().rpc("list_workers", { p_session: sessionId() });
    if (error) {
      setError(dbErrorText(error, "작업자 목록을 불러오지 못했습니다."));
      return;
    }
    setError("");
    setWorkers(data as Worker[]);
    setLoaded(true);
  }, []);

  const claim = useCallback(async (id: string): Promise<boolean> => {
    const { data, error } = await client().rpc("claim_worker", { p_id: id, p_session: sessionId() });
    return !error && data === true;
  }, []);

  // 처음 열 때: 이 탭이 쓰던 이름이 있으면 다시 잡고 목록을 불러온다. 이후 20초마다 신호 + 목록 갱신.
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const id = currentRef.current;
      if (id && !(await claim(id)) && alive) setCurrent(null); // 신호가 끊긴 사이 다른 사람이 가져갔다
      if (alive) await refresh();
    };
    (async () => {
      const saved = sessionStorage.getItem(CURRENT_KEY);
      if (saved && (await claim(saved)) && alive) setCurrent(saved);
      else sessionStorage.removeItem(CURRENT_KEY);
      if (alive) await refresh();
    })();
    const timer = setInterval(tick, BEAT_MS);
    const onFocus = () => { if (document.visibilityState === "visible") void tick(); };
    document.addEventListener("visibilitychange", onFocus);
    // 탭을 닫을 때 이름을 바로 풀어 준다 (실패해도 90초 뒤 자동으로 풀림)
    const onHide = (e: PageTransitionEvent) => {
      if (e.persisted || !currentRef.current) return;
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) return;
      void fetch(`${url}/rest/v1/rpc/release_worker`, {
        method: "POST",
        keepalive: true,
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_session: sessionId() }),
      }).catch(() => {});
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("pagehide", onHide);
    };
  }, [claim, refresh]);

  const select = async (id: string): Promise<string> => {
    if (id === currentRef.current) return "";
    if (!(await claim(id))) {
      await refresh();
      return "다른 사람이 이 이름으로 작업 중입니다.";
    }
    setCurrent(id);
    await refresh();
    return "";
  };

  const add = async (raw: string): Promise<string> => {
    const name = raw.trim();
    if (!name) return "이름을 입력하세요.";
    if (name.length > 20) return "이름은 20자까지 입력할 수 있습니다.";
    const { data, error } = await client().rpc("add_worker", { p_name: name });
    if (error) return dbErrorText(error, "이름을 등록하지 못했습니다.");
    return select(data as string);
  };

  const leave = async () => {
    await client().rpc("release_worker", { p_session: sessionId() });
    setCurrent(null);
    await refresh();
  };

  const remove = async (id: string): Promise<string> => {
    const { data, error } = await client().rpc("delete_worker", { p_id: id, p_session: sessionId() });
    if (id === currentRef.current && data === true) setCurrent(null);
    await refresh();
    if (error) return dbErrorText(error, "이름을 지우지 못했습니다.");
    return data === true ? "" : "다른 사람이 작업 중이라 지울 수 없습니다.";
  };

  const current = (currentId && workers.find((w) => w.id === currentId)) || null;

  return (
    <WorkerCtx.Provider value={{ workers, current, loaded, error, add, select, leave, remove }}>
      {children}
    </WorkerCtx.Provider>
  );
}

export function useWorkers(): Ctx {
  const c = useContext(WorkerCtx);
  if (!c) throw new Error("useWorkers는 WorkerProvider 안에서만 쓸 수 있습니다.");
  return c;
}
