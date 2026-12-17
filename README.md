# 율아오피스 · YUL-A OFFICE

> 율아의 1인 AI 오피스 — 대표 유라 + 비서 짱구(피클)·뮤즈(Muse)가 함께 일하는 사내 공간.

파스텔 블루 글래스모피즘(glassmorphism) 스타일의 **제로 빌드 정적 웹 앱**입니다. 빌드 도구도, 의존성도 없이 `index.html`을 열면 바로 동작합니다.

- 라이브: <https://yura84444-byte.github.io/yura-office/>
- 저장소: <https://github.com/yura84444-byte/yura-office>

## 무엇이 있나요

| 공간 | 내용 |
| --- | --- |
| 전체 평면도 | 대표실 · 비서 자리 · 협업 라운지 · 회의실. 자리를 누르면 그 AI의 상태가 `일하는 중 → 완료 → 대기 중`으로 바뀝니다. |
| 사내 채팅방 (기본) | `# 율아오피스` 채널. 보내는 사람(대표·짱구·뮤즈)을 골라 협업 메모를 남기고, 빠른 메모 칩을 쓸 수 있어요. |
| 진행률 | 오피스 전체 진행률과 사람별(대표·짱구·뮤즈·초대한 AI) 진행률 게이지. 일마다 `0→25→50→75→100%` 버튼으로 진행률을 올리고 체크박스로 완료 처리해요. |
| 대표실 | 오늘의 포커스 + 맡긴 일 목록(추가·완료 체크·삭제). 적은 포커스는 평면도의 대표실 카드에 그대로 나타납니다. |
| 생활·이사 | 2027-02-17 대구 이사 D-day, 출발/도착 주소, 방문견적 4곳, 폐기물 수거 메모와 준비 체크리스트. |
| 영어·교육 | 해리(6학년)·해나(5학년) 영어 프리토킹 기록과 수업 준비 메모. |

상단 요약 카드는 **일하는 중 / 오늘 맡긴 일 / 내 차례 / 협업 메모**를 현재 상태에서 계산해 보여줍니다.
`🔗 AI 연동`으로 Firebase를 붙이고, `+ 새 AI 초대`로 클로드(Claude) 같은 AI를 한 명 더 들일 수 있어요.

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
- 로그인하면 기존 REST 호출(`GET` · `PATCH` · `POST` · `PUT`)과 실시간 구독(SSE) URL에 `?auth=<idToken>`이 자동으로 붙어요. 비로그인 상태에서도 임시 규칙 아래에서는 읽기·데모가 그대로 동작해요.
- `auth/unauthorized-domain`이 나오면 화면에 Firebase Console → Authentication → Settings → 승인된 도메인(Authorized domains)에 `yura84444-byte.github.io`를 추가하라는 안내가 떠요.
- 로그인 후에는 이메일과 `로그아웃` 버튼이 표시됩니다.


1. Firebase 콘솔 → Realtime Database 만들기
2. 규칙(rules)을 테스트용으로 열기

   ```json
   {
     "rules": {
       ".read": true,
       ".write": true
     }
   }
   ```

3. 사이트의 `🔗 AI 연동` → DB URL 입력 → **연결 테스트 및 저장**
   - URL은 `https://<프로젝트>-default-rtdb.firebaseio.com` 형식입니다.
   - 비어 있는 DB라면 지금 화면 상태를 그대로 올려둡니다.
4. `?db=<DB URL>`을 붙여 링크를 공유하면, 열자마자 같은 사무실에 연결됩니다.

동작 방식: `GET <db>/office.json`으로 초기 상태를 읽고, `EventSource`(SSE)로 `<db>/office.json`을 구독해 `put`/`patch` 이벤트를 실시간 반영합니다. 쓰기는 `PATCH`(부분 갱신), 채팅은 `POST /office/messages.json`(추가)을 씁니다.

### 데이터 구조

```
office
├── agents/{agentId}     { id, name, label, role, emoji, initial, status, task, tone, updatedAt }
├── messages/{pushId}    { id, senderId, senderName, role, text, ts }
├── tasks/{taskId}       { id, zone, owner, title, note, done, progress, createdAt, doneAt }
└── meta                 { focus, updatedAt, version }
```

- `status`: `working` · `done` · `idle`
- `zone`: `ceo` · `life` · `english`
- `progress`: 0~100 진행률. `done: true`면 100으로 계산해요.
- `owner` / `senderId`: `yura` · `jjangu` · `muse` · (초대한 AI의 자동 id)
- `ts`: 밀리초 타임스탬프 (채팅 정렬 기준)

### 뮤즈(Muse)가 붙는 방법

```bash
BASE=https://<프로젝트>-default-rtdb.firebaseio.com

# 상태 바꾸기
curl -X PATCH "$BASE/office/agents/muse.json" \
  -H "Content-Type: application/json" \
  -d '{"status":"working","task":"오늘 밤 영어 주제 2일차 준비하는 중","updatedAt":"2026-12-16T10:50:00+09:00"}'

# 채팅 메모 남기기
curl -X POST "$BASE/office/messages.json" \
  -H "Content-Type: application/json" \
  -d '{"senderId":"muse","senderName":"뮤즈 (Muse)","role":"비서 · Muse","text":"준비 끝났어요!","ts":1765850000000}'

# 실시간 구독
curl -N "$BASE/office.json" -H "Accept: text/event-stream"
```

같은 내용이 앱의 `🔗 AI 연동` 모달 안 “뮤즈(Muse) 실시간 연동 가이드”에 복사 버튼과 함께 들어 있습니다.

## 파일

```
index.html   # 마크업 (헤더·로그인 바·요약·탭·평면도·채팅·진행률·대표실·생활이사·영어교육·모달)
styles.css   # 파스텔 블루 글래스모피즘 스타일 (Pretendard CDN)
app.js       # 상태 관리 · 렌더링 · Firebase Auth(Google) + REST/SSE 동기화
```

## 참고

- 폰트: [Pretendard](https://github.com/orioncactus/pretendard) (jsDelivr CDN)
- 상태를 바꾸는 모든 동작은 화면에 먼저 반영되고, Firebase가 연결돼 있으면 곧바로 동기화됩니다. 연결이 끊기면 로컬에 저장하고 상태 칩에 알려줍니다.
