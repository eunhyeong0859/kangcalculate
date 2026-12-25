"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/format";

export function Ico({ children }: { children: React.ReactNode }) {
  return (
    <span className="ico" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </span>
  );
}

export const IcoFile = () => (
  <Ico>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6M9 14h6M9 18h4" />
  </Ico>
);

// 복사 버튼: 누르면 잠깐 '복사됨'으로 바뀐다
export function CopyButton({
  getText,
  label = "복사",
  className = "btn ghost",
  onResult,
  ...rest
}: {
  getText: () => string;
  label?: string;
  className?: string;
  onResult?: (ok: boolean) => void;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "className">) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      {...rest}
      className={className + (state === "ok" ? " done" : "")}
      onClick={async () => {
        const ok = await copyText(getText());
        onResult?.(ok);
        setState(ok ? "ok" : "fail");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setState("idle"), 1500);
      }}
    >
      {state === "idle" ? label : state === "ok" ? "복사됨" : "실패"}
    </button>
  );
}

// 두 번 눌러야 실행되는 위험 버튼
export function ConfirmButton({
  onConfirm,
  label,
  confirmLabel,
  className,
  delay = 2500,
  ...rest
}: {
  onConfirm: () => void;
  label: React.ReactNode;
  confirmLabel: React.ReactNode;
  className?: string;
  delay?: number;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "className">) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      {...rest}
      // 눌린 상태는 화면 낭독기에도 알린다 (aria-label이 있으면 바뀐 글자가 읽히지 않으므로)
      aria-label={armed && rest["aria-label"] ? `${rest["aria-label"]}: 한 번 더 누르면 실행됩니다` : rest["aria-label"]}
      className={(className || "") + (armed ? " armed" : "")}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          timer.current = setTimeout(() => setArmed(false), delay);
          return;
        }
        clearTimeout(timer.current);
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

// 숫자 입력 칸: 입력 중에는 친 그대로, 벗어나면 committed 표시값으로 돌아간다
export function NumCell({
  shown,
  onType,
  onLeave,
  ...rest
}: {
  shown: string;
  onType: (raw: string) => void;
  onLeave?: (raw: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur">) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...rest}
      value={draft ?? shown}
      inputMode="numeric"
      autoComplete="off"
      onChange={(e) => {
        setDraft(e.target.value);
        onType(e.target.value);
      }}
      onBlur={(e) => {
        // 친 적이 있을 때만 알린다 (눌렀다 나오기만 한 칸은 그대로 둔다)
        if (draft !== null) onLeave?.(e.target.value);
        setDraft(null);
        e.target.scrollLeft = 0;
      }}
    />
  );
}

// PDF·엑셀 끌어다 놓기 / 눌러서 선택 영역
export const PDF_XLSX_ACCEPT = "application/pdf,.pdf,.xlsx,.xlsm,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export function DropZone({
  id,
  onFiles,
  row,
  accept = "application/pdf,.pdf",
  children,
}: {
  id: string;
  onFiles: (files: FileList) => void;
  row?: boolean;
  accept?: string;
  children: React.ReactNode;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <label
        className={"drop" + (row ? " row" : "") + (over ? " over" : "")}
        role="button"
        tabIndex={0}
        htmlFor={id}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            input.current?.click();
          }
        }}
        onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); setOver(false); }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          onFiles(e.dataTransfer.files);
        }}
      >
        {children}
      </label>
      <input
        ref={input}
        type="file"
        id={id}
        accept={accept}
        multiple
        hidden
        onChange={(e) => {
          onFiles(e.target.files!);
          e.target.value = "";
        }}
      />
    </>
  );
}

// 영역 밖 아무 곳에 PDF·엑셀을 놓아도 받는다
export function usePageDrop(onFiles: (files: FileList) => void) {
  const cb = useRef(onFiles);
  useEffect(() => {
    cb.current = onFiles;
  });
  useEffect(() => {
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      if ((e.target as Element | null)?.closest?.(".drop")) return;
      if (e.dataTransfer?.files.length) cb.current(e.dataTransfer.files);
    };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", drop);
    };
  }, []);
}

export interface UploadEntry {
  id: number;
  name: string;
  status: string;
  bad?: boolean;
}

export function FileList({ files }: { files: UploadEntry[] }) {
  return (
    <ul className="files">
      {files.map((f) => (
        <li key={f.id} className={f.bad ? "bad" : undefined}>
          <span className="fname">{f.name}</span>
          <span className={"st" + (f.bad ? " bad" : "")}>{f.status}</span>
        </li>
      ))}
    </ul>
  );
}

// 몇 초 뒤 사라지는 안내 문구
export function useToast(): [string, (msg: string, sticky?: boolean) => void] {
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const show = useCallback((m: string, sticky?: boolean) => {
    setMsg(m);
    clearTimeout(timer.current);
    if (!sticky) timer.current = setTimeout(() => setMsg(""), 3000);
  }, []);
  return [msg, show];
}
