// 회원사를 바꾸거나 다른 메뉴에 다녀와도 DC형 입력이 남도록 이 탭의 메모리에만 둔다 (저장하지 않음).
import type { DcState } from "./dc";

const cache = new Map<string, DcState>();
export const readDc = (key: string) => cache.get(key);
export const writeDc = (key: string, d: DcState) => void cache.set(key, d);
export const clearDcCache = () => cache.clear();
