// 급여명세서 파일명의 버전: "(ver2)", "_ver.3", "v1.2" 등. 여러 번 나오면 마지막 것, 없으면 ver1로 본다.
const VER_RE = /(?<![a-z])v(?:er(?:sion)?)?[\s._-]*(\d+(?:\.\d{1,2}(?!\d))*)/gi;

export type Version = number[];

export function versionOf(fileName: string): Version {
  const all = [...fileName.normalize("NFKC").replace(/\.pdf$/i, "").matchAll(VER_RE)];
  return all.length ? all[all.length - 1][1].split(".").map(Number) : [1];
}

/** a가 높으면 양수, 낮으면 음수, 같으면 0 */
export function compareVersion(a: Version, b: Version): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
