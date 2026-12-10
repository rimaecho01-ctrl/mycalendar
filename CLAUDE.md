# MyCalendar

일정 관리·공유 웹앱. React 프론트엔드(`frontend/`)와 Express API(`backend/`)를 한 저장소에 독립 폴더로 둔다.

## 문서 목록

문서가 규칙의 원천이다. 코드는 문서를 구현할 뿐 새 규칙을 만들지 않는다(5-project-principle P-01). 버전·상태·변경 이력은 각 문서 첫머리의 메타 표를 본다.

| 파일 | 내용 | 주요 ID |
|---|---|---|
| [docs/1-domain-definition.md](docs/1-domain-definition.md) | 도메인 정의서: 용어, 비즈니스 규칙, 유스케이스, 상태 머신, 검증 예시 | BR, UC, REQ |
| [docs/2-prd.md](docs/2-prd.md) | PRD: 기능·비기능 요구사항, 인증/토큰 결정, 배포 환경, 위험 | FR, NFR, PQ, RK |
| [docs/3-user-scenario.md](docs/3-user-scenario.md) | 사용자 시나리오와 예외 흐름 | SC, F |
| [docs/4-wireframes.md](docs/4-wireframes.md) | 화면별 와이어프레임과 화면 명세 | SCR, W |
| [docs/images/](docs/images/) | 와이어프레임 이미지 | |
| [docs/5-project-principle.md](docs/5-project-principle.md) | 프로젝트 구조 설계 원칙: 레이어, 네이밍, 테스트, 보안·운영, 디렉토리 구조 | P, L, N, T, S, AQ |
| [docs/6-arch-diagram.md](docs/6-arch-diagram.md) | 기술 아키텍처 다이어그램(배포, 레이어, 인증 흐름) | |
| [docs/7-erd.md](docs/7-erd.md) | ERD(데이터 모델) | DQ |
| [docs/7-schema.sql](docs/7-schema.sql) | PostgreSQL 18 DDL(7-erd.md 기준) | |
| [docs/8-plan.md](docs/8-plan.md) | 작업 실행 계획(WBS) | BE 등 작업 ID |
| [docs/9-style.md](docs/9-style.md) | 프론트엔드 스타일 가이드: 레이아웃, 디자인 토큰(색·글자·간격), 컴포넌트 규칙, FullCalendar 매핑 | ST |
| [backend/swagger.yaml](backend/swagger.yaml) | REST API 명세(OpenAPI 3.0.3). 버전·변경 이력은 `info.description` 표와 `x-changelog`에 같은 내용으로 둔다 | APQ |
| [prompt/](prompt/) | 문서 생성에 쓴 프롬프트(도메인 정의서, PRD) | |

## 문서 수정 규칙

- 문서를 고치면 메타 표의 버전·최종 수정일과 변경 이력 행을 함께 갱신한다.
- ID는 폐기해도 재사용하지 않는다(폐기 행을 남긴다).
- swagger.yaml이 docs와 다르면 docs를 따른다. docs에 없거나 docs끼리 어긋나는 부분은 swagger에 [가정]/APQ로 남긴다.
