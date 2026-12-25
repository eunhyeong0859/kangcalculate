// 테스트용 .xlsx를 메모리에서 만든다 (무압축 zip). 회원사마다 다른 항목 구성을 흉내 낼 때 쓴다.

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zipStore(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(lh.buffer), nb, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nb.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
  let p = 0;
  for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}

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
