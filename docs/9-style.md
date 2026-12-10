# MyCalendar 프론트엔드 스타일 가이드 (초안)

| 항목 | 내용 |
|---|---|
| 문서 버전 | v0.8 |
| 상태 | 초안 |
| 최종 수정일 | 2026-12-10 |
| 기준 문서 | [2-prd.md](2-prd.md) v0.3, [4-wireframes.md](4-wireframes.md) v0.3, [5-project-principle.md](5-project-principle.md) v0.1, [8-plan.md](8-plan.md) v0.10 |
| 참고 자료 | 상용 웹 캘린더의 월 뷰·주 뷰 화면 캡처 2장(1906×929, 1894×918) |

### 변경 이력

| 버전 | 일자 | 작성자 | 변경 내용 |
|---|---|---|---|
| v0.1 | 2026-12-09 | Claude | 최초 작성. 화면 캡처 2장에서 레이아웃 치수·색·글자 크기를 읽어 디자인 토큰, 레이아웃, 컴포넌트 규칙, FullCalendar 매핑을 정리. 4-wireframes와 어긋나는 점 3건은 8장에 올림. |
| v0.2 | 2026-12-09 | Claude | FE-02 구현에 필요한 경고 색 토큰 2개(`--color-bg-warning`, `--color-border-warning`)를 3.2 표와 6장 토큰 초안에 추가 [가정]. 세션 만료 배너에 쓴다. |
| v0.3 | 2026-12-09 | Claude | FE-03 구현에 필요한 컨트롤 높이 토큰 `--control-height`(32px, 모바일 40px)를 ST-09·ST-15와 6장 토큰 초안에 추가 [가정]. 기존 간격 토큰으로는 모바일 40px을 표현할 수 없다. |
| v0.4 | 2026-12-09 | Claude | FE-04(앱 셸·공통 컴포넌트) 구현에 맞춰 갱신. 사이드바 폭을 4-wireframes·8-plan의 220px로 통일(ST-04, ST-Q7). 셸 치수·층 토큰(`--bottom-tab-height`, `--fab-size`, `--modal-width`, `--dialog-width`, `--z-*`)을 ST-18과 6장에 신설 [가정]. 3.3 소유자 색 배정을 "구독자 화면 순번"에서 "소유자 ID 기반 (id−1) mod 8"로 정정(ST-Q4). ST-05는 FE-04가 SCR-03 내비 4항목만 구현함을 명시(ST-Q8). `--radius-round`를 `999px`로 정정. 6장 토큰 초안을 tokens.css와 동기화(ST-Q9). |
| v0.5 | 2026-12-09 | Claude | FE-05(카테고리 관리 화면) 구현에 맞춰 갱신. ST-17 아이콘에 점 세 개(`IconMore`)를 추가해 9개로 했다 [가정]. 새 토큰은 없다. |
| v0.6 | 2026-12-10 | Claude | FE-06~09(일정 등록·상세·목록·캘린더) 구현에 필요한 치수 토큰 8개(`--filter-panel-width`, `--event-bar-width`, `--day-number-size`, `--dot-size`, `--checkbox-size`, `--toolbar-button-size`, `--outline-width`, `--cal-cell-min-height`)를 6장에 추가 [가정]. ST-12의 값(필터 240px, 이벤트 바 3px, 날짜 원 20px, 점 6px, 체크박스 16px, 선택 칸 외곽 2px)을 CSS가 직접 쓰지 않고 토큰으로 읽기 위해서다. ST-09 주 행동 색은 ST-Q1이 미결인 채 `--color-primary`를 쓴다. |
| v0.7 | 2026-12-10 | Claude | FE-10·11(공유 요청·공유 관리) 구현에 필요한 공유 요청 상태 배지 6종(요청됨·승인·거절·취소·중지·구독 해지)의 색 매핑을 3.5에 추가 [가정]. 기존 `--badge-*` 토큰만 재사용하고 새 토큰은 없다. ST-16의 상태 배지 참조를 3.4·3.5로 고쳤다. |
| v0.8 | 2026-12-10 | Claude | FE-13·14(반복 일정 UI·주/일 뷰) 구현에 필요한 치수 토큰 5개(`--time-axis-width` 80px, `--time-hour-height` 40px, `--allday-row-height` 20px, `--now-arrow-size` 6px, `--cal-timegrid-height` 560px)를 6장에 추가 [가정, 마지막 값은 문서에 값이 없어 정함]. ST-10 보기 전환을 `[월][주][일]`(모바일 `[월][일]`)로 갱신하고 라벨 불일치를 ST-Q10으로 올렸다. 7장에 timegrid·`now` 함수 주입 행을 추가했다. |

> 표기: **[결정]** 기준 문서에서 확정된 내용 / **[측정]** 화면 캡처의 픽셀 값을 읽은 내용(스케일·안티앨리어싱 때문에 ±수 단위 오차, 글자 크기는 비율로 추정) / **[가정]** 캡처와 기준 문서에 없어 이 문서가 제안한 내용(확인 필요).
>
> ID: 스타일 규칙은 **ST-xx**로 쓴다. 폐기해도 재사용하지 않고 행을 남긴다. 화면 ID(SCR-xx)와 규칙 ID(BR, PQ, NFR 등)는 각 기준 문서의 것이다.
>
> 범위: 프론트엔드(`frontend/`)의 시각 규칙만 다룬다. 기능·화면 구성은 4-wireframes가 원천이고, 이 문서는 와이어프레임이 "정하지 않는다"고 한 간격·글꼴·실제 색 값을 채운다. 접근성 대응은 범위 밖이다 [결정 NFR-09].

