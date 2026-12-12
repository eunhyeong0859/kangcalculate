// 급여명세서 PDF(pdf.js 텍스트 항목)에서 월급여·보험료·비과세·인적사항을 읽는다.

export interface Period {
  year: number;
  month: number;
}
export interface TextItem {
  str?: string;
  transform: number[];
  width: number;
}
export interface TextContent {
  items: TextItem[];
}
export interface ParseCfg {
  gross: string[];
  health: string[];
  ltc: string[];
  nontax: string[];
}
export interface Parsed {
  period: Period | null;
  name: string;
  rrn: string;
  company: string;
  hired: string;
  left: string;
  gross: number | null;
  health: number | null;
  ltc: number | null;
  nontaxDetail: { name: string; v: number | null }[];
  nontax: number;
}

interface Item { s: string; x: number; y: number; w: number; cx: number }
interface Line { y: number; items: Item[] }
interface Hit { x0: number; x1: number; cx: number; y: number }

const norm = (s: string) => s.replace(/\s+/g, "");
const NUM_RE = /^-?[\d,]+(\.\d+)?$/;
const toNum = (s: string) => Number(s.replace(/,/g, ""));

const median = (a: number[]): number => {
  const s = a.filter((v) => Number.isFinite(v)).sort((p, q) => p - q);
  return s.length ? s[s.length >> 1] : 0;
};

// 아래 위치 기준(줄 간격·칸 거리)은 보통 크기(글자 6~14pt) 명세서에 맞춰져 있다.
// 확대·축소해서 저장한 PDF나 쪽이 돌아간 PDF는 글자 크기와 방향을 보통 명세서처럼 바로잡은 뒤 읽는다.
const NORMAL_SIZE = 9;
function toItems(tc: TextContent): Item[] {
  const raw = tc.items.filter((it) => it.str && it.str.trim() && it.transform?.length >= 6);
  // 글자 방향: 대부분의 글자가 향하는 쪽을 90° 단위로 맞춘다
  const ang = median(raw.map((it) => Math.atan2(it.transform[1], it.transform[0])));
  const q = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
  const cos = Math.round(Math.cos(q)), sin = Math.round(Math.sin(q));
  // 글자 크기: 본문 글자 높이가 보통 범위를 벗어나면 그 비율만큼 좌표를 늘이거나 줄인다
  const size = median(raw.map((it) => Math.hypot(it.transform[2], it.transform[3])).filter((v) => v > 0));
  const k = !size || (size >= 6 && size <= 14) ? 1 : NORMAL_SIZE / size;
  return raw.map((it) => {
    const px = it.transform[4], py = it.transform[5];
    const x = (px * cos + py * sin) * k;
    const y = (py * cos - px * sin) * k;
    const w = Math.abs(it.width || 0) * k;
    return { s: (it.str as string).trim(), x, y, w, cx: x + w / 2 };
  });
}

// 글자가 하나도 없는 쪽만 있는 PDF (스캔한 이미지 등)
export const hasText = (pages: TextContent[]): boolean =>
  pages.some((p) => p.items.some((it) => it.str && it.str.trim()));

function groupLines(items: Item[]): Line[] {
  const lines: Line[] = [];
  for (const it of [...items].sort((a, b) => b.y - a.y)) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < 2);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  lines.forEach((l) => l.items.sort((a, b) => a.x - b.x));
  return lines;
}

// 한 줄 안에서 연속된 항목을 이어 붙여 라벨과 정확히 일치하는 구간을 찾는다 ("지 급 합 계"처럼 글자가 쪼개진 경우 포함)
function findLabels(lines: Line[], label: string, maxGap = 12): Hit[] {
  const target = norm(label);
  const hits: Hit[] = [];
  for (const line of lines) {
    const its = line.items;
    for (let i = 0; i < its.length; i++) {
      let acc = "";
      for (let j = i; j < its.length; j++) {
        if (j > i && its[j].x - (its[j - 1].x + its[j - 1].w) > maxGap) break;
        acc += norm(its[j].s);
        if (acc === target) {
          const x0 = its[i].x;
          const x1 = its[j].x + its[j].w;
          hits.push({ x0, x1, cx: (x0 + x1) / 2, y: line.y });
          break;
        }
        if (!target.startsWith(acc)) break;
      }
    }
  }
  return hits;
}

// 라벨 바로 아래 칸의 숫자, 없으면 같은 줄 오른쪽 숫자
function valueFor(lines: Line[], hit: Hit): number | null {
  const half = Math.max(31, (hit.x1 - hit.x0) / 2 + 6);
  const below = lines.filter((l) => l.y < hit.y - 6 && l.y > hit.y - 26);
  let best: { v: number; score: number } | null = null;
  for (const l of below) {
    for (const it of l.items) {
      if (!NUM_RE.test(it.s)) continue;
      const overlap = Math.min(it.x + it.w, hit.cx + half) - Math.max(it.x, hit.cx - half);
      if (overlap <= 0) continue;
      const score = (hit.y - l.y) * 2 + Math.abs(it.cx - hit.cx) * 0.2;
      if (!best || score < best.score) best = { v: toNum(it.s), score };
    }
  }
  if (best) return best.v;
  const same = lines.find((l) => Math.abs(l.y - hit.y) < 2);
  if (same) {
    const next = same.items.find((it) => it.x >= hit.x1 - 1 && it.x - hit.x1 < 160);
    if (next && NUM_RE.test(next.s)) return toNum(next.s);
  }
  return null;
}

