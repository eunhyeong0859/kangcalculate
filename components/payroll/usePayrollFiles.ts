"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { pickLatest, type PayrollEntry } from "@/lib/payroll/latest";
import { excelErrorStatus, readPayrollFile } from "@/lib/payroll/read";
import type { UploadEntry } from "../ui";

// 올린 급여내역 엑셀을 이 화면 안(메모리)에만 둔다. 저장하거나 서버로 보내지 않는다.
interface Upload {
  id: number;
  name: string;
  status: string;
  bad?: boolean;
  entryIds: string[];
}

export interface PayrollFiles {
  /** 회원사·귀속연월·유형별 최신 버전만 */
  entries: PayrollEntry[];
  /** 파일별 읽은 결과 (파일 목록 표시용) */
  files: UploadEntry[];
  addFiles: (files: File[]) => Promise<void>;
  clear: () => void;
}

const periodLabel = (p: string) => (p ? `${p.slice(0, 4)}년 ${+p.slice(5)}월` : "귀속연월 모름");

export function usePayrollFiles(): PayrollFiles {
  const [all, setAll] = useState<PayrollEntry[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const seq = useRef(0);

  const addFiles = useCallback(async (files: File[]) => {
    for (const f of files) {
      const id = Date.now() + Math.random();
      setUploads((p) => [...p, { id, name: f.name, status: "읽는 중…", entryIds: [] }]);
      const set = (patch: Partial<Upload>) => setUploads((p) => p.map((u) => (u.id === id ? { ...u, ...patch } : u)));
      try {
        const sheets = await readPayrollFile(f);
        if (!sheets.length) { set({ status: "급여내역 표(성명 열)를 찾지 못함", bad: true }); continue; }
        const entries = sheets.map((sheet, i) => ({ id: `${id}-${i}`, sheet, seq: ++seq.current }));
        setAll((p) => [...p, ...entries]);
        const s = sheets[0];
        set({
          status: sheets.length > 1
            ? `시트 ${sheets.length}개 · 근로자 ${sheets.reduce((n, x) => n + x.rows.length, 0)}명`
            : `${periodLabel(s.meta.period)}${s.meta.payType ? " " + s.meta.payType : ""} · 근로자 ${s.rows.length}명`,
          entryIds: entries.map((e) => e.id),
        });
      } catch (e) {
        set({ status: excelErrorStatus(e), bad: true });
      }
    }
  }, []);

  const clear = useCallback(() => { setAll([]); setUploads([]); }, []);

  const { latest, superseded } = useMemo(() => pickLatest(all), [all]);

  // 새 버전에 밀려난 파일은 목록에서 '제외'로 알린다
  const files = useMemo<UploadEntry[]>(() => {
    const gone = new Map(superseded.map((s) => [s.entry.id, s.by]));
    return uploads.map((u) => {
      if (!u.entryIds.length || !u.entryIds.every((eid) => gone.has(eid))) return u;
      const by = gone.get(u.entryIds[0])!;
      return { ...u, status: `최신 버전(${by.sheet.fileName})이 있어 제외`, bad: true };
    });
  }, [uploads, superseded]);

  return { entries: latest, files, addFiles, clear };
}
