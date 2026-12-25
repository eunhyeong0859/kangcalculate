// 엑셀 표시 형식(numFmt) 중 급여내역에 필요한 만큼만 해석한다.

/** 따옴표·대괄호 밖에서 ;로 나눈 첫 구역 */
function firstSection(code: string): string {
  let out = "", q = false, b = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"' && !b) q = !q;
    else if (!q && ch === "[") b = true;
    else if (!q && ch === "]") b = false;
    else if (!q && !b && ch === ";") break;
    out += ch;
  }
  return out;
}

/** 따옴표 문자열·\글자·[색] 등을 뺀 형식 본체 */
function bare(code: string): string {
  return firstSection(code).replace(/"[^"]*"/g, "").replace(/\\./g, "").replace(/\[[^\]]*\]/g, "").replace(/[_*]./g, "");
}

/** 날짜·시간 형식인지 (y·m·d·h·s 글자가 있는 형식) */
export function isDateFormat(code: string, id?: number): boolean {
  if (id != null && ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58))) return true;
  if (!code || code === "General") return false;
  return /[ymdhs]/i.test(bare(code)) && !/^[#0,.\s%]*$/.test(bare(code));
}

/** "####. ##. ##." 처럼 숫자 8자리를 날짜처럼 끊어 보이는 형식인지 */
export function isYmdNumberFormat(code: string): boolean {
  const b = bare(code).replace(/\s/g, "");
  const groups = b.match(/[#0]+/g);
  return !!groups && groups.length === 3 && groups[0].length === 4 && groups[1].length === 2 && groups[2].length === 2;
}

/**
 * 정수에 '#'·'0' 자리 표시와 따옴표 글자로 된 형식을 입힌다.
 * 예) 202611 + `####"년 "##"월 급여내역 (월급제)"` → "2026년 11월 급여내역 (월급제)"
 * 해석할 수 없는 형식이면 null
 */
export function renderDigitsFormat(value: number, code: string): string | null {
  if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
  const sec = firstSection(code);
  type Tok = { lit: string } | { ph: number };
  const toks: Tok[] = [];
  for (let i = 0; i < sec.length; i++) {
    const ch = sec[i];
    if (ch === '"') {
      const j = sec.indexOf('"', i + 1);
      toks.push({ lit: sec.slice(i + 1, j < 0 ? undefined : j) });
      i = j < 0 ? sec.length : j;
    } else if (ch === "\\") { toks.push({ lit: sec[i + 1] ?? "" }); i++; }
    else if (ch === "[") { const j = sec.indexOf("]", i); i = j < 0 ? sec.length : j; }
    else if (ch === "_" || ch === "*") i++;
    else if (ch === "#" || ch === "0") {
      const last = toks[toks.length - 1];
      if (last && "ph" in last) last.ph++;
      else toks.push({ ph: 1 });
    } else if (ch === ",") continue;
    else if (/[a-zA-Z@%]/.test(ch)) return null;
    else toks.push({ lit: ch });
  }
  if (!toks.some((t) => "ph" in t)) return null;
  let digits = String(Math.abs(value));
  const parts: string[] = new Array(toks.length).fill("");
  // 오른쪽 자리 표시부터 숫자를 채우고, 맨 왼쪽 자리 표시가 남은 숫자를 모두 가져간다
  const phIdx = toks.map((t, i) => ("ph" in t ? i : -1)).filter((i) => i >= 0);
  for (let k = phIdx.length - 1; k >= 0; k--) {
    const i = phIdx[k];
    const n = (toks[i] as { ph: number }).ph;
    if (k === 0) { parts[i] = digits; digits = ""; }
    else { parts[i] = digits.slice(-n); digits = digits.slice(0, -n); }
  }
  toks.forEach((t, i) => { if ("lit" in t) parts[i] = t.lit; });
  return (value < 0 ? "-" : "") + parts.join("");
}

/** 엑셀 날짜 일련번호 → YYYY-MM-DD */
export function serialToIso(serial: number, date1904 = false): string | null {
  if (!Number.isFinite(serial) || serial < 1) return null;
  const ms = (Math.floor(serial) - (date1904 ? 24107 : 25569)) * 86400000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}