## 1. 원칙

### ST-01 참고 화면 사용 범위

캡처는 **정보 밀도, 영역 배치, 색의 역할**을 배우는 용도다. 해당 서비스의 로고, 브랜드 색(초록), 아이콘 세트, 광고·프로모션 배너, 문구는 가져오지 않는다. 같은 모양이어도 값은 이 문서의 토큰으로 다시 정의한다(예: 완료 초록은 캡처의 브랜드 초록이 아닌 3.1의 값을 쓴다).

### ST-02 캡처에서 가져오는 것과 뺀 것

| 가져옴 | 뺌(MyCalendar 요구에 없음) |
|---|---|
| 상단 바 + 좌측 사이드바 + 본문 3영역 | 서비스 전환 아이콘 줄, 알림 벨, 프로모션 배너와 "하루 동안 보지 않음" |
| 사이드바의 주 행동 버튼, 미니 달력, 체크박스 필터 목록 | 구독 캘린더, 할 일, 기념일, 범주·삭제된 일정 메뉴 |
| 월 뷰: 요일 머리줄 + 6주 격자, 날짜 숫자 좌상단 | 음력·절기·공휴일 표기(요구 없음) |
| 주 뷰: 시간 눈금(40px/시간), 오늘 열 강조, 현재 시각 선 | 시간대 선택(KST 고정, BR-11) |
| 보기 전환 분할 버튼(일간·주간·월간·목록), 이전·다음·오늘 | 검색·상세 검색(요구 없음), 인쇄 버튼 |
| 일정 안내 말풍선(팝오버) 형태 | 월 뷰 일정 알림 아이콘(체크 배지) |

### ST-03 구현 방식 [결정 5-project-principle 6.4]

React + Vite, 스타일은 **CSS Modules + 전역 CSS 변수**(`frontend/src/styles/tokens.css`). 새 CSS 프레임워크·CSS-in-JS·아이콘 패키지를 추가하지 않는다 [가정]. 캘린더 격자는 FullCalendar를 쓰고, 색·치수는 3장 토큰으로 덮어쓴다(7장).

## 2. 레이아웃

### ST-04 앱 셸 치수 [측정]

| 영역 | 데스크톱(≥1024px) | 비고 |
|---|---|---|
| 상단 바 | 높이 53px, 흰 배경, 아래 1px `--color-border-header` | 로고(좌) · 사용자 이름과 로그아웃(우) |
| 좌측 사이드바 | 폭 220px(`--sidebar-width`), 흰 배경, 오른쪽 1px 구분선 | 참고 캡처 측정값 242px는 4-wireframes·FE-04의 220px로 통일 [결정]. 구성은 ST-05 |
| 본문 | 나머지 폭, 안쪽 여백 좌우 14px | 도구 줄 → 보기 → 푸터 |
| 도구 줄 1 | 높이 약 36px, 위쪽 여백 17px | 사이드바 접기 버튼, 화면 제목 |
| 도구 줄 2 | 높이 약 28px, 위쪽 여백 22px | 좌: 기간 제목 + 이전·다음·오늘 / 가운데: 보기 전환 분할 버튼 |
| 월 뷰 요일 머리줄 | 높이 30px, `--color-bg-subtle` | 글자 좌측 정렬(왼쪽 여백 8px) |
| 월 뷰 주(행) | 높이 약 136px, 7등분 폭(약 234px) | 날짜 칸 안쪽 여백 약 8px |
| 주 뷰 시간 눈금 | 1시간 = 40px, 왼쪽 시간 열 폭 약 80px | 종일·기념일·할 일 줄은 각 20px |

반응형 [결정 NFR-01, 4-wireframes 공통 규칙]:

| 구간 | 셸 |
|---|---|
| 모바일 < 768px | 사이드바 없음, 하단 탭 내비, 도구 줄은 한 줄로 접음. 월 뷰 날짜 칸은 점만(최대 3개, 4건 이상은 총 개수 숫자). 최소 폭 360px에서 가로 스크롤 없음 |
| 태블릿 768~1023px | 사이드 내비를 72px 아이콘 막대로 줄임 [가정 4-wireframes]. 필터 패널은 접이식 |
| 데스크톱 ≥ 1024px | 위 표 그대로 |

모바일의 하단 탭 높이는 `--bottom-tab-height`(56px), 우하단 원형 등록 버튼(FAB)은 `--fab-size`(48px)이며 헤더의 [+ 일정 등록]은 모바일에서 숨기고 FAB은 태블릿 이상에서 숨긴다 [가정]. 값과 층은 ST-18.

### ST-05 사이드바 구성 [가정]

