// 엑셀에서 PDF로 내보낸 '퇴직연금(DC형) 납입액 산정내역'과 같은 모양을 캔버스에 그린 뒤, A4 가로 PDF로 감싼다.
// 좌표는 엑셀 PDF를 80dpi로 렌더링했을 때의 픽셀(1248×882) 기준.
import { dcYears, payOf, paySum, totalOf, type Wages, type Worker } from "./dc";
import { digits, fmt } from "./format";

const PDF_W = 1248;
const PDF_H = 882;
const PDF_SCALE = 2.5;
const PDF_FONT = '"Malgun Gothic", "맑은 고딕", "IBM Plex Sans KR", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

const ymdDots = (v: string) => {
  const d = digits(v);
  return d.length === 8 ? `${d.slice(0, 4)}. ${d.slice(4, 6)}. ${d.slice(6, 8)}.` : String(v || "");
};
const todayParts = (): [number, string, string] => {
  const t = new Date();
  return [t.getFullYear(), String(t.getMonth() + 1).padStart(2, "0"), String(t.getDate()).padStart(2, "0")];
};

export interface DcPdfInput {
  workers: Worker[];
  wages: Wages;
  start: number | null;
  company: string;
}

export function dcPdfName(workers: Worker[], company: string): string {
  const [y, m, d] = todayParts();
  const names = workers.map((w) => (w.name || "").trim()).filter(Boolean);
  const who = names.length ? `${names[0]}님${names.length > 1 ? ` 외 ${names.length - 1}명` : ""}` : "";
  const co = (company || "").trim();
  return `${String(y).slice(2)}${m}${d}-퇴직연금DC형 산정내역${who}${co ? "-" + co : ""}.pdf`.replace(/[\\/:*?"<>|]/g, "_");
}

function drawPages({ workers, wages, start, company }: DcPdfInput): HTMLCanvasElement[] {
  let years = dcYears(start).filter((y) => workers.some((w) => totalOf(wages, w, y) != null));
  if (!years.length && start) years = [start];
  const X0 = 44, X1 = 1201;
  const base = [39, 74, 120, 90, 89], yearW = [106, 107], sumW = 106;
  const raw = [...base, ...years.flatMap(() => yearW), sumW];
  const k = (X1 - X0) / raw.reduce((a, b) => a + b, 0);
  const xs = [X0];
  raw.forEach((w) => xs.push(xs[xs.length - 1] + w * k));
  const fs = 12 * Math.max(0.62, Math.min(1, k));
  const ROW = 23, TOP = 163, HEAD = 44;
  const perPage = Math.floor((PDF_H - 40 - TOP - HEAD) / ROW);
  const [ty, tm, td] = todayParts();
  const rows = workers.map((w, i) => ({ w, i }));
  const pages: HTMLCanvasElement[] = [];
  const sumOf = (f: (w: Worker) => number) => workers.reduce((s, w) => s + f(w), 0);

  for (let p = 0; p === 0 || p * perPage < rows.length + 1; p++) {
    const slice = rows.slice(p * perPage, (p + 1) * perPage);
    const isLast = (p + 1) * perPage >= rows.length + 1;
    const cv = document.createElement("canvas");
    cv.width = PDF_W * PDF_SCALE;
    cv.height = PDF_H * PDF_SCALE;
    const c = cv.getContext("2d")!;
    c.scale(PDF_SCALE, PDF_SCALE);
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, PDF_W, PDF_H);
    c.fillStyle = "#000000";
    c.strokeStyle = "#000000";
    c.textBaseline = "middle";
    const font = (size: number, bold?: boolean) => { c.font = `${bold ? 700 : 400} ${size}px ${PDF_FONT}`; };
    const text = (v: string | number | null, x0: number, x1: number, y: number, align: CanvasTextAlign, size: number, bold?: boolean) => {
      const s = String(v ?? "");
      let sz = size;
      font(sz, bold);
      while (sz > 6 && c.measureText(s).width > x1 - x0 - 8) { sz -= 0.5; font(sz, bold); }
      c.textAlign = align;
      c.fillText(s, align === "right" ? x1 - 5 : align === "left" ? x0 + 5 : (x0 + x1) / 2, y);
    };
    const line = (x0: number, y0: number, x1: number, y1: number) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };

    // 제목·회사명·작성일
    font(23, true); c.textAlign = "center"; c.fillText("퇴직연금(DC형) 납입액 산정내역", PDF_W / 2, 84);
    font(12.5, true); c.textAlign = "left";
    c.fillText(`회 사 명 : ${company || ""}`, 47, 118);
    c.fillText(`작 성 일 : ${ty}. ${tm}. ${td}.`, 47, 140);

    // 머리글
    const yearCol = (j: number) => 5 + j * 2;
    const sumCol = 5 + years.length * 2;
    c.fillStyle = "#f2f2f2"; c.fillRect(X0, TOP, X1 - X0, HEAD); c.fillStyle = "#000000";
    c.lineWidth = 0.8;
    ["순번", "근로자명", "주민번호", "입사일"].forEach((h, j) => text(h, xs[j], xs[j + 1], TOP + HEAD / 2, "center", fs, true));
    text("최종 근로일", xs[4], xs[5], TOP + HEAD / 2 - 8, "center", fs, true);
    text("(퇴사)", xs[4], xs[5], TOP + HEAD / 2 + 9, "center", fs, true);
    years.forEach((y, j) => {
      const a = yearCol(j);
      text(`${y}년도`, xs[a], xs[a + 2], TOP + 11, "center", fs, true);
      text("임금총액", xs[a], xs[a + 1], TOP + 33, "center", fs, true);
      text("퇴직연금 납입액", xs[a + 1], xs[a + 2], TOP + 33, "center", fs, true);
    });
    text("퇴직연금", xs[sumCol], xs[sumCol + 1], TOP + HEAD / 2 - 8, "center", fs, true);
    text("납입액 합계", xs[sumCol], xs[sumCol + 1], TOP + HEAD / 2 + 9, "center", fs, true);

    // 본문
    let y = TOP + HEAD;
    slice.forEach(({ w, i }) => {
      const mid = y + ROW / 2;
      text(i + 1, xs[0], xs[1], mid, "center", fs);
      text(w.name, xs[1], xs[2], mid, "center", fs);
      text(w.rrn, xs[2], xs[3], mid, "center", fs);
      text(ymdDots(w.hired), xs[3], xs[4], mid, "center", fs);
      text(ymdDots(w.left), xs[4], xs[5], mid, "center", fs);
      years.forEach((yy, j) => {
        const a = yearCol(j);
        text(fmt(totalOf(wages, w, yy)), xs[a], xs[a + 1], mid, "right", fs);
        text(fmt(payOf(wages, w, yy)), xs[a + 1], xs[a + 2], mid, "right", fs);
      });
      text(fmt(paySum(wages, w, years)), xs[sumCol], xs[sumCol + 1], mid, "right", fs, true);
      y += ROW;
    });
    if (isLast) {
      const mid = y + ROW / 2;
      text("총          계", xs[0], xs[5], mid, "center", fs, true);
      years.forEach((yy, j) => {
        const a = yearCol(j);
        text(fmt(sumOf((w) => totalOf(wages, w, yy) || 0)), xs[a], xs[a + 1], mid, "right", fs, true);
        text(fmt(sumOf((w) => payOf(wages, w, yy) || 0)), xs[a + 1], xs[a + 2], mid, "right", fs, true);
      });
      text(fmt(sumOf((w) => paySum(wages, w, years))), xs[sumCol], xs[sumCol + 1], mid, "right", fs, true);
      y += ROW;
    }

    // 테두리
    c.strokeRect(X0, TOP, X1 - X0, y - TOP);
    line(xs[5], TOP + HEAD / 2, xs[sumCol], TOP + HEAD / 2);
    for (let r = TOP + HEAD; r < y; r += ROW) line(X0, r, X1, r);
    xs.slice(1, -1).forEach((x, j) => {
      const col = j + 1;
      const inYearPair = col > 5 && col < sumCol && (col - 5) % 2 === 1;
      const totalSpan = isLast && col < 5;
      line(x, inYearPair ? TOP + HEAD / 2 : TOP, x, totalSpan ? y - ROW : y);
    });
    pages.push(cv);
  }
  return pages;
}

