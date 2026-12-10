import { defineConfig } from 'vitest/config';

process.loadEnvFile('.env'); // npm 스크립트는 backend/에서 실행된다
const testDbUrl = process.env.TEST_DATABASE_URL;
if (!testDbUrl || testDbUrl === process.env.DATABASE_URL) {
  throw new Error(
    'TEST_DATABASE_URL이 없거나 DATABASE_URL과 같습니다(개발 DB를 비우지 않도록 중단)',
  );
}
// --mode tz-ny: 시간대 무관 증명용 실행(BE-06). 워커는 이 env를 물려받아 시작 시점부터 해당 TZ(T-04)
export default defineConfig(({ mode }) => {
  const tz = mode === 'tz-ny' ? 'America/New_York' : 'UTC';
  process.env.TZ = tz;
  return {
    test: {
      fileParallelism: false, // 테스트 파일들이 같은 테스트 DB를 비운다
      env: {
        TZ: tz,
        DATABASE_URL: testDbUrl,
        JWT_SECRET: 'test-only-jwt-secret-0123456789abcdef',
        APP_ORIGIN: 'http://localhost:5173',
        PORT: '0',
        LOG_LEVEL: 'silent',
      },
      coverage: {
        provider: 'v8',
        include: ['src/**/*.ts'],
        exclude: ['src/server.ts', 'src/**/*.d.ts'],
        reporter: ['text'],
      },
    },
  };
});
