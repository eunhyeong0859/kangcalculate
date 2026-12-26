import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  // 왼쪽 하단 Next.js 개발 표시 아이콘 숨김 (오류가 생기면 표시는 계속 나온다)
  devIndicators: false,
  // 없앤 보험료 합산기 주소로 들어오면 퇴직정산으로
  redirects: async () => [{ source: "/insurance", destination: "/retire-search", permanent: false }],
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
