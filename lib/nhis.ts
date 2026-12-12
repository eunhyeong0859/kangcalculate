// 국민건강보험공단 '퇴직(연말)정산 보험료 모의계산'(nhis.or.kr) 계산식을 그대로 옮긴 것

// 연도별 [건강보험료율, 장기요양보험료율(건강보험료 대비)]
const NHIS_RATES: Record<number, [number, number]> = {
  2007: [0.0477, 0], 2008: [0.0508, 0.0405], 2009: [0.0508, 0.0478], 2010: [0.0533, 0.0655], 2011: [0.0564, 0.0655],
  2012: [0.058, 0.0655], 2013: [0.0589, 0.0655], 2014: [0.0599, 0.0655], 2015: [0.0607, 0.0655], 2016: [0.0612, 0.0655],
  2017: [0.0612, 0.0655], 2018: [0.0624, 0.0738], 2019: [0.0646, 0.0851], 2020: [0.0667, 0.1025], 2021: [0.0686, 0.1152],
  2022: [0.0699, 0.1227], 2023: [0.0709, 0.1280959097320169], 2024: [0.0709, 0.1295063469675599435825105782792665726375],
  2025: [0.0709, 0.1295063469675599], 2026: [0.0719, 0.13140472878998609],
};

// 연도별 보수월액 [하한, 상한]
const NHIS_PAY_LIMITS: Record<number, [number, number]> = {
  2026: [280667, 127725731], 2025: [279266, 127056982], 2024: [279266, 119625150], 2023: [279266, 110332300],
  2022: [279256, 104536481], 2021: [279300, 102739068], 2020: [278861, 99615293], 2019: [278950, 98537462],
};

const MAX_LIMIT_YEAR = Math.max(...Object.keys(NHIS_PAY_LIMITS).map(Number));

function nhisPayLimit(y: number, joinMonth: number, retireMonth: number): [number, number] {
  if (NHIS_PAY_LIMITS[y]) return NHIS_PAY_LIMITS[y];
  // 표에 아직 없는 해(예: 12월 31일 퇴직으로 상실일이 다음 해 1월 1일)는 가장 최근 해의 상·하한을 쓴다
  if (y > MAX_LIMIT_YEAR) return NHIS_PAY_LIMITS[MAX_LIMIT_YEAR];
  if (y === 2018) return joinMonth < 7 ? [280000, 78100000] : [279810, 99249039];
  if (y > 2011 && y < 2018) return [280000, 78100000];
  if (y === 2011) return retireMonth < 7 ? [280000, 65790000] : [280000, 78100000];
  return [280000, 65790000];
}

export interface SettleInput {
  retire: boolean; // true = 퇴직정산, false = 연말정산
  year: number;
  hired: string; // YYYYMMDD
  lost: string; // YYYYMMDD
  rest?: string; // 휴직일 YYYYMMDD (휴직 기간은 정산 대상에서 뺀다)
  back?: string; // 복직일 YYYYMMDD
  total: number;
  months: number;
  paidHealth: number;
  paidLtc: number;
}
export interface SettleResult {
  mPay: number;
  calMonth: number;
  ltcMonth: number;
  dueHealth: number;
  dueLtc: number;
  health: number;
  ltc: number;
}

const MAX_YEAR = Math.max(...Object.keys(NHIS_RATES).map(Number));

// 공단 모의계산과 같은 입력 검사. 문제가 있으면 안내 문구, 없으면 "".
export function settleError(p: SettleInput): string {
  const { retire, year, hired, lost, rest = "", back = "" } = p;
  if (year < 2007 || year > MAX_YEAR) return `정산년도는 2007~${MAX_YEAR}년만 계산할 수 있습니다.`;
  // 달력에 있는 날짜인지 (2월 30일, 4월 31일 등은 안 됨)
  const md = (d: string) => {
    if (!/^\d{8}$/.test(d)) return false;
    const y = +d.slice(0, 4), m = +d.slice(4, 6), day = +d.slice(6, 8);
    const t = new Date(Date.UTC(y, m - 1, day));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === day;
  };
  if (!md(hired)) return "입사일을 정확히 입력해주세요.";
  if (+hired.slice(0, 4) > year) return "입사일이 정산년도보다 늦습니다. 정산년도나 입사일을 확인해주세요.";
  if (p.months < 1 || p.months > 12) return "정산년도 근무월수는 1~12개월만 입력할 수 있습니다.";
  if (retire) {
    if (!md(lost) || hired > lost) return "입사일과 상실일을 정확히 입력해주세요.";
    // 상실년도는 정산년도와 같아야 한다. 12월 31일 퇴직(상실일 다음 해 1월 1일)만 예외
    if (lost.slice(0, 4) !== String(year) && lost !== `${year + 1}0101`) return "정산년도와 상실년도가 일치해야 합니다.";
  }
  if ((rest || back) && !(/^\d{8}$/.test(rest) && /^\d{8}$/.test(back) && md(rest) && md(back) && rest <= back))
    return "휴직일과 복직일을 둘 다 정확히 입력해주세요.";
  return "";
}

