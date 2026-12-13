# 남전도회 5그룹 — PWA 웹앱

연세중앙교회 남전도회 5그룹(387명 · 14개 기관)을 위한 **완전 무료 모바일 웹앱**입니다.
서버비 0원 — **Google Sheets + Apps Script(v2.5.0)** 백엔드와 **Firebase 무료 Spark** 웹푸시(FCM)를 씁니다.
빌드 도구 없이 정적 파일만으로 동작하고, GitHub Pages에 올려 홈 화면에 추가하면 네이티브 앱처럼 열립니다.

- **배포 주소**: <https://yhkim8862-create.github.io/5group-app/>
- **백엔드**: `https://script.google.com/macros/s/AKfycbwcy63TfpcEVlK-KbQySCiaLjPrIEJEmw5ua4N7iTi6jqsTcLjuvLs2XCLWDupSpb7V/exec`
- **시트**: Google Sheets 1개(명단 387명 · 기관 코드 14개 · 그룹장 코드 1개) — 시트 ID·코드는 저장소에 두지 않습니다
- 앱 버전 `1.1.0` / 서버 `2.5.0` / 푸시 Firebase `g5-notice-pwa`(Spark)

---

## 1. 화면

| 탭 | 일반 회원 | 기관장 코드 | 5그룹장 코드 |
| --- | :---: | :---: | :---: |
| 📢 공지 — 전체 / 5그룹 / 내 기관 필터, 필독 배지, 참석·불참 회신 + 메모 | ✅ | ✅ | ✅ |
| 📅 일정 — 다가오는 일정·지난 일정, D-day | ✅ | ✅ | ✅ |
| 📖 성경읽기 — 52남 성경앱 인앱 iframe(+ 새 창) | ✅ | ✅ | ✅ |
| 👥 회원관리 — 검색·기관 필터·이름/직분/기관 수정·비밀번호 초기화 | — | 본인 기관 | 14개 기관 전체 |
| ✍️ 공지·기록관리 — 발송 대상 선택·회신 통계·명단 | — | 본인 기관 | 5그룹 전체·기관장·직분·특정 기관 |

- **첫 진입(로그인)**: 기관(14) 선택 → 이름 입력(부분 검색) → **숫자 4자리 비밀번호**. 처음 비밀번호는 **1234** 이고, 들어가면 새 비밀번호를 정하는 창이 바로 뜹니다. 로그인은 서버가 세션 토큰으로 확인합니다(180일).
- **명단 비공개**: 로그인 전에는 기관 이름과 입력한 글자에 맞는 이름 힌트만 서버가 내려 줍니다. 387명 명단·교적ID·직분은 로그인 뒤 권한 범위 안에서만 받습니다(기관 임원=본인 기관, 5그룹장=전체, 일반 회원=본인).
- **비밀번호 변경**: 오른쪽 위 이름 배지 → `비밀번호 변경` 에서 언제든. 기관 임원은 `회원관리 → 회원 → 비밀번호 1234로 초기화` 로 잊은 비밀번호를 되돌립니다.
- **권한**: 공지 화면 배지 → `관리자 코드 입력` 에서 코드를 넣으면 회원·관리 탭이 열립니다. 일반 회원에게는 탭 자체가 보이지 않습니다.
- **설치 안내**: 아이폰 Safari(공유 → 홈 화면에 추가) / 안드로이드 Chrome(앱 설치) 배너가 자동으로 뜹니다.
- **알림**: 이름 배지 → `🔔 알림 켜기`(안드로이드 Chrome·PC). 아이폰은 **홈 화면에 추가한 뒤** 그 앱에서 켜야 잠금화면 알림이 옵니다(iOS 16.4+).
- **오프라인**: 앱 셸은 서비스 워커가 캐시하고, 공지·일정은 마지막 성공 응답을 `localStorage`에 저장해 두었다가 연결이 끊기면 보여 줍니다.

## 2. 파일

```
index.html      화면 골격(헤더·탭·시트·로그인 게이트)
styles.css      딥 네이비 #12233E + 골드 #C89D4C, 모바일 앱 스타일
app.js          앱 전체 로직(로그인·API·권한·회신·관리·알림)
manifest.json   PWA 매니페스트(standalone·테마색·아이콘·바로가기)
sw.js           서비스 워커 — 오프라인 셸 + Firebase Messaging 백그라운드 알림
icons/          아이콘(192·512·maskable·apple-touch·favicon·알림)
robots.txt      검색엔진 수집 차단(공개 페이지에 명단이 노출되지 않도록)
firebase-config.json  Firebase 웹 앱 구성값(공개되어도 되는 값)
```

## 3. 백엔드 연결 방식

`app.js` 상단 `CONFIG` 값만 실제 배포 정보입니다.

```js
const CONFIG = {
  API: 'https://script.google.com/macros/s/…/exec',
  KEY: 'g5-2027-yunine',        // 서버 스크립트 속성 API_KEY
  BIBLE: 'https://yhkim8862-create.github.io/52men-bible/',
  FIREBASE: { … },              // g5-notice-pwa 웹 앱 구성
  VAPID_KEY: 'BPGr…',           // 웹 푸시 인증서 공개 키
};
```