**FE-04는 SCR-03의 내비 4항목(캘린더·일정 목록·카테고리·공유)만 구현한다. 미니 달력·필터는 FE-08·FE-09에서 다룬다 [가정].** 아래 4번 "바로가기"는 SCR-03 내비 4항목으로 대체됐다(ST-Q8). 캡처의 사이드바 구조를 MyCalendar 요구에 맞춰 다음 순서로 둔 원안은 아래와 같다.

1. **[일정 쓰기]** 주 행동 버튼(폭 전체, 높이 35px). 캡처의 두 버튼 분할은 쓰지 않는다(기념일 없음).
2. **미니 달력**: 월 제목(굵게 18px) · 이전/다음 · 요일 줄 · 6주 날짜. 오늘은 `--color-mine` 1px 외곽 상자, 다른 달 날짜는 흐리게(`--color-text-disabled`), 일요일은 `--color-sunday`.
3. **필터**(캘린더 화면 한정, BR-31·32): `소유자` 그룹(나 + 공유 소유자, 색 체크박스), `카테고리` 그룹(내 카테고리), `진행 상태` 그룹. 그룹 제목은 굵게 13px + 접기 화살표(∧).
4. **바로가기**: 일정 목록, 공유 관리, 카테고리 관리. 아이콘 16px + 라벨 12px, 항목 높이 30px.

## 3. 디자인 토큰

### ST-06 색

모든 색은 CSS 변수로만 쓴다(컴포넌트 CSS에 16진수 직접 기입 금지).

**3.1 의미 색**

| 토큰 | 값 | 용도 | 근거 |
|---|---|---|---|
| `--color-primary` | `#705AF9` | 주 행동 버튼 채움, 보기 전환 선택 상태, 링크 | [측정] 버튼·분할 버튼·링크가 같은 값 |
| `--color-primary-hover` | `#5B45E6` | 위의 호버·눌림 | [가정] |
| `--color-primary-tint` | `#EEEBFE` | 선택된 목록 행 배경, 포커스 링 바깥 | [가정] |
| `--color-mine` | `#506EE2` | **내 일정** 고정색, 오늘 외곽, 진행 중 배지 외곽 | [측정] 내 캘린더 체크박스. 파랑 계열 고정 [결정 PQ-11] |
| `--color-success` | `#1F9D55` | 완료 배지·완료 표시 | [가정] 상태 의미만 따름(ST-01) |
| `--color-danger` | `#E1523A` | 기한 초과 미완료, 삭제·중지·해지, 폼 오류 문구, 현재 시각 선 | [측정] 상단 배지·현재 시각 선(`#FD472B`)을 한 값으로 통합 |
| `--color-sunday` | `#FE0000` | 일요일 날짜·요일 글자 | [측정] 주 뷰 요일 머리글 |
| `--color-sunday-muted` | `#FF8383` | 다른 달의 일요일 날짜 | [측정] |
| `--color-saturday` | (색 없음) | 토요일은 보통 글자색 | [측정] 토요일에 별도 색이 없다 |

**3.2 중립 색**

| 토큰 | 값 | 용도 | 근거 |
|---|---|---|---|
| `--color-text` | `#222222` | 본문·날짜 숫자 | [측정] |
| `--color-text-secondary` | `#616161` | 사이드바 메뉴, 부가 라벨 | [측정] |
| `--color-text-muted` | `#959595` | 보조 설명, 비활성 날짜 | [측정] |
| `--color-text-disabled` | `#C4C4C4` | 비활성 | [가정] |
| `--color-icon` | `#707070` | 아이콘 기본 | [측정] |
| `--color-bg` | `#FFFFFF` | 기본 배경 | [측정] |
| `--color-bg-subtle` | `#F8F8F8` | 요일 머리줄, 입력 비활성 | [측정] |
| `--color-bg-today` | `#F5FBFD` | 오늘 날짜 칸·오늘 열 배경 | [측정] |
| `--color-bg-banner` | `#F3F8FB` | 안내 배너(상단 공지 줄) | [측정] |
| `--color-border` | `#E6E6E6` | 격자·카드·입력 테두리 | [측정] |
| `--color-border-subtle` | `#F1F1F1` | 주 뷰 시간 눈금선, 월 뷰 칸 사이 | [측정] |
| `--color-border-header` | `#E0E6EF` | 상단 바 아래선 | [측정] |
| `--color-border-strong` | `#BDBDBD` | 호버 시 입력·분할 버튼 테두리 | [가정] |
| `--color-bg-warning` | `#FFF8E1` | 경고 배너 배경(세션 만료 안내) | [가정] |
| `--color-border-warning` | `#F0D98A` | 경고 배너 테두리 | [가정] |

**3.3 공유 소유자 팔레트 8색** [결정 PQ-11·12, BR-19: 소유자별 자동 배정·변경 불가, 8명 초과 시 반복. 내 일정 파랑과 겹치지 않음]

| 번호 | 토큰 | 값 | 이름 |
|---|---|---|---|
| 1 | `--owner-1` | `#D9485F` | 장미 |
| 2 | `--owner-2` | `#E8803A` | 주황 |
| 3 | `--owner-3` | `#C9A227` | 황금 |
| 4 | `--owner-4` | `#3FA34D` | 초록 |
| 5 | `--owner-5` | `#1FA5A0` | 청록 |
| 6 | `--owner-6` | `#B04FC9` | 자주 |
| 7 | `--owner-7` | `#8A6D3B` | 갈색 |
| 8 | `--owner-8` | `#6B7785` | 회청 |

