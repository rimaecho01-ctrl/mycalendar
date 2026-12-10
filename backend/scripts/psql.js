// npm 스크립트용 psql 실행기: OS 셸 차이 없이 .env의 DB URL로 SQL 파일을 실행한다.
// 사용: node --env-file=.env scripts/psql.js <URL 환경 변수 이름> <SQL 파일>
import { spawnSync } from 'node:child_process';

const [urlVar, file] = process.argv.slice(2);
const url = process.env[urlVar];
if (!url || !file) {
  console.error(`사용법: psql.js <URL 환경 변수> <SQL 파일> (${urlVar ?? '?'} 값이 .env에 있어야 한다)`);
  process.exit(1);
}
const r = spawnSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', url, '-f', file], {
  stdio: 'inherit',
  env: { ...process.env, PGCLIENTENCODING: 'UTF8' }, // Windows 콘솔 코드페이지와 무관하게 UTF-8 SQL 파일을 읽는다
});
if (r.error) {
  console.error(`psql 실행 실패: ${r.error.message} (PostgreSQL bin 폴더가 PATH에 있는지 확인)`);
  process.exit(1);
}
process.exit(r.status ?? 1);
