"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errText } from "./data";

// key가 바뀔 때마다 다시 받아 온다. 늦게 온 이전 응답(다른 회원사 자료 등)은 버린다. key가 null이면 받지 않는다.
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [s, setS] = useState<{ key: string | null; data?: T; error?: string }>({ key: null });
  const fn = useRef(load);
  useEffect(() => { fn.current = load; });
  useEffect(() => {
    if (key == null) return;
    let on = true;
    fn.current().then(
      (data) => { if (on) setS({ key, data }); },
      (e) => { if (on) setS({ key, error: errText(e) }); },
    );
    return () => { on = false; };
  }, [key]);
  const mutate = useCallback((f: (d: T) => T) => setS((p) => (p.data === undefined ? p : { ...p, data: f(p.data) })), []);
  const hit = key != null && s.key === key;
  return { data: hit ? s.data : undefined, error: hit ? s.error : undefined, loading: key != null && !hit, mutate };
}