배정 규칙: **소유자 ID 기반**으로 `(id − 1) mod 8`번째(0 기반) 색을 쓴다. 같은 소유자는 어느 화면·어느 구독자에게도 항상 같은 색이고(PQ-12), 소유자가 8명을 넘거나 ID 간격이 8이면 같은 색이 반복될 수 있다 [가정]. 구독자 화면 순번 방식은 구독 해지·신규 승인 때 색이 바뀔 수 있어 쓰지 않는다. 내 일정은 팔레트 밖의 `--color-mine`이다. 파랑 계열과 보라(주색)는 넣지 않았다. 빨강·초록 계열이 상태 색과 가까워도, 상태는 항상 글자를 함께 쓰므로(3.4) 색만으로 구분하지 않는다.

**3.4 진행 상태 배지** [결정 4-wireframes 공통 규칙: 색 + 글자]

| 상태 | 글자 | 배지 스타일 |
|---|---|---|
| `NOT_STARTED` | 시작 전 | 글자 `--color-text-secondary`, 배경 `--color-bg-subtle`, 테두리 없음 |
| `IN_PROGRESS` | 진행 중 | 글자·1px 테두리 `--color-mine`, 배경 흰색 |
| `DONE` | 완료 | 글자 `--color-success`, 배경 `#E8F5EC` |
| `OVERDUE` | 기한 초과 | 글자 `--color-danger`, 배경 `#FCECE8` |

**3.5 공유 요청 상태 배지** [가정: 4-wireframes SCR-13·14는 상태 글자만 정하고 색은 정하지 않음]

새 토큰 없이 3.4의 `--badge-*`를 재사용한다. 높이·여백·글자는 3.4와 같고, 색만으로 구분하지 않고 글자를 함께 쓴다.

| 상태 | 글자 | 배지 스타일 |
|---|---|---|
| `REQUESTED` | 요청됨 | 3.4 `IN_PROGRESS`와 같음(파랑 글자·1px 테두리, 흰 배경). 상대의 처리를 기다리는 중 |
| `APPROVED` | 승인 | 3.4 `DONE`과 같음(초록) |
| `REJECTED` | 거절 | 3.4 `OVERDUE`와 같음(빨강) |
| `CANCELLED` | 취소 | 3.4 `NOT_STARTED`와 같음(회색) |
| `STOPPED` | 중지 | 회색(`CANCELLED`와 같음, 글자로 구분) |
| `UNSUBSCRIBED` | 구독 해지 | 회색 |

### ST-07 글자

글꼴: `-apple-system, "Segoe UI", "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`(웹폰트를 받지 않는다) [가정]. 캡처는 시스템 한글 글꼴로 보인다.

| 토큰 | 크기 / 굵기 / 줄 높이 | 용도 | 근거 |
|---|---|---|---|
| `--font-xs` | 11px / 400 / 1.4 | 칸 안 보조 라벨, 미니 달력 요일, 푸터 | [측정 추정] 음력·요일 라벨 크기 |
| `--font-sm` | 12px / 400 / 1.5 | **기본 글자**(본문, 버튼, 분할 버튼, 날짜 숫자, 시간 눈금) | [측정 추정] 대부분의 글자 |
| `--font-md` | 13px / 700 / 1.4 | 사이드바 그룹 제목, 표 머리 | [측정 추정] |
| `--font-lg` | 16px / 700 / 1.3 | 도구 줄의 기간 제목(예: 2026.12) | [측정 추정] |
| `--font-xl` | 18px / 700 / 1.3 | 미니 달력 월 제목 | [측정 추정] |
| `--font-btn-lg` | 14px / 700 / 1 | 사이드바 주 행동 버튼 | [측정 추정] |

모바일(< 768px)은 기본을 14px로 올리고 터치 대상 최소 높이를 40px로 둔다 [가정 NFR-01]. 데스크톱 12px 위계는 캡처의 높은 정보 밀도를 따른 것이다.

### ST-08 간격·모서리·테두리·그림자

| 토큰 | 값 | 비고 |
|---|---|---|
| `--space-1`~`--space-6` | 4 / 8 / 12 / 16 / 24 / 32px | 4px 단위 [가정] |
| `--radius-sm` | 2px | 체크박스, 배지 [측정 추정] |
| `--radius` | 4px | 버튼, 입력, 분할 버튼, 팝오버 [측정 추정] |
| `--radius-round` | 999px | 카테고리 아이콘(첫 글자 원형), 소유자 색 점 |
| `--border` | `1px solid var(--color-border)` | 격자·입력·카드 |
| `--shadow-popover` | `0 2px 8px rgba(0,0,0,.12)` | 팝오버·메뉴 [가정]. 캡처는 거의 평면이라 그림자를 거의 쓰지 않는다 |
| `--shadow-modal` | `0 8px 24px rgba(0,0,0,.18)` | 모달 [가정] |

## 4. 컴포넌트 규칙

### ST-09 버튼

