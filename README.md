# dW_Bluetalk 중계 서버 (dw-bluetalk-relay)

안드로이드 채팅 앱 **`dW_Bluetalk`**(`com.dw.bluetalk`)만을 위한 무료 중계 서버입니다.
제작자 **도희아빠**

- **방 = 방 아이디 + 비밀번호** — 방마다 대화·사람·파일이 완전히 분리됩니다.
  방은 처음 들어온 사람의 비밀번호로 만들어지고, 그 뒤에는 같은 비밀번호만 들어갈 수 있습니다.
- **실시간 글 중계** (WebSocket) · **모두에게 삭제** 전파 · 최근 대화 이력(300개)
- **사진·모든 파일** 스트리밍 업로드/다운로드 (HTTP, 24시간 보관, 한 파일 **500MB**까지)
- **프로필** — 색(c0~c7)은 이름만, 사진은 `POST /a` 로 올려 짧은 이름(`a…`)으로 글과 함께 전달 (v1.0.3)
- 의존성 `ws` 하나 · Render 무료 플랜(512MB RAM)에서 돌도록 상한을 둠

---

## 1. 배포 (Render · 카드 불필요)

1. https://dashboard.render.com → **New → Web Service**
2. 이 저장소(`dk2d83-afk/dw-bluetalk-relay`)를 고르고
   - Name `dw-bluetalk-relay` · Region **Singapore** · Branch `main`
   - Runtime **Node** · Build `npm install --omit=dev` · Start `npm start`
   - Instance Type **Free** · Health Check Path `/health`
3. 나온 주소 `https://____.onrender.com` 를 앱의 **[서버 주소]** 칸에 넣습니다.

> Render 무료는 15분 동안 아무도 안 쓰면 잠들어, 다음 첫 연결만 20~30초 걸립니다.
> 그 뒤로는 정상 속도입니다. (앱이 첫 연결에서 기다렸다가 다시 붙습니다.)

## 2. 상태 확인

| 경로 | 내용 |
|---|---|
| `GET /health` | `{"ok":true,"rooms":1,"clients":2,"files":3,...}` |
| `GET /` | 사람이 보는 상태 페이지 |
| `GET /version.json` | `{"app":"dW_Bluetalk","relay":"dw-bluetalk-relay","version":"1.0.3","features":["profile","avatar"]}` |
| `WS /ws` | 대화 연결 |
| `POST /f` · `GET /f/<id>` | 파일 올리기 · 내려받기 |
| `POST /a` · `GET /a/<id>` | 프로필 사진 올리기 · 내려받기 (방 입장 토큰 필요, 256KB까지) |
| `WS /ws?room=&pass=&nick=&av=` | 대화 연결 (av = c0~c7 또는 a…, 없으면 예전 앱) |

```bash
curl https://<배포 주소>/health
```

## 3. 로컬 실행 · 테스트

Node.js 18 이상.

```bash
npm install
npm start          # http://localhost:8080
npm test           # 통합 테스트 13개
```

테스트가 확인하는 것: 방 격리 · 비밀번호 검증 · 모두에게 삭제 전파 · 대화 이력 ·
파일 업로드/다운로드(8MB 스트리밍, SHA-256) · 다른 방 파일 접근 차단 · 도배 제한 · TTL 정리.

## 4. 환경 변수 (모두 선택)

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `8080` | Render 가 자동으로 넣습니다 |
| `DATA_DIR` | `./data` | 방 비밀번호 기록(rooms.json)을 두는 폴더 |
| `FILE_DIR` | `<DATA_DIR>/files` | 올라온 파일을 두는 폴더 |
| `MAX_FILE_MB` | `200` | 한 파일 최대 크기 |
| `FILE_TTL_HOURS` | `24` | 파일 보관 시간 |

> Render 무료 플랜은 디스크가 임시라 재배포·재시작 때 방 비밀번호 기록과 파일이 사라집니다.
> 그때는 그 방에 처음 들어오는 사람의 비밀번호로 방이 다시 만들어집니다(앱에서 새 비밀번호를 정하면 됩니다).

## 5. 규약

[RELAY_PROTOCOL.md](RELAY_PROTOCOL.md) 참고.
