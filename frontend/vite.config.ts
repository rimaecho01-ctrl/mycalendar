import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 시간대 검증 모드: 워커가 프로세스 시작부터 TZ 를 상속하도록 설정 로드 시점에 정한다(NFR-04).
const TZ_BY_MODE: Record<string, string> = {
  'tz-la': 'America/Los_Angeles',
  'tz-kiritimati': 'Pacific/Kiritimati',
};

export default defineConfig(({ mode }) => {
  const zone = TZ_BY_MODE[mode];
  if (zone) process.env.TZ = zone;
  return {
    plugins: [react()],
    build: {
      rolldownOptions: {
        // 운영 빌드에서 console·debugger 제거
        output: {
          minify: { compress: { dropConsole: mode === 'production', dropDebugger: true } },
        },
      },
    },
    server: { port: 5173, strictPort: true },
    test: {
      // jsdom의 URL은 node:fs가 받지 못하므로(파일을 읽는 테스트 때문에) DOM이 필요한 .tsx 테스트만 jsdom으로 돌린다
      projects: [
        {
          extends: true,
          test: { name: 'node', environment: 'node', include: ['src/**/*.test.ts'] },
        },
        {
          extends: true,
          test: { name: 'dom', environment: 'jsdom', include: ['src/**/*.test.tsx'] },
        },
      ],
    },
  };
});