| 종류 | 스타일 | 사용 |
|---|---|---|
| 주(primary) | 배경 `--color-primary`, 흰 글자 굵게, 높이 35px(사이드바)·폼은 `--control-height`(32px, 모바일 40px) [가정], 모서리 `--radius` | 화면마다 1개(저장, 요청 보내기, 일정 쓰기) [결정 4-wireframes] |
| 보조 | 흰 배경, `--border`, 글자 `--color-text`, 높이 28px(도구 줄)·32px(폼) | 취소, 오늘, 이전·다음 |
| 외곽 주 | 흰 배경, 1px `--color-primary`, 글자 `--color-primary` | 도구 줄의 부가 주요 행동 |
| 위험 | 흰 배경, 1px `--color-danger`, 글자 `--color-danger` | 삭제·중지·해지. **확인 다이얼로그의 실행 버튼만** `--color-danger` 채움 [결정 4-wireframes] |
| 비활성/처리 중 | 배경 `--color-bg-subtle`, 글자 `--color-text-disabled`, 스피너 | 중복 제출 방지 [결정 4-wireframes] |

호버: 주는 `--color-primary-hover`, 보조는 테두리 `--color-border-strong` [가정].

### ST-10 보기 전환 분할 버튼 · 이전/다음/오늘

캡처의 `[일간][주간][월간][목록]` 형태다. 한 줄로 붙은 버튼 그룹, 높이 25px, 글자 12px, 칸 폭은 글자 + 좌우 12px. 선택 칸은 `--color-primary` 채움 + 흰 글자, 나머지는 흰 배경 + `--border`. 이전·다음은 정사각 버튼(높이 28px, 화살표 아이콘) 두 개를 붙이고, `오늘`은 그 옆에 보조 버튼으로 둔다. 월·주·일 뷰 전환은 현재 날짜를 유지한다 [가정]. 전환 칸은 `[월][주][일]`이고 모바일은 `[월][일]`이다(라벨은 4-wireframes·8-plan 표기, ST-Q10).

### ST-11 체크박스 필터 항목

높이 28px 행. 체크박스는 16×16px, `--radius-sm`, **체크 시 항목 색으로 채우고 흰 체크 표시**, 해제 시 흰 배경 + 항목 색 1px 테두리. 항목 색은 `나` = `--color-mine`, 공유 소유자 = `--owner-n`. 라벨은 12px, 소유자 이름 뒤에 이메일 앞부분 병기 규칙은 4-wireframes를 따른다 [결정 F-12]. 그룹 제목 행은 13px 굵게 + 접기 화살표.

### ST-12 월 뷰 격자 [측정]

- 요일 머리줄: 배경 `--color-bg-subtle`, 글자 12px, 일요일 글자 `--color-sunday`.
- 날짜 칸: 흰 배경, 오른쪽·아래 1px `--color-border-subtle`. 날짜 숫자는 **좌상단** 12px, 일요일 `--color-sunday`, 다른 달 날짜 `--color-text-muted`(일요일은 `--color-sunday-muted`).
- **오늘 칸**: 배경 `--color-bg-today`, 날짜 숫자를 `--color-mine` 채움 원(지름 20px) 안에 흰 글자 [결정 4-wireframes: 파랑 외곽 + 날짜 원 강조]. 선택된 날짜 칸은 2px `--color-mine` 외곽.
- 일정 줄(데스크톱 월 뷰) [결정 4-wireframes·BR-19]:
  - 내 일정: 왼쪽 3px `--color-mine` 바 + 카테고리 첫 글자 원형 아이콘(16px) + 제목 12px.
  - 공유 일정: 왼쪽 3px `--owner-n` 바 + 소유자 이름 + 제목 12px. 읽기 전용 일정은 드래그 커서를 쓰지 않는다.
  - 시간 지정 일정은 앞에 `09:00`을 붙이고 종일 일정은 칸 폭 전체의 연한 배경 막대(색의 12% 투명도)로 그린다 [가정].
  - 한 칸에 최대 3줄, 넘치면 `+n건` 링크 [가정].
- 모바일 월 뷰: 날짜 숫자 아래에 점만(최대 3개, 점 크기 6px, 내 일정 `--color-mine`·공유 `--owner-n`), 4건 이상은 총 개수 숫자 [결정 NFR-01].

### ST-13 주/일 뷰 격자 [측정, P1]

- 시간 열 폭 80px, 라벨 12px 오른쪽 정렬, `오전/오후` 표기는 12시 경계에서만 붙인다. KST 24시간제 표기와 충돌하므로 이 앱에서는 **`09:00`처럼 24시간으로** 쓴다 [결정 BR-11].
- 시간 눈금선: 1px `--color-border-subtle`, 한 시간 40px.
- 오늘 열 배경 `--color-bg-today`. 요일 머리글은 `6 일`처럼 날짜 숫자 + 요일, 일요일 `--color-sunday`.
- **현재 시각 선**: 오늘 열에만, 1px `--color-danger`, 왼쪽 끝에 작은 삼각 표시(6px). 서버 시각이 아니라 브라우저 KST 변환값으로 1분마다 갱신 [가정].
- 상단 종일 줄(20px 높이)에 종일·기간 일정 막대를 둔다.

### ST-14 팝오버·모달·확인 다이얼로그