// 캔버스 → PDF 바이트. 이미지는 무손실(Flate), 지원하지 않는 브라우저는 JPEG.
async function canvasImage(cv: HTMLCanvasElement): Promise<{ bytes: Uint8Array; filter: string }> {
  if (typeof CompressionStream === "function") {
    const { data } = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height);
    const rgb = new Uint8Array(cv.width * cv.height * 3);
    for (let i = 0, j = 0; i < data.length; i += 4) { rgb[j++] = data[i]; rgb[j++] = data[i + 1]; rgb[j++] = data[i + 2]; }
    const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));
    return { bytes: new Uint8Array(await new Response(stream).arrayBuffer()), filter: "FlateDecode" };
  }
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/jpeg", 0.95));
  return { bytes: new Uint8Array(await blob!.arrayBuffer()), filter: "DCTDecode" };
}

async function buildPdf(canvases: HTMLCanvasElement[]): Promise<Blob> {
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (b: string | Uint8Array) => {
    const u = typeof b === "string" ? enc.encode(b) : b;
    parts.push(u as BlobPart);
    len += u.length;
  };
  const obj = (n: number, body: (string | Uint8Array)[]) => {
    offsets[n] = len;
    push(`${n} 0 obj\n`);
    body.forEach(push);
    push("\nendobj\n");
  };
  const PW = 841.89, PH = 595.28, n = canvases.length;
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const pageIds = canvases.map((_, i) => 3 + i * 3);
  obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  obj(2, [`<< /Type /Pages /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] /Count ${n} >>`]);
  for (let i = 0; i < n; i++) {
    const cv = canvases[i], id = pageIds[i], img = await canvasImage(cv);
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    obj(id, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`]);
    obj(id + 1, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    obj(id + 2, [`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${img.filter} /Length ${img.bytes.length} >>\nstream\n`, img.bytes, "\nendstream"]);
  }
  const total = 3 + n * 3, xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

// PDF를 만들어 브라우저 다운로드로 저장하고 파일명을 돌려준다
export async function downloadDcPdf(input: DcPdfInput): Promise<string> {
  try {
    await Promise.race([document.fonts.load(`700 16px ${PDF_FONT}`, "가"), new Promise((r) => setTimeout(r, 1500))]);
  } catch {}
  const blob = await buildPdf(drawPages(input));
  const filename = dcPdfName(input.workers, input.company);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return filename;
}
