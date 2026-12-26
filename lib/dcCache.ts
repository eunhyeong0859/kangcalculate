// 회원사를 바꾸거나 다른 메뉴에 다녀와도 DC형 입력이 남도록 이 탭의 메모리에만 둔다 (저장하지 않음).
import type { DcState } from "./dc";

const cache = new Map<string, DcState>();
export const readDc = (key: string) => cache.get(key);
export const writeDc = (key: string, d: DcState) => void cache.set(key, d);
export const clearDcCache = () => { cache.clear(); loaded.clear(); };

// 회원사별로 어느 시점의 급여내역까지 불러왔는지 (새로 올리면 다시 불러온다)
const loaded = new Map<string, number>();
export const loadedVersion = (key: string) => loaded.get(key);
export const setLoadedVersion = (key: string, v: number) => void loaded.set(key, v);
