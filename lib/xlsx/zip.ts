// .xlsx(zip) 안의 파일을 브라우저에서 꺼낸다. 외부 라이브러리·서버 없이 DecompressionStream으로 푼다.

export type ZipFiles = Map<string, Uint8Array>;

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** zip 안의 파일 중 want(이름)가 참인 것만 풀어 돌려준다 */
export async function unzip(buf: ArrayBuffer | Uint8Array, want: (name: string) => boolean = () => true): Promise<ZipFiles> {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  // 끝에서부터 중앙 디렉터리 끝 표시(EOCD)를 찾는다
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("NOT_ZIP");
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const out: ZipFiles = new Map();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (u32(b, p) !== 0x02014b50) throw new Error("BAD_ZIP");
    const method = u16(b, p + 10);
    const csize = u32(b, p + 20);
    const nameLen = u16(b, p + 28), extraLen = u16(b, p + 30), commentLen = u16(b, p + 32);
    const local = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const lNameLen = u16(b, local + 26), lExtraLen = u16(b, local + 28);
    const start = local + 30 + lNameLen + lExtraLen;
    const data = b.subarray(start, start + csize);
    if (method === 0) out.set(name, data.slice());
    else if (method === 8) out.set(name, await inflateRaw(data));
    else throw new Error("UNSUPPORTED_ZIP");
  }
  return out;
}
