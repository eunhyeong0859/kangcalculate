import { redirect } from "next/navigation";

// 시작 화면은 급여명세서 보험료 합산기
export default function Home() {
  redirect("/insurance");
}
