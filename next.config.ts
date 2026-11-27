import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents는 끔: 화면마다 로그인 사용자의 데이터를 그리므로 요청마다 동적으로 그림
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // 다른 사이트가 이 앱을 iframe에 넣어 단추를 누르게 하는 공격을 막음(보안 검토 L6)
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
