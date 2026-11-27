# 🎁 마니또 뽑기

주최자도 결과를 모르는 마니또 추첨 페이지. 참가자 이름·이메일을 입력하면 추첨 결과가 각자의 메일로만 발송된다.

- 화면: GitHub Pages (정적 파일)
- 추첨 + 메일 발송: Google Apps Script (무료, 주최자 Gmail 계정으로 발송)

## 결과가 주최자에게 안 보이는 이유

1. 추첨은 Apps Script(구글 서버)에서만 하고, 브라우저에는 "N명 발송 완료"만 돌려준다.
2. 메일은 보낸 직후 주최자 Gmail **보낸편지함에서 영구 삭제**한다. 휴지통에도 남지 않는다.
3. 결과를 로그나 시트에 저장하지 않는다.

> ⚠️ 이메일 주소를 잘못 입력하면 반송 메일(Mail Delivery Subsystem)이 주최자 메일함으로 오고, 그 안에 원문이 들어 있을 수 있다. 발송 전에 주소를 꼭 확인할 것.

## 설정 방법 (처음 한 번)

### 1. Apps Script 만들기
1. https://script.google.com 에서 **새 프로젝트**를 만든다.
2. 왼쪽 ⚙️ **프로젝트 설정**에서 **"편집기에 'appsscript.json' 매니페스트 파일 표시"**를 체크한다.
3. 편집기에서 `Code.gs`, `appsscript.json` 내용을 이 저장소의 `apps-script/` 폴더 파일로 각각 바꾼다.
4. ⚙️ **프로젝트 설정 → 스크립트 속성**에서 속성 `ADMIN_PASSWORD`를 추가하고, 값에 원하는 비밀번호를 넣는다.
   - 이 비밀번호가 없으면 웹 앱 주소를 아는 누구나 내 Gmail로 메일을 보낼 수 있다.

### 2. 권한 승인
편집기 위쪽에서 함수 `setupCheck`를 선택하고 **실행**한다. 권한 승인 창이 뜨면 허용한다.
- "Google에서 확인하지 않은 앱" 경고가 나오면 **고급 → (프로젝트 이름)(으)로 이동**을 누르면 된다. 내가 만든 스크립트라서 나오는 경고다.

### 3. 웹 앱으로 배포
1. **배포 → 새 배포 → 유형: 웹 앱**을 선택한다.
2. 실행 사용자는 **나**, 액세스 권한은 **모든 사용자**로 한다.
3. 배포하면 나오는 `https://script.google.com/macros/s/.../exec` 주소를 복사한다.

### 4. 주소를 GitHub 저장소 변수에 넣기
`js/config.js`는 저장소에 없다. 배포할 때 GitHub Actions가 저장소 변수로 만든다.
1. 저장소 **Settings → Secrets and variables → Actions → Variables 탭 → New repository variable**을 누른다.
2. Name은 `APPS_SCRIPT_URL`, Value에는 복사한 `.../exec` 주소를 넣는다.

### 5. GitHub Pages 켜기
1. 저장소 **Settings → Pages → Source: GitHub Actions**를 선택한다.
2. `main`에 푸시하면 자동으로 배포된다. 진행 상황은 **Actions** 탭에서 볼 수 있다.

> 배포된 사이트의 `config.js`에는 주소가 들어 있어서, 개발자 도구로는 볼 수 있다. 실제 보호는 `ADMIN_PASSWORD`가 한다.

> `Code.gs`를 수정했다면 **배포 → 배포 관리 → 수정(연필) → 버전: 새 버전**으로 다시 배포해야 반영된다.

## 로컬에서 보기
`index.html`을 그냥 브라우저로 열면 된다. 실제 발송까지 테스트하려면 `js/config.js`를 만든다(커밋되지 않음).
```
echo "window.SCRIPT_URL = '주소';" > js/config.js
```

## 파일 구조
```
index.html            화면
css/style.css         스타일
.github/workflows/deploy.yml  Pages 배포 + config.js 생성 (변수 APPS_SCRIPT_URL)
js/app.js             입력 줄 추가/삭제, 입력 확인, 발송 요청
apps-script/Code.gs   추첨 + 메일 발송 + 보낸편지함 삭제
apps-script/appsscript.json  Gmail API 권한 설정
```
