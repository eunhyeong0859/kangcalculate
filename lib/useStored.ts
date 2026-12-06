"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

// localStorage 값을 하이드레이션 불일치 없이 읽고 쓴다 (서버·첫 렌더는 initial, 이후 저장값)
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};

export function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const value = useMemo<T>(() => {
    if (raw == null) return initial;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return initial;
    }
  }, [raw, initial]);
  const set = useCallback(
    (v: T) => {
      try {
        localStorage.setItem(key, JSON.stringify(v));
      } catch {}
      listeners.forEach((l) => l());
    },
    [key],
  );
  return [value, set];
}

// 하이드레이션이 끝나 localStorage 값을 읽을 수 있게 됐는지 (서버·첫 렌더는 false)
const noop = () => () => {};
export const useHydrated = (): boolean =>
  useSyncExternalStore(noop, () => true, () => false);
