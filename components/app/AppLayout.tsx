"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useApp } from "./AppProvider";
import ClientSidebar from "./ClientSidebar";
import TopNavigation from "./TopNavigation";

const PayrollUploadModal = dynamic(() => import("../payroll/PayrollUploadModal"), { ssr: false });

// 모든 화면의 공통 틀: 상단 내비게이션 + 왼쪽 회원사 목록 + 작업 영역 + 급여내역 업로드 버튼
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { active, uploadOpen, setUploadOpen, notice, closeNotice } = useApp();
  const router = useRouter();
  return (
    <div className="shell">
      <a className="skip" href="#main">본문으로 건너뛰기</a>
      <TopNavigation />
      <div className="shell-body">
        <ClientSidebar />
        <div className="content" id="main" tabIndex={-1}>{children}</div>
      </div>
      <button type="button" className="fab" aria-label="월 급여내역 업로드" onClick={() => (active ? setUploadOpen(true) : router.push("/login"))}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <span className="fab-tip" aria-hidden="true">월 급여내역 업로드</span>
      </button>
      {uploadOpen && active && <PayrollUploadModal onClose={() => setUploadOpen(false)} />}
      <div className="notice-area" role="status">
        {notice && (
          <div className={"notice" + (notice.bad ? " bad" : "")}>
            <span>{notice.text}</span>
            {notice.undo && <button type="button" onClick={() => { notice.undo!(); closeNotice(); }}>되돌리기</button>}
            <button type="button" className="notice-x" aria-label="안내 닫기" onClick={closeNotice}>×</button>
          </div>
        )}
      </div>
    </div>
  );
}
