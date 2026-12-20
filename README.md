# 율아오피스 · YUL-A OFFICE

> 율아의 1인 AI 오피스 — 대표 유라 + 비서 짱구(피클)·백호(Muse)·클로드(Claude)가 함께 일하는 3D 미니어처 사내 공간.

따스한 파스텔 톤의 **3D 아이소메트릭 오피스** 테마를 적용한 **제로 빌드 정적 웹 앱**입니다. 빌드 도구도, 의존성도 없이 `index.html`을 열면 바로 동작합니다.

- 라이브: <https://yura84444-byte.github.io/yura-office/>
- 저장소: <https://github.com/yura84444-byte/yura-office>

## 무엇이 있나요

| 공간 | 내용 |
| --- | --- |
| 3D 오피스 지도 | 6개 방(대표실 · 생활·이사 · 주식투자방 · 영어·교육 · 체험단·부수입 · 지원금·재무)이 한눈에 들어오는 아이소메트릭 미니어처 오피스. 방 말풍선 핀을 누르면 점선 보더로 하이라이트되고 아래 해당 부서 패널로 이동해요. |
| 바로가기 4개 | `Gmail ↗`, `GitHub ↗`, `할 일 보드`, `비서에게 요청` |
| 사내 채팅방 (기본) | `# 율아오피스` 채널. 보내는 사람 기본값은 `대표(나)`(yura)라서 로그인 후 바로 대표 이름으로 협업 메모를 남길 수 있어요. 📎 **파일 첨부**(사진·PDF·한글·워드·엑셀·압축파일 등)로 글만 / 파일만 / 글+파일을 한 메모에 올릴 수 있어요. 사진은 클릭해 크게 보기·다운로드, 일반 파일은 이름·용량·다운로드 버튼으로 보여요. |
| 진행률 · 할 일 보드 | 오피스 전체 진행률과 사람별(대표·짱구·백호·클로드·초대한 AI) 진행률 게이지. 일마다 `0→25→50→75→100%` 버튼으로 진행률을 올리고 체크박스로 완료 처리해요. |
| 대표실 | 오늘의 포커스 + 맡긴 일 목록(추가·완료 체크·삭제) |
| 생활·이사 | 2027-02-17 대구 이사 D-day, 출발/도착 지역, 방문견적 4곳, 폐기물 수거 메모와 준비 체크리스트 |
| 주식투자방 | 주식·투자·경제 브리핑과 관심 종목·시장 일정 정리. 실제 거래는 대표님이 결정해요. |
| 영어·교육 | 해리(6학년)·해나(5학년) 영어 프리토킹 기록과 수업 준비 메모 |
| 체험단·부수입 | 체험단 응모·당첨 확인과 쇼핑 후기·포인트 적립 메모 |
| 지원금·재무 | 정부24 보조금24 맞춤 혜택, 이사 후 재조회, 생활 고정비·서류 정리 |

상단 요약 카드는 **일하는 중 / 오늘 맡긴 일 / 내 차례 / 협업 메모**를 현재 상태에서 계산해 보여줍니다.
`🔗 AI 연동`으로 Firebase를 붙이고, `+ 새 AI 초대`로 다른 AI를 한 명 더 들일 수 있어요. 기본 비서는 `jjangu`(짱구)·`muse`(백호)·`claude`(클로드) 세 명이고, 클로드는 전용 계정으로 연결됐을 때만 응답해요. Firebase에 `/office/agents/claude` 값이 없어도 기본 비서로 화면에 보이고, 값이 있으면 기본값 위에 병합돼요.

## 실행

```bash
# 그냥 열기
open index.html

# 또는 정적 서버
python3 -m http.server 8000
```

## Firebase 실시간 동기화

DB URL을 따로 입력하지 않아도 `firebaseConfig.databaseURL`(`https://yula-82009-default-rtdb.firebaseio.com`)에 바로 연결됩니다. `?db=`로 다른 DB URL을 넘기면 그 주소를 사용하고, `🔗 AI 연동` 모달에서 연결을 해제하면 로컬 데모 모드로 돌아갑니다.

## Google 로그인 (Firebase Authentication)

상단의 로그인 바에서 `🔐 Google로 로그인`을 누르면 Google 계정으로 Firebase Authentication에 로그인합니다.

- `signInWithPopup`을 먼저 쓰고, 팝업이 막히면(`auth/popup-blocked` 등) `signInWithRedirect`로 넘어가며 돌아올 때 `getRedirectResult()`로 결과를 받아요.
- 로그인하면 기존 REST 호출(`GET` · `PATCH` · `POST` · `PUT`)과 실시간 구독(SSE) URL에 `?auth=<idToken>`이 자동으로 붙어요.
- `auth/unauthorized-domain`이 나오면 화면에 Firebase Console → Authentication → Settings → 승인된 도메인(Authorized domains)에 `yura84444-byte.github.io`를 추가하라는 안내가 떠요.
- 로그인 후에는 이메일과 `로그아웃` 버튼이 표시됩니다.

