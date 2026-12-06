export const fmt = (n: number | null | undefined): string =>
  n == null ? "" : Math.round(n).toLocaleString("ko-KR");

export const digits = (v: unknown): string => String(v ?? "").replace(/[^\d]/g, "");

export const numOf = (v: unknown): number =>
  Number(String(v ?? "").replace(/[^\d.\-]/g, "")) || 0;

export const signed = (n: number): string => (n > 0 ? "+" : "") + fmt(n);

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
    return ok;
  }
}