| 동작 | 요청 |
| --- | --- |
| 기관 목록(로그인 전) | `GET ?action=directory` → 기관 이름·인원만 |
| 이름 힌트(로그인 전) | `GET ?action=nameHints&department=&q=` → 이름만(최대 10) |
| 로그인 | `POST {action:'memberLogin', department, name, memberId?, password}` → `{token, mustChangePw, member}` |
| 세션 확인 | `GET ?action=me&token=` |
| 비밀번호 변경 | `POST {action:'changePassword', token, currentPassword, newPassword}` |
| 비밀번호 초기화(임원) | `POST {action:'resetMemberPassword', adminCode, memberId}` → 1234 |
| 로그아웃 | `POST {action:'logout', token}` |
| 명단(로그인 필요) | `GET ?action=roster&token=` (권한 범위) |
| 공지·일정 | `POST {action:'list', token, adminCode?}` |
| 관리자 인증 | `POST {action:'adminLogin', adminCode}` → `{session}` |
| 참석 회신 | `POST {action:'submitRsvp', token, noticeId, status, memo}` |
| 회신 현황 | `GET ?action=getRsvpSummary&noticeId=&token=&adminCode=` (이름 명단은 임원만) |
| 공지 발송 | `POST {action:'createNotice', adminCode, title, body, category, pinned, targetDept, targetRoles, rsvpEnabled, sendPush}` |
| 필독/삭제 | `POST {action:'setPinned'\|'deleteNotice', adminCode, id}` |
| 기록관리 | `POST {action:'rsvpStats', adminCode}` |
| 회원 수정 | `POST {action:'updateMember', adminCode, memberId, name, role, department}` |
| 알림 토큰 등록 | `POST {action:'registerToken', token, platform:'web', sessionToken, deviceName}` |
| 알림 테스트(임원) | `POST {action:'testPush', adminCode}` → Expo + FCM 함께 |
| 비밀번호 일괄 초기화 | `POST {action:'migrate', adminCode(5그룹장)}` |
| FCM 설정 저장 | `POST {action:'setPushConfig', adminCode(5그룹장), serviceAccount, vapidKey}` |

- Apps Script는 CORS 프리플라이트를 처리하지 않으므로 **POST는 `Content-Type: text/plain;charset=utf-8`** 로 보내고 본문에 JSON을 담습니다(단순 요청 → 리다이렉트 응답을 그대로 읽음).
- **보안 원칙**: 공개 JS에는 `APP_KEY`(클라이언트 키)와 Firebase 웹 구성값만 있습니다. 기관별 코드·5그룹장 코드·서비스 계정 키는 **저장소·앱 코드에 넣지 않습니다**. 서비스 계정 JSON은 Apps Script `PropertiesService`(`FCM_PROJECT_ID`·`FCM_CLIENT_EMAIL`·`FCM_PRIVATE_KEY`)에만 저장됩니다.

## 4. 비밀번호 방식 (서버)

- **명단 시트**에 `passwordHash`(SHA-256)와 `mustChangePw` 칸이 추가됩니다. 평문 비밀번호는 어디에도 저장하지 않습니다.
- 해시 = `SHA-256(PW_SALT | 교적ID | 비밀번호)`. `PW_SALT`는 스크립트 속성에 자동 생성됩니다.
- 규격은 **숫자 4자리**(`^\d{4}$`), 초기값 `1234`. 바꿀 때는 지금 비밀번호 확인 + 이전과 다른 값이어야 합니다.
- 5번 틀리면 **5분 잠금**(CacheService). 초기 비밀번호로 들어오면 `mustChangePw=true` 를 돌려주어 앱이 변경 창을 띄웁니다.
- 세션은 `로그인세션` 시트의 토큰(180일)이며, 비밀번호를 초기화하면 그 회원의 세션이 모두 끊깁니다.

## 5. 웹푸시(무료 Firebase FCM HTTP v1)

1. Firebase 콘솔(`yhkim8862@gmail.com`) → **Spark(무료)** 프로젝트 `g5-notice-pwa` → 웹 앱 `5group-pwa`.
2. 프로젝트 설정 → 클라우드 메시징 → **웹 푸시 인증서(VAPID)** 발급 → `app.js`·`sw.js` 의 `VAPID_KEY`/`FIREBASE_CONFIG`.
3. 프로젝트 설정 → 서비스 계정 → **새 비공개 키(JSON)** → `setPushConfig` 액션으로 서버 스크립트 속성에만 저장.
4. 공지를 보내면 서버가 회원별 웹 토큰으로 `https://fcm.googleapis.com/v1/projects/g5-notice-pwa/messages:send` 에 **data-only** 메시지를 보내고, `sw.js` 의 `onBackgroundMessage` 가 잠금화면 알림을 띄웁니다.
5. `UNREGISTERED`/`INVALID_ARGUMENT` 토큰은 `푸시토큰` 시트에서 자동 정리합니다. Expo(네이티브 앱) 토큰도 같은 시트에서 함께 관리됩니다.