function lookup(lines: Line[], aliases: string[]): number | null {
  for (const a of aliases) {
    for (const hit of findLabels(lines, a)) {
      const v = valueFor(lines, hit);
      if (v !== null) return v;
    }
  }
  return null;
}

function detectPeriod(lines: Line[]): Period | null {
  const text = lines.map((l) => l.items.map((i) => i.s).join(" ")).join("\n");
  const m =
    text.match(/(20\d{2})\s*년\s*(\d{1,2})\s*월[^\n]{0,6}급여/) ||
    text.match(/(20\d{2})\s*년\s*(\d{1,2})\s*월/) ||
    text.match(/(20\d{2})\s*[.\-/]\s*(\d{1,2})\s*월?\s*(분|귀속)/);
  // 13월·0월처럼 달이 아닌 숫자는 읽지 않는다
  return m && +m[2] >= 1 && +m[2] <= 12 ? { year: +m[1], month: +m[2] } : null;
}

function detectName(lines: Line[]): string {
  for (const hit of findLabels(lines, "성명", 30)) {
    const same = lines.find((l) => Math.abs(l.y - hit.y) < 2);
    const next = same?.items.find(
      (it) => it.x >= hit.x1 + 2 && it.x - hit.x1 < 160 && !/[:：]/.test(it.s),
    );
    if (next) return next.s;
  }
  return "";
}

// 주민번호: '주민번호' 라벨 오른쪽 값, 없으면 페이지에서 처음 보이는 주민번호 모양(뒷자리 * 가림 포함)
const RRN_RE = /(\d{6})\s*-\s*([1-8][\d*]{6})/;
function detectRrn(lines: Line[]): string {
  for (const label of ["주민번호", "주민등록번호"]) {
    for (const hit of findLabels(lines, label, 30)) {
      const same = lines.find((l) => Math.abs(l.y - hit.y) < 2);
      const txt = same
        ? same.items
            .filter((it) => it.x >= hit.x1 + 2 && it.x - hit.x1 < 220)
            .map((it) => it.s)
            .join("")
        : "";
      const m = txt.match(RRN_RE);
      if (m) return `${m[1]}-${m[2]}`;
    }
  }
  for (const l of lines) {
    const m = l.items.map((it) => it.s).join(" ").match(RRN_RE);
    if (m) return `${m[1]}-${m[2]}`;
  }
  return "";
}

// 회사명: '감사합니다.' 바로 아래 줄(이 양식의 하단 서명), 없으면 의원·병원·(주) 등으로 끝나는 글자
const COMPANY_RE =
  /((?:\(주\)|㈜|주식회사)\s*\S+|\S+(?:의원|병원|치과|약국|센터|법인|\(주\)|㈜|주식회사))/;
function detectCompany(lines: Line[]): string {
  const ok = (s: string) => !!s && !/copyright|all rights|노무법인|세무|회계/i.test(s);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].items.some((it) => norm(it.s).startsWith("감사합니다"))) continue;
    const next = lines.slice(i + 1).find((l) => lines[i].y - l.y < 40);
    const txt = next ? next.items.map((it) => it.s).join(" ").trim() : "";
    if (ok(txt)) return txt;
  }
  for (const l of lines) {
    const t = l.items.map((it) => it.s).join(" ");
    const m = ok(t) ? t.match(COMPANY_RE) : null;
    if (m) return m[1].trim();
  }
  return "";
}

const DATE_RE = /(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/;
function detectDate(lines: Line[], labels: string[]): string {
  for (const label of labels) {
    for (const hit of findLabels(lines, label, 30)) {
      const same = lines.find((l) => Math.abs(l.y - hit.y) < 2);
      if (!same) continue;
      for (const it of same.items) {
        if (it.x < hit.x1 - 1 || it.x - hit.x1 > 160) continue;
        const m = it.s.match(DATE_RE);
        if (m) return `${m[1]}${m[2].padStart(2, "0")}${m[3].padStart(2, "0")}`;
      }
    }
  }
  return "";
}

export function parsePage(textContent: TextContent, cfg: ParseCfg): Parsed {
  const lines = groupLines(toItems(textContent));
  const nontaxDetail = cfg.nontax.map((name) => ({ name, v: lookup(lines, [name]) }));
  return {
    period: detectPeriod(lines),
    name: detectName(lines),
    rrn: detectRrn(lines),
    company: detectCompany(lines),
    hired: detectDate(lines, ["입사일", "입사일자", "취득일"]),
    left: detectDate(lines, ["최종근로일(퇴사)", "퇴사일", "퇴직일", "최종근로일"]),
    gross: lookup(lines, cfg.gross),
    health: lookup(lines, cfg.health),
    ltc: lookup(lines, cfg.ltc),
    nontaxDetail,
    nontax: nontaxDetail.reduce((s, d) => s + (d.v || 0), 0),
  };
}
