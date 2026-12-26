// 테스트용 .xlsx를 메모리에서 만든다 (무압축 zip). 회원사마다 다른 항목 구성을 흉내 낼 때 쓴다.

import { zipStore } from "../../lib/xlsx/zip.ts";

const colName = (c: number) => { let s = ""; for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 셀 값: 문자열·숫자·null, 또는 { f: 수식, v: 저장된 결과(없으면 결과 미저장) } */
export type TCell = string | number | null | { f: string; v?: number | string };
/** style: 0 기본, 1 헤더(테두리 사방, 가운데), 2 헤더 그룹(선택 영역의 가운데로, 테두리 위·아래) */
export interface TSheet { name: string; rows: TCell[][]; styles?: number[][]; merges?: string[] }

export function makeXlsx(sheets: TSheet[]): Uint8Array {
  const files: Record<string, string> = {};
  files["[Content_Types].xml"] = `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`;
  files["xl/workbook.xml"] = `<?xml version="1.0"?><workbook xmlns:r="r"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  files["xl/_rels/workbook.xml.rels"] = `<?xml version="1.0"?><Relationships>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}</Relationships>`;
  files["xl/styles.xml"] = `<?xml version="1.0"?><styleSheet><borders count="3"><border><left/><right/><top/><bottom/></border>` +
    `<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/></border>` +
    `<border><left/><right/><top style="thin"/><bottom style="thin"/></border></borders>` +
    `<cellXfs count="3"><xf numFmtId="0" borderId="0"/><xf numFmtId="0" borderId="1"><alignment horizontal="center"/></xf><xf numFmtId="0" borderId="2"><alignment horizontal="centerContinuous"/></xf></cellXfs></styleSheet>`;
  sheets.forEach((s, i) => {
    const rows = s.rows.map((row, ri) => {
      const cells = row.map((v, ci) => {
        const ref = `${colName(ci + 1)}${ri + 1}`;
        const st = s.styles?.[ri]?.[ci] ?? 0;
        const sa = st ? ` s="${st}"` : "";
        if (v == null) return st ? `<c r="${ref}"${sa}/>` : "";
        if (typeof v === "number") return `<c r="${ref}"${sa}><v>${v}</v></c>`;
        if (typeof v === "string") return `<c r="${ref}"${sa} t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
        const t = typeof v.v === "string" ? ` t="str"` : "";
        return `<c r="${ref}"${sa}${t}><f>${esc(v.f)}</f>${v.v != null ? `<v>${esc(String(v.v))}</v>` : ""}</c>`;
      }).join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    }).join("");
    const merges = s.merges?.length ? `<mergeCells>${s.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : "";
    files[`xl/worksheets/sheet${i + 1}.xml`] = `<?xml version="1.0"?><worksheet><sheetData>${rows}</sheetData>${merges}</worksheet>`;
  });
  return zipStore(files);
}
