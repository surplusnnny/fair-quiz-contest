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
};

export default nextConfig;
