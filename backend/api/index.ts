// Vercel 서버리스 진입점. 운영 VM 배포(PM2, server.ts)와 별개로 같은 Express 앱을 재사용한다.
// config가 PORT를 요구하지만 서버리스에서는 listen하지 않으므로 기본값을 채운 뒤 앱을 불러온다.
process.env.PORT ??= '3000';
const { createApp } = await import('../src/app.ts');

export default createApp();
