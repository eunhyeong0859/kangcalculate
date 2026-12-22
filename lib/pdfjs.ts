import type { TextContent } from "./parser";

interface PdfPage {
  view: number[];
  getTextContent(): Promise<TextContent>;
}
interface PdfDoc {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
}
interface PdfJs {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument(opts: { data: Uint8Array; isEvalSupported: boolean }): { promise: Promise<PdfDoc> };
}
declare global {
  interface Window {
    pdfjsLib?: PdfJs;
  }
}

let loading: Promise<PdfJs> | null = null;

// public/lib 의 pdf.js 를 처음 필요할 때 한 번만 불러온다
export function loadPdfjs(): Promise<PdfJs> {
  if (loading) return loading;
  loading = new Promise<PdfJs>((resolve, reject) => {
    const done = () => {
      const lib = window.pdfjsLib;
      if (!lib) return reject(new Error("pdfjs missing"));
      lib.GlobalWorkerOptions.workerSrc = "/lib/pdf.worker.min.js";
      resolve(lib);
    };
    if (window.pdfjsLib) return done();
    const s = document.createElement("script");
    s.src = "/lib/pdf.min.js";
    s.onload = done;
    s.onerror = () => {
      loading = null;
      reject(new Error("pdfjs load failed"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

// PDF 한 파일의 쪽별 텍스트 항목과 쪽 크기 (쪽마다 크기가 달라도 쪽별로 따로 맞춰 읽는다)
export async function readPdfPages(file: File): Promise<TextContent[]> {
  const lib = await loadPdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const pages: TextContent[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    pages.push({ items: tc.items, view: page.view });
  }
  return pages;
}

export const pdfErrorStatus = (e: unknown): string =>
  (e as { name?: string } | null)?.name === "PasswordException" ? "암호가 걸린 PDF" : "읽을 수 없는 PDF";

export const isPdf = (f: File): boolean => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
