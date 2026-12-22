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
  // 쪽 크기 [x0, y0, x1, y1] (pdf.js page.view = CropBox). 있으면 이 크기를 A4 기준으로 맞춰 읽는다
  view?: number[];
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

interface Item { s: string; x: number; y: number; w: number; h: number; cx: number }
interface Line { y: number; items: Item[] }
interface Hit { x0: number; x1: number; cx: number; y: number }

const norm = (s: string) => s.replace(/\s+/g, "");
const NUM_RE = /^-?[\d,]+(\.\d+)?$/;
const toNum = (s: string) => Number(s.replace(/,/g, ""));

const median = (a: number[]): number => {
  const s = a.filter((v) => Number.isFinite(v)).sort((p, q) => p - q);
  return s.length ? s[s.length >> 1] : 0;
};

// 아래 위치 기준(줄 간격·칸 거리·같은 줄 허용 오차)은 A4(595.32 × 841.92pt) 쪽에 맞춰져 있다.
// 확대·축소해서 저장한 PDF(예: 172% 크기 쪽)는 쪽 크기를 A4로 바로잡은 좌표계에서 읽고,
// 쪽이 돌아간 PDF는 대부분의 글자가 바로 서도록 90° 단위로 돌린 뒤 읽는다.
const A4_SHORT = 595.32;
const A4_LONG = 841.92;
const NORMAL_SIZE = 9;
function toItems(tc: TextContent): Item[] {
  const raw = tc.items.filter((it) => it.str && it.str.trim() && it.transform?.length >= 6);
  // 글자 방향: 대부분의 글자가 향하는 쪽을 90° 단위로 맞춘다
  const ang = median(raw.map((it) => Math.atan2(it.transform[1], it.transform[0])));
  const q = Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
  const cos = Math.round(Math.cos(q)), sin = Math.round(Math.sin(q));
  // 쪽 크기: 글자를 바로 세운 방향의 가로·세로를 A4(세로 쪽이면 세로 A4, 가로 쪽이면 가로 A4)에 맞춘다
  const v = tc.view && tc.view.length >= 4 && tc.view.every(Number.isFinite) ? tc.view : null;
  const ox = v ? Math.min(v[0], v[2]) : 0, oy = v ? Math.min(v[1], v[3]) : 0;
  let kx = 1, ky = 1;
  if (v) {
    const pw = Math.abs(v[2] - v[0]), ph = Math.abs(v[3] - v[1]);
    const [uw, uh] = sin ? [ph, pw] : [pw, ph];
    if (uw > 0 && uh > 0) {
      kx = (uw > uh ? A4_LONG : A4_SHORT) / uw;
      ky = (uw > uh ? A4_SHORT : A4_LONG) / uh;
    }
  }
  // 글자 크기: 쪽을 맞춘 뒤에도 본문 글자 높이가 보통 범위를 벗어나면(쪽 크기는 그대로 두고 내용만 키운 PDF 등) 그 비율만큼 더 맞춘다
  const size = median(raw.map((it) => Math.hypot(it.transform[2], it.transform[3]) * ky).filter((s) => s > 0));
  const f = !size || (size >= 6 && size <= 14) ? 1 : NORMAL_SIZE / size;
  kx *= f;
  ky *= f;
  return raw.map((it) => {
    const px = it.transform[4] - ox, py = it.transform[5] - oy;
    const x = (px * cos + py * sin) * kx;
    const y = (py * cos - px * sin) * ky;
    const w = Math.abs(it.width || 0) * kx;
    const h = Math.hypot(it.transform[2], it.transform[3]) * ky;
    return { s: (it.str as string).trim(), x, y, w, h, cx: x + w / 2 };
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
  lines.forEach((l) => {
    l.items.sort((a, b) => a.x - b.x);
    l.items = joinNumbers(l.items);
  });
  return lines;
}

// 한 금액이 여러 글자 조각으로 나뉜 경우("-" "113,549", "2,610" "," "092")를 붙인다.
// 바로 붙어 있는(간격이 글자 높이의 절반 미만인) 숫자 조각끼리만 붙이므로 옆 칸의 금액이나 "-" 빈칸과는 섞이지 않는다.
const NUM_PART = /^[-−]?[\d,.]*$/;
function joinNumbers(items: Item[]): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    const s = it.s.replace(/−/g, "-");
    const prev = out[out.length - 1];
    if (prev && NUM_PART.test(prev.s) && NUM_PART.test(s) && !s.startsWith("-") && /\d|^-$/.test(prev.s) &&
      it.x - (prev.x + prev.w) < Math.max(prev.h, it.h) * 0.5) {
      const x1 = it.x + it.w;
      prev.s += s;
      prev.w = x1 - prev.x;
      prev.cx = prev.x + prev.w / 2;
      continue;
    }
    out.push({ ...it, s });
  }
  return out;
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

// 같은 이름의 항목이 여러 곳에 있으면 위에서부터 모두 (값을 못 찾은 곳은 null)
function lookupAll(lines: Line[], label: string): (number | null)[] {
  return findLabels(lines, label).map((hit) => valueFor(lines, hit));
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

// 귀속연월: 제목("2024년 05월 급여명세서")을 먼저 보고, 지급일·입사일 같은 날짜(일까지 있는 것)는 귀속연월로 보지 않는다
function detectPeriod(lines: Line[]): Period | null {
  const texts = lines.map((l) => norm(l.items.map((i) => i.s).join("")));
  const ok = (m: RegExpMatchArray | null) => (m && +m[2] >= 1 && +m[2] <= 12 ? { year: +m[1], month: +m[2] } : null);
  const patterns = [
    /(20\d{2})년(\d{1,2})월(?:분)?(?:\([^)]*\))?급여명세서/,
    /(20\d{2})년(\d{1,2})월[^\d]{0,6}급여/,
    /(20\d{2})년(\d{1,2})월(?!\d{1,2}일)/,
    /(20\d{2})[.\-/](\d{1,2})월?(?:분|귀속)/,
  ];
  for (const re of patterns) {
    for (const t of texts) {
      const p = ok(t.match(re));
      if (p) return p;
    }
  }
  return null;
}

function detectName(lines: Line[]): string {
  // "성      명"처럼 글자 사이를 넓게 띄운 양식도 있다
  for (const hit of findLabels(lines, "성명", 40)) {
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

// 같은 이름의 항목을 쪽 안의 위치마다 모두 읽는다 (검사·확인용)
export function readAll(textContent: TextContent, label: string): (number | null)[] {
  return lookupAll(groupLines(toItems(textContent)), label);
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
