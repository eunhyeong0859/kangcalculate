// 처음 들어올 때의 비밀번호 확인. 맞으면 받은 임시 열쇠를 Supabase 행 수준 보안이 확인한다.
import { dbErrorText } from "./errors";
import { createClient, getAppKey, setAppKey } from "./supabase/client";

const ENTER_MSG: Record<string, string> = {
  wrong: "비밀번호가 맞지 않습니다.",
  locked: "비밀번호를 여러 번 틀려 잠겼습니다. 한 시간 안에 풀리니 잠시 뒤 다시 해 주세요.",
  unset: "비밀번호가 아직 설정되지 않았습니다.",
};

export async function enterApp(pin: string): Promise<void> {
  const { data, error } = await createClient().rpc("enter_app", { p_pin: pin });
  if (error) throw new Error(dbErrorText(error, "비밀번호를 확인하지 못했습니다."));
  const r = (data as { result: string; app_key: string | null }[] | null)?.[0];
  if (!r?.app_key) throw new Error(ENTER_MSG[r?.result ?? ""] ?? "비밀번호를 확인하지 못했습니다.");
  setAppKey(r.app_key);
}

/** 저장된 열쇠가 아직 쓸 수 있는지 (쓸 수 있으면 12시간 늘어난다) */
export async function checkApp(): Promise<boolean> {
  if (!getAppKey()) return false;
  const { data, error } = await createClient().rpc("check_app");
  if (error) throw new Error(dbErrorText(error, "서버에 연결하지 못했습니다."));
  if (!data) setAppKey(null);
  return !!data;
}