- 팝오버(캡처의 안내 말풍선): 흰 배경, 1px `--color-border-strong`, `--radius`, 안쪽 여백 12px, 글자 12px, 오른쪽 위 닫기(×), 기준 요소를 가리키는 화살표. `--shadow-popover`.
- 모달: 데스크톱·태블릿 가운데 최대 폭 `--modal-width`(560px), 모바일 전체 화면(위 뒤로가기) [결정 4-wireframes]. 배경 막은 `--overlay-bg`(`rgba(0,0,0,.4)`), 층 `--z-overlay`.
- 확인 다이얼로그(D-xx)는 모든 크기에서 가운데 작은 창, 폭 `min(--dialog-width(360px), 화면 − 32px)`(SCR-09의 "모바일 화면 − 32px"와 한 규칙으로 통합) [가정].

### ST-15 폼

입력 높이 `--control-height`(32px, 모바일 40px) [가정], `--border`, `--radius`, 포커스 시 테두리 `--color-primary` + 바깥 3px `--color-primary-tint`. 라벨은 위, 12px 굵게. 오류는 필드 아래 `--color-danger` 12px 문구, 서버 오류는 폼 상단 배너 [결정 4-wireframes]. 글자 수 카운터는 우측 정렬 11px `--color-text-muted`(`n/20`, 초과 시 `--color-danger`). 시간 입력 옆에 보조 문구 `KST` [결정 4-wireframes].

### ST-16 카테고리 아이콘 · 소유자 칩 · 상태 배지

- 카테고리 아이콘: 지름 16px(목록 행은 20px) 원, 배경 `--color-mine`, 이름의 첫 글자 흰색 11px 굵게. 내 일정 전용 [결정 BR-19].
- 소유자 칩: 지름 8px 색 점 + 표시 이름 12px. 공유 일정에는 카테고리 아이콘을 쓰지 않는다 [결정 BR-19·W-09].
- 상태 배지: 3.4·3.5 표. 높이 20px, 좌우 여백 8px, `--radius-sm`, 글자 11px 굵게.

### ST-17 아이콘 · 빈 상태 · 로딩 · 토스트

- 아이콘: 16px 선형(stroke 1.5px) 인라인 SVG, 색 `--color-icon`. 필요한 최소 집합만 직접 그린다: 메뉴, 이전·다음 화살표, 접기 화살표, 닫기, 체크, 반복(↻), 목록, 달력, 별(이후), 휴지통. FE-04가 쓰는 8개는 캘린더·목록·태그·공유·아래 화살표·닫기·뒤로·더하기다. FE-05가 점 세 개(`IconMore`, 카테고리 행 모바일 [...] 메뉴 트리거)를 더해 9개다 [가정]. 외부 아이콘 세트와 서비스 고유 아이콘은 쓰지 않는다(ST-01) [가정].
- 로딩: 목록·캘린더는 스켈레톤(배경 `--color-bg-subtle`), 버튼은 스피너 [결정 4-wireframes].
- 토스트: 화면 아래 중앙(모바일은 하단 탭 위), 배경 `--toast-bg`(`#222`), 흰 글자 12px, 3초, 최대 3개, 층 `--z-toast` [가정].
- 빈 상태: 중앙 정렬, `--color-text-muted` 13px 문구 + 필요 시 보조 버튼.

### ST-18 앱 셸 치수·층 [가정]

여러 CSS가 함께 쓰는 값이라 토큰으로 둔다. 폭 토큰은 `max-width: var(--modal-width)`처럼 상한으로만 쓰고 가로 고정 폭(`width: 400px`)은 쓰지 않는다.

| 토큰 | 값 | 용도 |
|---|---|---|
| `--bottom-tab-height` | 56px | 모바일 하단 탭 높이, 본문 아래 여백·FAB·토스트 위치 기준 |
| `--fab-size` | 48px | 모바일 우하단 원형 등록 버튼 |
| `--modal-width` | 560px | 모달 최대 폭(≥768px) |
| `--dialog-width` | 360px | 확인 다이얼로그 최대 폭 |
| `--z-nav` / `--z-fab` / `--z-overlay` / `--z-toast` | 10 / 20 / 100 / 200 | 헤더·내비 < FAB < 모달·확인 다이얼로그 < 토스트 |

## 5. 상태

| 상태 | 규칙 [가정] |
|---|---|
| 호버 | 클릭 가능한 행·칸 배경 `--color-bg-subtle`(체크박스 행·메뉴 행), 버튼은 ST-09 |
| 포커스 | 키보드 포커스 링 2px `--color-primary`(접근성은 범위 밖이므로 기본 브라우저 링을 가리지 않는 정도) |
| 선택 | 목록 행·날짜 칸: 배경 `--color-primary-tint` 또는 2px `--color-mine` 외곽(캘린더 칸) |
| 비활성 | 글자 `--color-text-disabled`, 커서 기본 |
| 읽기 전용(공유 일정) | 편집 버튼 없음, 상세에 소유자 색 배너와 "읽기 전용" 문구 [결정 4-wireframes] |

## 6. 토큰 파일 초안 (`frontend/src/styles/tokens.css`)

