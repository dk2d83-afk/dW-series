# dW_Calendar 웹 (v1.0.0)

제작자 **도희아빠**

브라우저 주소만 열면 바로 쓰는 `dW_Calendar` 웹버전입니다. 안드로이드 앱(dW_Calendar / dW_Calendar+)과 같은 구글 계정의 캘린더·할 일을 그대로 읽고 씁니다.

> 🧪 **웹 버전은 현재 임시 테스트 중입니다.** 완성 전이라 일부 기능이 정상 동작하지 않거나 화면이 바뀔 수 있습니다.

- 앱: <https://dk2d83-afk.github.io/dW-series/dw-calendar/>
- 앱 소개: <https://dk2d83-afk.github.io/dW-series/dw-calendar/about.html>
- 개인정보처리방침: <https://dk2d83-afk.github.io/dW-series/dw-calendar/privacy.html>
- 설치 없음 · 서버 없음 · 정적 파일만 (GitHub Pages)

## 기능

| 구역 | 내용 |
|---|---|
| 캘린더 | 월간(일~토) · 주 구분선 · 여러 날 일정 막대 · 완료 일정 회색 취소선 |
| 날짜 상세 | 음력 · 공휴일 · 날씨 + 일정 추가/수정/삭제/완료 토글 |
| 메모 · 할 일 | Google Tasks 2-way · 2열 카드 · 끌어서 순서(이 기기에 저장) |
| 테마 | 라이트/다크/리얼블랙 + 봄·여름·가을·겨울·크리스마스·할로윈·오로라·은하수 (Canvas 배경) |
| 글씨체 | 주아 · 도현 · 개구 · 나눔손글씨 펜 · 오비트 · 고운돋움 |
| 달력 부가 | 음력(KASI 표 1900~2050) · 한국/일본 공휴일 · Open-Meteo 날씨(지역 선택) |
| 캘린더 목록 | 보이기/숨기기 · 별칭 · 기본색 (이 브라우저에 저장) |

## 파일

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 뼈대 |
| `about.html` / `privacy.html` | 앱 소개 · 개인정보처리방침 |
| `app.css` | 테마·레이아웃 (모바일/태블릿/PC 반응형) |
| `app.js` | 설정 · 상태 · 구글 로그인 · API |
| `views.js` | 월간 달력 · 날짜 상세 · 일정 편집 |
| `memos.js` | 메모 · 할 일 |
| `ui.js` | 설정 창 · 서랍 · 버튼 |
| `lunar.js` | 음력 ↔ 양력 (안드로이드 앱 표 그대로) |
| `holidays.js` / `holidays.data.js` | 공휴일 |
| `weather.js` | Open-Meteo 날씨 · 지역 좌표 88곳 |
| `themes.js` | Canvas 배경 테마 |

## 구글 연동

- 로그인: Google Identity Services (브라우저 토큰 방식). 클라이언트 ID는 `dW_Calendar Web` (웹 애플리케이션).
- 권한: `calendar`(일정 읽기·쓰기), `tasks`(할 일), `userinfo.email`(계정 표시).
- 승인된 JavaScript 원본: `https://dk2d83-afk.github.io`, `http://localhost:8000`
- 토큰은 브라우저 탭을 닫으면 사라집니다(세션 저장). 만료되면 다시 로그인 안내가 뜹니다.

## 참고

- 완료 표시는 구글 캘린더의 **색상 8(그래파이트)** 로 저장합니다. 안드로이드 앱과 같은 규칙이라 서로 그대로 보입니다.
- 반복 일정은 `RRULE`로 읽고, 새 일정에 매일/매주/매월/매년 반복을 걸 수 있습니다.
- OAuth 동의 화면이 아직 **테스트** 게시 상태이면 Google Cloud Console에 등록한 테스트 사용자만 로그인됩니다. 앱을 게시(검증)하면 구글 계정이 있는 누구나 로그인할 수 있습니다.
- 문의: <dk2d83@gmail.com>
