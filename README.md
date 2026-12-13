# 남전도회 5그룹 — PWA 웹앱

연세중앙교회 남전도회 5그룹(387명 · 14개 기관)을 위한 **완전 무료 모바일 웹앱**입니다.
서버비 0원 — 기존에 배포한 **Google Sheets + Apps Script(v2.3.0)** 백엔드를 그대로 씁니다.
빌드 도구 없이 정적 파일만으로 동작하고, GitHub Pages에 올려 홈 화면에 추가하면 네이티브 앱처럼 열립니다.

- **배포 주소**: <https://yhkim8862-create.github.io/5group-app/>
- **백엔드**: `https://script.google.com/macros/s/AKfycbwcy63TfpcEVlK-KbQySCiaLjPrIEJEmw5ua4N7iTi6jqsTcLjuvLs2XCLWDupSpb7V/exec`
- **시트**: Google Sheets 1개(명단 387명 · 기관 코드 14개 · 그룹장 코드 1개) — 시트 ID·코드는 저장소에 두지 않습니다
- 앱 버전 `1.0.0` / 서버 `2.3.0`

---

## 1. 화면

| 탭 | 일반 회원 | 기관장 코드 | 5그룹장 코드 |
| --- | :---: | :---: | :---: |
| 📢 공지 — 전체 / 5그룹 / 내 기관 필터, 필독 배지, 참석·불참 회신 + 메모 | ✅ | ✅ | ✅ |
| 📅 일정 — 다가오는 일정·지난 일정, D-day | ✅ | ✅ | ✅ |
| 📖 성경읽기 — 52남 성경앱 인앱 iframe(+ 새 창) | ✅ | ✅ | ✅ |
| 👥 회원관리 — 검색·기관 필터·이름/직분/기관 수정 | — | 본인 기관 | 14개 기관 전체 |
| ✍️ 공지·기록관리 — 발송 대상 선택·회신 통계·명단 | — | 본인 기관 | 5그룹 전체·기관장·직분·특정 기관 |

- **첫 진입**: 기관(14) → 이름 선택. `localStorage`에 저장되고, 오른쪽 위 이름 배지로 언제든 변경.
- **권한**: 공지 화면 배지 → `관리자 코드 입력` 에서 코드를 넣으면 회원·관리 탭이 열립니다. 일반 회원에게는 탭 자체가 보이지 않습니다.
- **설치 안내**: 아이폰 Safari(공유 → 홈 화면에 추가) / 안드로이드 Chrome(앱 설치) 배너가 자동으로 뜹니다.
- **오프라인**: 앱 셸은 서비스 워커가 캐시하고, 공지·일정은 마지막 성공 응답을 `localStorage`에 저장해 두었다가 연결이 끊기면 보여 줍니다.

## 2. 파일

```
index.html      화면 골격(헤더·탭·시트·첫 진입 게이트)
styles.css      딥 네이비 #12233E + 골드 #C89D4C, 모바일 앱 스타일
app.js          앱 전체 로직(라우팅·API·권한·회신·관리)
manifest.json   PWA 매니페스트(standalone·테마색·아이콘·바로가기)
sw.js           서비스 워커 — 오프라인 셸 + push / notificationclick 핸들러
icons/          아이콘(192·512·maskable·apple-touch·favicon·알림)
robots.txt      검색엔진 수집 차단(공개 페이지에 명단이 노출되지 않도록)
```

## 3. 백엔드 연결 방식

`app.js` 상단 `CONFIG` 두 값만 실제 배포 정보입니다.

```js
const CONFIG = {
  API: 'https://script.google.com/macros/s/…/exec',
  KEY: 'g5-2027-yunine',        // 서버 스크립트 속성 API_KEY
  BIBLE: 'https://yhkim8862-create.github.io/52men-bible/',
};
```

| 동작 | 요청 |
| --- | --- |
| 명단 | `GET ?action=roster` |
| 공지·일정 | `GET ?action=list&department=&role=&memberId=` / 관리자는 `POST {action:'list', adminCode}` |
| 관리자 인증 | `POST {action:'adminLogin', adminCode}` → `{session{name,role,permission,department}}` |
| 참석 회신 | `POST {action:'submitRsvp', noticeId, memberId, status, memo}` |
| 회신 현황 | `GET ?action=getRsvpSummary&noticeId=&memberId=` |
| 공지 발송 | `POST {action:'createNotice', adminCode, title, body, category, pinned, targetDept, targetRoles, rsvpEnabled}` |
| 필독/삭제 | `POST {action:'setPinned'\|'deleteNotice', adminCode, id}` |
| 기록관리 | `POST {action:'rsvpStats', adminCode}` |
| 회원 수정 | `POST {action:'updateMember', adminCode, memberId, name, role, department}` |