```css
:root {
  /* 의미 색 */
  --color-primary: #705af9;
  --color-primary-hover: #5b45e6;
  --color-primary-tint: #eeebfe;
  --color-mine: #506ee2;
  --color-success: #1f9d55;
  --color-danger: #e1523a;
  --color-sunday: #fe0000;
  --color-sunday-muted: #ff8383;

  /* 중립 */
  --color-text: #222;
  --color-text-secondary: #616161;
  --color-text-muted: #959595;
  --color-text-disabled: #c4c4c4;
  --color-icon: #707070;
  --color-bg: #fff;
  --color-bg-subtle: #f8f8f8;
  --color-bg-today: #f5fbfd;
  --color-bg-banner: #f3f8fb;
  --color-border: #e6e6e6;
  --color-border-subtle: #f1f1f1;
  --color-border-header: #e0e6ef;
  --color-border-strong: #bdbdbd;

  /* 경고 [가정] */
  --color-bg-warning: #fff8e1;
  --color-border-warning: #f0d98a;

  /* 공유 소유자 팔레트(8색) */
  --owner-1: #d9485f; --owner-2: #e8803a; --owner-3: #c9a227; --owner-4: #3fa34d;
  --owner-5: #1fa5a0; --owner-6: #b04fc9; --owner-7: #8a6d3b; --owner-8: #6b7785;

  /* 진행 상태 배지 */
  --badge-not-started-fg: var(--color-text-secondary);
  --badge-not-started-bg: var(--color-bg-subtle);
  --badge-in-progress-fg: var(--color-mine);
  --badge-in-progress-bg: #fff;
  --badge-done-fg: var(--color-success);
  --badge-done-bg: #e8f5ec;
  --badge-overdue-fg: var(--color-danger);
  --badge-overdue-bg: #fcece8;

  /* 오버레이·토스트 */
  --overlay-bg: rgb(0 0 0 / 40%);
  --toast-bg: #222;

  /* 글자 */
  --font-family: -apple-system, 'Segoe UI', 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
  --font-xs: 11px; --font-sm: 12px; --font-md: 13px; --font-lg: 16px; --font-xl: 18px;
  --font-btn-lg: 14px; /* 주 버튼 글자 */

  /* 간격·모양 */
  --space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 24px; --space-6: 32px;
  --control-height: 32px; /* 폼 입력·버튼 높이 [가정] */
  --radius-sm: 2px; --radius: 4px;
  --radius-round: 999px;
  --border: 1px solid var(--color-border);
  --shadow-popover: 0 2px 8px rgb(0 0 0 / 12%);
  --shadow-modal: 0 8px 24px rgb(0 0 0 / 18%);

  /* 셸 치수 */
  --header-height: 53px;
  --sidebar-width: 220px;
  --sidebar-width-tablet: 72px;
  --bottom-tab-height: 56px; /* 모바일 하단 탭 [가정] */
  --fab-size: 48px; /* 모바일 우하단 원형 등록 버튼 [가정] */
  --modal-width: 560px; /* 모달 최대 폭 [가정] */
  --dialog-width: 360px; /* 확인 다이얼로그 최대 폭 [가정] */

  /* 일정·캘린더 치수 [가정] */
  --filter-panel-width: 240px;
  --event-bar-width: 3px;
  --day-number-size: 20px;
  --dot-size: 6px;
  --checkbox-size: 16px;
  --toolbar-button-size: 28px;
  --outline-width: 2px;
  --cal-cell-min-height: 96px;
  --time-axis-width: 80px;
  --time-hour-height: 40px;
  --allday-row-height: 20px;
  --now-arrow-size: 6px;
  --cal-timegrid-height: 560px;

  /* 층(z-index) [가정] */
  --z-nav: 10;
  --z-fab: 20;
  --z-overlay: 100;
  --z-toast: 200;
}

@media (max-width: 767px) {
  :root { --font-sm: 14px; }
  :root { --control-height: 40px; }
}
```

소유자 색 순번을 CSS가 아니라 코드에서 `style={{ '--owner': 'var(--owner-3)' }}`처럼 주입한다. 브레이크포인트는 768px·1024px(NFR-01)이며 CSS 변수로 쓸 수 없어 `styles/breakpoints.ts` 상수와 미디어 쿼리에 같은 값을 둔다 [가정].

## 7. FullCalendar 매핑 [가정]

| FullCalendar 변수/요소 | 값 |
|---|---|
| `--fc-border-color` | `var(--color-border-subtle)` |
| `--fc-today-bg-color` | `var(--color-bg-today)` |
| `--fc-neutral-bg-color` (요일 머리줄) | `var(--color-bg-subtle)` |
| `--fc-page-bg-color` | `var(--color-bg)` |
| `--fc-now-indicator-color` | `var(--color-danger)` |
| `--fc-event-border-color` | 투명(왼쪽 3px 바는 이벤트 렌더러에서 그린다) |
| 요일 머리글·날짜 글자 | `--font-sm`, 일요일 `--color-sunday` |
| 이벤트 색 | 내 일정 `--color-mine`, 공유 `--owner-n`(서버가 전개한 회차를 그대로 넘긴다, 6.4) |
| 시간 눈금 한 시간 높이 | `slotDuration`은 30분, 한 시간 40px가 되게 슬롯 20px(`--time-hour-height`) |
| 주·일 뷰(timegrid) | 시간 열 폭 `--time-axis-width`, 종일 줄 `--allday-row-height`, 현재 시각선 삼각 `--now-arrow-size`, 스크롤 영역 높이 `--cal-timegrid-height`. `slotLabelContent`로 `HH:00` 24시간 라벨을 직접 만든다 |
| `now` | FullCalendar가 `timeZone: 'UTC'`이므로 KST 벽시계 값을 UTC로 가진 Date를 돌려주는 함수를 월·주·일 뷰 모두에 준다(오늘 강조·현재 시각선이 KST 기준) |