> 알림을 켜지 않은 회원에게는 알림이 가지 않지만 앱은 그대로 동작합니다. 공지 발송의 `sendPush:true` 는 Expo·FCM 양쪽으로 보냅니다.

## 6. 보안·개인정보

- 앱은 GitHub Pages **공개** 사이트입니다. `robots.txt` 와 `noindex` 로 검색 수집은 막았지만, **주소를 아는 사람은 로그인 화면까지 열 수 있습니다.**
- 로그인 전에는 **명단·교적ID·직분이 내려가지 않습니다**(기관 이름과 이름 힌트만). 이름 힌트는 입력한 글자에 맞는 이름만 최대 10개 돌려줍니다.
- 비밀번호는 4자리 숫자라 경우의 수가 1만 개뿐이므로 **5회 실패 시 5분 잠금**을 둡니다. 더 강한 보호가 필요하면 자릿수를 늘리거나 기기별 인증을 더할 수 있습니다.
- `APP_KEY` 는 정적 JS에 포함되어 누구나 볼 수 있습니다. 키를 알아도 로그인 없이는 `roster`·`list` 가 거절됩니다.
- 코드·명단은 저장소에 넣지 않았습니다(명단은 실행 시 서버에서 받아 메모리에만 둡니다).

## 7. 배포 (백엔드·프런트)

```bash
# 프런트
git clone https://github.com/yhkim8862-create/5group-app.git
# index.html·styles.css·app.js·sw.js·manifest.json·icons/·robots.txt 를 루트에 둔다
git add -A && git commit -m "5그룹 PWA v1.1.0" && git push
```

- GitHub → **Settings → Pages** → `Deploy from a branch` → `main` / `/ (root)`.
- 파일을 고칠 때는 `sw.js` 의 `VERSION` 과 `?v=` 를 올려야 기기의 옛 캐시가 교체됩니다.

백엔드는 `clasp` 로 배포합니다(스크립트 ID `1vzA_ISI97CgLqNYVOMAby1h4oaBJGuSviRhflhEMofEx8zNMTwGNCGpp`).

```bash
clasp push -f
clasp deploy -i AKfycbwcy63TfpcEVlK-KbQySCiaLjPrIEJEmw5ua4N7iTi6jqsTcLjuvLs2XCLWDupSpb7V -d "v2.5.0 …"
```

- 파일: `Code.gs`(기본 API) · `Auth.gs`(로그인·비밀번호·세션) · `Push.gs`(FCM) · `Roster.gs`(명단 387명).

## 8. 검증 기록 (2026-12-13)

- `ping` → `ok:true, version 2.5.0, members 387`
- `migrate`(5그룹장 코드) → 387명 전원 `passwordHash` 생성, `mustChangePw=TRUE`
- `memberLogin` 52남27/김영헌/1234 → `mustChangePw:true`, 토큰 발급
- `changePassword` 1234→2468 → 성공, `me` 의 `mustChangePw:false`, 2468 로그인 성공
- `resetMemberPassword`(52nam2027) → 1234 복귀, 세션 2~3개 종료
- 로그인 없이 `roster`·`list` → `needLogin:true` 거절
- `directory` → 기관 14개 + 5그룹, `nameHints(52남27, 김)` → 이름 5개만
- `setPushConfig`(서비스 계정+ VAPID) → `accessToken:true`, `testPush` → FCM 호출 후 잘못된 토큰 자동 정리(`removed:1`)
- 실제 Chrome(폭 460px)에서 확인: 로그인 게이트 → 이름 힌트 → 비밀번호 → 공지 화면, 배지에서 비밀번호 변경·알림 켜기, 관리자 코드로 회원·관리 탭, 콘솔 오류 0.

## 9. v1.1.1 (2026-12-13) — 로그인만으로 관리자, 특정 인물 발송

- 회장·실장·5그룹장이 **본인 비밀번호로 로그인하면 기관 코드 없이** `👥 회원`·`✍️ 관리` 탭과 발송 권한이 바로 열립니다(`memberLogin`/`me` 응답의 `manager` 값). 부회장·총무·서기 등은 배지 → `관리자 권한` → `기관 코드 (보조)` 로 엽니다.
- 관리자 요청에는 세션 토큰을 항상 함께 보냅니다(`adminBody()`), 코드는 입력했을 때만 덧붙입니다.
- 발송 대상에 **`👤 특정 인물만`** 추가: 본인 권한 범위(기관장=소속 기관, 5그룹장=전체)에서 이름·교적ID로 검색해 여러 명 선택, `targetMemberIds` 로 저장.
- 캐시 버전 `1.1.1-b9`(`?v=`, `sw.js` `VERSION`).
- 검증: 52남27/김영헌/1234 로그인 → 즉시 `👥 회원 25명`·`✍️ 관리`(52남27 전체/직분별/특정 인물만, 명단 기준 25명), 지명 2명 선택 시 확인 창 `대상: 52남27 · 👤 박제홍, 박진호(2) · 명단 기준 2명`, 배지 `관리자 권한 열림 · 기관 임원 · 52남27 (직분으로 자동 열림)`, 앱 v1.1.1 · 서버 v2.6.0.
