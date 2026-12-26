"use client";

import { useState } from "react";

// 칸을 벗어나거나 Enter를 누를 때 한 번만 저장하는 입력 칸. 저장하지 못하면 원래 값으로 돌아간다
export default function BlurInput({ value, onSave, ...rest }: {
  value: string;
  onSave: (v: string) => Promise<boolean>;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "onBlur">) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      autoComplete="off"
      {...rest}
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
      onBlur={async () => {
        if (draft !== null && draft.trim() !== value) await onSave(draft.trim());
        setDraft(null);
      }}
    />
  );
}