// 2008년은 7월분부터 장기요양을 정산한다 (공단 계산기의 2008년 규칙)
function ltcRate2008(retire: boolean, hired: string, lost: string): number {
  if (!retire) return 0.0405;
  return hired < "20080701" && lost < "20080701" ? 0 : 0.0405;
}

export function nhisSettle(p: SettleInput): SettleResult {
  const { retire, year, hired, lost, total, months, paidHealth, paidLtc } = p;
  const rest = p.rest || "", back = p.back || "";
  const jy = +String(hired).slice(0, 4), jm = +String(hired).slice(4, 6), jd = +String(hired).slice(6, 8);
  const ry = +String(lost).slice(0, 4), rm = +String(lost).slice(4, 6), rd = +String(lost).slice(6, 8);
  const rates = NHIS_RATES[year] || NHIS_RATES[MAX_YEAR];
  const ph = rates[0];
  const ltcPh = year === 2008 ? ltcRate2008(retire, hired, lost) : rates[1];

  let obtain = jd === 1 ? jm : jm + 1; // 취득월: 1일 입사면 그 달, 아니면 다음 달
  let loss = rd === 1 ? rm : rm + 1; // 상실월: 1일 상실이면 그 달, 아니면 다음 달
  if (year > jy) obtain = 1;
  if (year < ry) loss = 13;
  if (!retire) loss = 13;

  // 휴직월수: 휴직월(1일이면 그 달, 아니면 다음 달; 전년도 휴직이면 1월) ~ 복직월(다음 해 복직이면 13)
  let restMonths = 0, restMonthsLtc = 0;
  if (rest && back) {
    const sy = +rest.slice(0, 4), sm = +rest.slice(4, 6), sd = +rest.slice(6, 8);
    const by = +back.slice(0, 4), bm = +back.slice(4, 6), bd = +back.slice(6, 8);
    const rMonth = sy < year ? 1 : sy === year ? (sd === 1 ? sm : sm + 1) : sm;
    const reMonth = by > year ? 13 : by === year ? (bd === 1 ? bm : bm + 1) : bm;
    restMonths = reMonth - rMonth;
    if (rest < "20080701" && back >= "20080701") restMonthsLtc = reMonth - 7;
    else if (rest >= "20080701") restMonthsLtc = restMonths;
  }

  const calMonth = loss - obtain - restMonths; // 산정월수
  let ltcMonth = 0; // 장기요양 산정월수
  if (year >= 2009) ltcMonth = loss - obtain - restMonthsLtc;
  else if (year === 2008) {
    if (!retire) ltcMonth = (hired < "20080701" ? 13 - 7 : 13 - obtain) - restMonthsLtc;
    else if (hired >= "20080701") ltcMonth = loss - obtain - restMonthsLtc;
    else if (lost >= "20080701") ltcMonth = loss - 7 - restMonthsLtc;
  }

  let mPay = months ? Math.floor(total / months) : 0; // 월평균 보수월액
  const [lo, hi] = nhisPayLimit(retire ? ry : year, jm, rm);
  if (mPay < lo) mPay = lo;
  else if (mPay > hi) mPay = hi;

  const monthHealth = Math.floor((mPay * (ph / 2)) / 10) * 10;
  const dueHealth = Math.floor((monthHealth * calMonth) / 10) * 10;
  const dueLtc = Math.floor((monthHealth * ltcPh) / 10) * 10 * ltcMonth;
  return { mPay, calMonth, ltcMonth, dueHealth, dueLtc, health: dueHealth - paidHealth, ltc: dueLtc - paidLtc };
}

export const nextDay = (ymd: string): string => {
  if (!/^\d{8}$/.test(ymd)) return "";
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + 1));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
};
