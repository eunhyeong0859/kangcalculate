"use client";

import { useEffect, useRef, useState } from "react";

// 눌러서 여는 목록. 바깥을 누르거나 Esc, 초점이 나가면 닫힌다
export default function Menu({ label, className, align = "left", children, popClassName = "menu-pop", ...rest }: {
  label: React.ReactNode;
  className: string;
  align?: "left" | "right";
  popClassName?: string;
  children: (close: () => void) => React.ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onClick" | "className">) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);
  return (
    <div
      ref={box}
      className="menu"
      onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); btn.current?.focus(); } }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}
    >
      <button {...rest} ref={btn} type="button" className={className} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{label}</button>
      {open && <div className={popClassName + (align === "right" ? " right" : "")}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
