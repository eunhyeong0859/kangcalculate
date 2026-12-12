// Supabase 오류를 사용자가 읽을 안내 문구로 바꾼다.
// 우리 함수가 일부러 낸 오류(P0001)는 이미 한국어 안내이므로 그대로, 그 밖의 영어 원문은 콘솔에만 남긴다.
interface DbError {
  code?: string;
  message?: string;
}

export function dbErrorText(error: DbError, fallback: string): string {
  if (error.code === "P0001" && error.message) return error.message;
  console.error(error);
  if (/fetch|network|timeout/i.test(error.message || "")) return `${fallback} 인터넷 연결을 확인하고 다시 해 보세요.`;
  return fallback;
}
