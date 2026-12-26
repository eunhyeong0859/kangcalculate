import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// 비밀번호를 맞히면 받는 임시 열쇠. 이 브라우저에만 두고 요청마다 함께 보낸다
const KEY = "app-key";
export function getAppKey(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export function setAppKey(v: string | null) {
  try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* 저장이 막힌 브라우저 */ }
}
const withKey: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  const key = getAppKey();
  if (key) headers.set("x-app-key", key);
  return fetch(input, { ...init, headers });
};

// 클라이언트 컴포넌트용
export const createClient = () => createBrowserClient(supabaseUrl!, supabaseKey!, { global: { fetch: withKey } });