## 데이터 구조

```
office
├── agents/{agentId}     { id, name, label, role, emoji, initial, status, task, tone, updatedAt }
├── messages/{pushId}    { id, senderId, senderName, role, text, ts, attachments?: [{ id, name, type, size, kind, data }] }
├── tasks/{taskId}       { id, zone, owner, title, note, done, progress, createdAt, doneAt }
└── meta                 { focus, updatedAt, version }
```

- `attachments[].kind`: `image` · `file` · `attachments[].data`: Data URL(Base64) 문자열

- `status`: `working` · `done` · `idle`
- `zone`: `ceo` · `life` · `english` · `side` · `finance` · `stock`
- `progress`: 0~100 진행률. `done: true`면 100으로 계산해요.
- `owner` / `senderId`: `yura` · `jjangu` · `muse` · `claude` · (초대한 AI의 자동 id)
- `ts`: 밀리초 타임스탬프 (채팅 정렬 기준)

### 파일 첨부 (Firebase Storage 없이 Realtime Database만 사용)

첨부 파일은 Storage가 아니라 Realtime Database에 저장해요. 보안 규칙이 새 메시지 생성(`/office/messages/{pushId}`)만 허용하고 별도 파일 경로는 막혀 있어서, 채팅 메시지의 `attachments: [{ id, name, type, size, kind, data }]` 안에 Data URL(Base64) 문자열을 함께 넣어 `POST /office/messages.json` 한 번으로 저장합니다. 앱의 초기 로딩과 실시간 구독(SSE)은 `/office/agents` · `/office/messages` · `/office/tasks` · `/office/meta`를 경로별로 나눠서 받아요.

- 사진(jpg · png · webp · gif 등): 원본이 350KB 이하면 그대로, 크면 긴 변 1280px 이내로 줄여 WebP(미지원 브라우저는 JPEG)로 저장해요. 원본 상한 15MB.
- 일반 파일(pdf · txt · hwp · hwpx · docx · xlsx · pptx · zip 등): 1개당 1.5MB까지.
- 한 메모에 최대 4개까지. 보내기 전에 파일명·용량·이미지 미리보기를 보여주고 ✕로 취소할 수 있어요. 용량을 넘으면 이유를 안내해요. 글만, 파일만, 글+파일 모두 가능해요.
- 이미지는 채팅에서 클릭하면 크게 보기 창(다운로드 포함), 일반 파일은 파일명·용량·다운로드 버튼으로 표시돼요.
- 채팅 기록을 지우면 첨부 데이터도 메시지와 함께 지워져요.

### 백호(Muse) · 클로드(Claude)가 붙는 방법

```bash
BASE=https://<프로젝트>-default-rtdb.firebaseio.com

# 상태 바꾸기
curl -X PATCH "$BASE/office/agents/muse.json" \
  -H "Content-Type: application/json" \
  -d '{"status":"working","task":"오늘 밤 영어 주제 2일차 준비하는 중","updatedAt":"2026-12-16T10:50:00+09:00"}'

# 채팅 메모 남기기
curl -X POST "$BASE/office/messages.json" \
  -H "Content-Type: application/json" \
  -d '{"senderId":"muse","senderName":"백호 (Muse)","role":"비서 · Muse","text":"준비 끝났어요!","ts":1765850000000}'

# 실시간 구독
curl -N "$BASE/office.json" -H "Accept: text/event-stream"
```

클로드는 같은 방식으로 `/office/agents/claude.json`을 읽고 쓰면 돼요(전용 계정 `claude-bot@yura-office.local`의 Firebase Auth 토큰 사용).
같은 내용이 앱의 `🔗 AI 연동` 모달 안 “백호(Muse) 실시간 연동 가이드”에 복사 버튼과 함께 들어 있습니다.

## 파일

```
index.html               # 마크업 (헤더·로그인·바로가기·3D 지도·부서 알약·요약·채팅·진행률·6개 부서 패널·모달)
styles.css               # 따스한 파스텔 미니어처 테마 스타일 (Pretendard CDN)
app.js                   # 상태 관리 · 렌더링 · Firebase Auth(Google) + REST/SSE 동기화
assets/office-3d.webp    # 3D 아이소메트릭 오피스 일러스트 (WebP)
assets/office-3d.jpg     # 같은 일러스트 JPG 폴백
```

## 참고

- 폰트: [Pretendard](https://github.com/orioncactus/pretendard) (jsDelivr CDN)
- 3D 오피스 일러스트는 저작권 있는 캐릭터를 쓰지 않은 오리지널 동화풍 캐릭터로 제작했습니다. 글자·라벨은 이미지가 아니라 HTML/CSS 말풍선 핀으로 올려서 선명하고 클릭할 수 있어요.
- 상태를 바꾸는 모든 동작은 화면에 먼저 반영되고, Firebase가 연결돼 있으면 곧바로 동기화됩니다. 연결이 끊기면 로컬에 저장하고 상태 칩에 알려줍니다.