FullCalendar의 기본 툴바는 쓰지 않고 ST-10의 자체 도구 줄을 그린다(`headerToolbar: false`).

## 8. 기준 문서와의 정합·확인 필요

| ID | 내용 | 영향 |
|---|---|---|
| ST-Q1 | **주 행동 색**: 4-wireframes 공통 규칙은 "채움 버튼 = 파랑"이나, 캡처의 정체성 색은 보라(`#705AF9`)다. 이 문서는 주 행동·선택·링크를 `--color-primary`(보라)로, **내 일정·오늘·진행 중**은 `--color-mine`(파랑)으로 나눈다. 4-wireframes를 "파랑 채움 → primary 채움"으로 고칠지 정해야 한다 | 4-wireframes 공통 규칙 1행, FE 전 화면 |
| ST-Q2 | **오늘 표시**: 캡처는 오늘 칸에 연한 파랑 배경 + 어두운 1px 외곽을 쓴다. 이 문서는 4-wireframes를 따라 날짜 원 강조(파랑)로 했다 | SCR-05·06 |
| ST-Q3 | **시간 표기**: 캡처 주 뷰는 `오전/오후`를 쓰지만 BR-11은 KST 24시간제다. 24시간으로 통일했다 | SCR-06 |
| ST-Q4 | 8색 소유자 팔레트 값과 배정 규칙(소유자 ID 기반 (id−1) mod 8, v0.4에서 구독자 화면 순번에서 정정)은 이 문서의 제안이다. 확정하려면 PQ-11·12 문서에 색 값을 반영해야 한다 | FR-14, 백엔드는 색을 주지 않으므로 프론트만 |
| ST-Q5 | 글자 크기(12px 기본)는 캡처 비율로 추정했다. 실제 개발 시 시안과 겹쳐 확인한다 | 전체 |
| ST-Q6 | 캡처는 화면 2장(월 뷰·주 뷰)뿐이라 폼·모달·목록·공유 화면은 4-wireframes와 토큰으로 정했고 시안은 없다. 호버·포커스·토스트 값은 모두 [가정] | SCR-01~04, 07~15 |
| ST-Q7 | **사이드바 폭**: 캡처 측정값 242px와 4-wireframes SCR-03·8-plan FE-04의 220px가 달랐다. 220px로 통일했다(v0.4 해소) | ST-04, `--sidebar-width` |
| ST-Q8 | **사이드바 구성**: ST-05(주 행동 버튼·미니 달력·필터·바로가기)와 SCR-03(헤더 [+ 일정 등록], 내비 4항목)이 다르다. SCR-03을 따라 FE-04는 내비 4항목만 만들고 미니 달력·필터는 FE-08·09에서 정한다 | ST-05, FE-08·09 |
| ST-Q10 | **보기 전환 라벨**: ST-10 캡처 표기는 `일간·주간·월간`이나 4-wireframes·8-plan(FE-14)은 `월/주/일`이다. 문서 우선으로 `월·주·일`을 쓴다(v0.8) | ST-10, SCR-05·06 |
| ST-Q9 | **6장 토큰 초안**이 tokens.css에서 뒤처져 `--font-btn-lg`, `--radius-round`, `--badge-*`, `--overlay-bg`, `--toast-bg`가 빠져 있었다. v0.4에서 동기화했다. 이후 tokens.css를 고치면 6장도 함께 고친다 | 6장 |

## 9. 캡처에서 읽은 값 (참고, 측정 방법)

화면 캡처의 픽셀을 직접 읽었다(Pillow로 지정 영역의 최빈색 추출). 글꼴 렌더링 때문에 가는 글자(날짜 숫자·일정 글자)는 실제 색보다 연하게 읽히므로, 그런 값은 칸·테두리·채움 영역에서 읽은 값을 우선했다.

| 대상 | 읽은 값 |
|---|---|
| 주 행동 버튼·선택된 보기 칸·링크 | `#6D5BF0`, `#705AF9`, `#705AF9` |
| 내 캘린더 체크박스 | `#506EE2` |
| 상단 알림 배지 | `#E1523A` |
| 오늘 칸·오늘 열 배경 | `#F5FBFD` |
| 요일 머리줄 배경 | `#F8F8F8` |
| 상단 안내 줄 배경 | `#F3F8FB` |
| 상단 바 아래선 | `#E0E6EF` |
| 칸 구분선 / 시간 눈금선 | `#E6E6E6`~`#F4F4F4` / `#F1F1F1` |
| 일요일 요일 글자(주 뷰) | `#FE0000` |
| 현재 시각 선 | `#FD472B` |
| 음력 보조 글자 | `#959595` |
| 사이드바 메뉴 글자·아이콘 | `#616161`, `#707070` |