- Apps Script는 CORS 프리플라이트를 처리하지 않으므로 **POST는 `Content-Type: text/plain;charset=utf-8`** 로 보내고 본문에 JSON을 담습니다(단순 요청 → 리다이렉트 응답을 그대로 읽음).
- **보안 원칙**: 공개 JS에는 `APP_KEY`(클라이언트 키)만 있습니다. 기관별 코드와 5그룹장 코드는 **저장소·앱 코드에 넣지 않고**, 사용자가 입력한 값을 서버 `adminLogin` 으로만 검증합니다. 화면에도 코드 힌트를 노출하지 않습니다.

## 4. 배포

```bash
git clone https://github.com/yhkim8862-create/5group-app.git
# index.html·styles.css·app.js·manifest.json·sw.js·icons/·robots.txt 를 루트에 둔다
git add -A && git commit -m "5그룹 PWA v1.0.0" && git push
```

GitHub → **Settings → Pages** → Source `Deploy from a branch` → `main` / `/ (root)` → 저장.
1~2분 뒤 <https://yhkim8862-create.github.io/5group-app/> 가 열립니다.

> 파일을 고칠 때는 `sw.js` 의 `VERSION` 을 올려 주세요. 그래야 기기에 남은 옛 캐시가 교체됩니다.

## 5. 웹푸시(무료 Firebase FCM) 연결 — 남은 1가지

지금은 **앱 안 공지·회신은 모두 동작하고, 잠금화면 알림만 아직 나가지 않습니다.**
`sw.js` 에는 `push` / `notificationclick` 핸들러가 이미 들어 있어, 아래 값만 채우면 알림까지 이어집니다.

1. <https://console.firebase.google.com> → 프로젝트 만들기(무료 Spark 요금제) → **웹 앱 추가**.
2. 프로젝트 설정 → **클라우드 메시징** → **웹 푸시 인증서(VAPID 키)** 발급.
3. `sw.js` 의 `PUSH_CONFIG` 에 `firebaseConfig`(apiKey·projectId·messagingSenderId·appId)와 `VAPID_KEY` 입력,
   주석 처리된 FCM `importScripts` 블록을 켭니다.
4. 백엔드(`Code.gs`)에 **웹푸시 토큰 저장·FCM 발송**을 추가해야 합니다.
   현재 `registerToken` 은 Expo 토큰(`ExponentPushToken[...]`)만 받고 `sendExpoPush_` 가 Expo API로 보냅니다.
   → `webPushTokens` 시트/엔드포인트와 `https://fcm.googleapis.com/v1/projects/{id}/messages:send` 호출(서비스 계정 키)이 필요합니다.
5. 기기에서 알림 권한을 허용하면 잠금화면에 `[52남27] 제목` 형태로 표시됩니다.

> 푸시를 쓰지 않아도 앱은 그대로 동작합니다. 공지 발송 시 `sendPush:false` 로 보내 서버가 Expo API를 호출하지 않게 했습니다.

## 6. 보안·개인정보

- 앱은 GitHub Pages **공개** 사이트입니다. `robots.txt` 와 `noindex` 로 검색 수집은 막았지만, **주소를 아는 사람은 앱을 열 수 있습니다.**
- `APP_KEY` 는 정적 JS에 포함되어 누구나 볼 수 있습니다. 즉 **키를 아는 사람은 `action=roster` 로 명단(이름·교적ID)을 읽을 수 있습니다** (기존 앱 README의 “URL+키를 아는 사람” 조건과 같습니다).
- 코드·명단은 저장소에 넣지 않았습니다(명단은 실행 시 서버에서 받아 기기에만 저장).
- 더 좁히려면: ① `API_KEY` 를 새 값으로 바꾸고 ② 명단 조회를 기관 단위로 제한하거나 ③ 공개용 읽기 전용 키와 관리 키를 분리하는 백엔드 변경이 필요합니다.

## 7. 검증 기록 (2026-12-13)

- 백엔드 `ping` → `ok:true, version 2.3.0, members 387`
- `roster` → 387명 · 기관 15개(5그룹 + 14개 기관)
- 실제 Chrome에서 앱 폭 460px로 확인:
  - 첫 진입 기관(52남27) → 이름(김영헌) 선택 → 공지·일정 화면
  - 기관장 코드 인증 → `👥 회원`(본인 기관 25명) · `✍️ 관리` 탭 노출, 발송 대상 `52남27 전체` = 25명
  - 5그룹장 코드 인증 → 회원관리 `14개 기관 전체` 387명, 발송 대상 `5그룹 전체` 387명 / `기관장만` 14명
  - 회원 수정 시트·기록관리(rsvpStats)·성경읽기 iframe(52men-bible) 정상, 콘솔 오류 0
- 스크린샷: `01-main.png`(공지 화면), `02-admin.png`(관리자 화면)

> 빌드 시점에 시트의 `공지사항`·`일정`이 비어 있어 두 화면은 빈 상태로 찍혔습니다.
> 첫 공지를 보내면 그대로 카드·회신 버튼·D-day 일정이 나타납니다.
