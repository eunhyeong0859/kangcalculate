"use client";

import { useState } from "react";

const SUGGEST = ["식대", "차량유지비", "자가운전보조금", "육아수당", "보육수당", "연구활동비", "야간근로수당"];

// 비과세 항목명: 급여내역의 항목명과 같으면 보수총액에서 뺀다 (띄어쓰기는 무시)
export default function NontaxEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState("");
  const add = (v: string) => { const t = v.trim(); if (t && !value.includes(t)) onChange([...value, t]); };
  return (
    <div className="nontax">
      <div className="chips">
        <strong>비과세 항목</strong>
        {!value.length && <span className="hint">없음 (지급합계 전체가 과세 보수)</span>}
        {value.map((n) => (
          <span className="chip soft" key={n}>{n}<button type="button" aria-label={`${n} 삭제`} onClick={() => onChange(value.filter((x) => x !== n))}>×</button></span>
        ))}
        <form className="add-row" onSubmit={(e) => { e.preventDefault(); add(text); setText(""); }}>
          <input type="text" value={text} placeholder="항목명" aria-label="비과세 항목명" onChange={(e) => setText(e.target.value)} />
          <button className="btn ghost" type="submit" disabled={!text.trim()}>추가</button>
        </form>
      </div>
      <div className="suggest">자주 쓰는 항목:
        {SUGGEST.filter((s) => !value.includes(s)).map((s) => <button type="button" key={s} onClick={() => add(s)}>+ {s}</button>)}
      </div>
    </div>
  );
}
