# 2단계 계산기 빌드 및 검증

2026-12-10, 기준 커밋 `1c34c4fd530bdf0404ab0d9c299782b2138777ae`, 작업 브랜치 `codex/phase-2-modu-card-calculator`.

| 항목 | 검증 결과 |
| --- | --- |
| 도구 | Node.js 24.22.3, npm 11.19.1, WebView SDK / 앱인토스 CLI 3.12.2 |
| 앱 | React / React DOM 18.3.1, TypeScript 5.9.3, Vite 7.3.8 |
| 단위 테스트 | 26/26 통과. SPEC 10장 17개와 경계값·모드 전환·저장·공유 9개 |
| 브라우저 스모크 | Chromium 156.0.8078.79, Python Playwright 1.62.0. 모바일 너비 3건과 모의 SDK 호스트 1건 통과 |
| AIT | 저장소 루트 `modu-card-app.ait`, 파일 80,115바이트, 압축 해제 파일 5개 합계 233,243바이트 |
| 모델 | gpt-6.2-astra, 추론 수준 미확인 |

## 입력 화면 단순화와 재검증 (2026-12-10, 카리)

첫 화면이 복잡하다는 피드백(\"넣을 값이 많아서 복잡하고 쓰기 불편하다\")에 맞춰 입력 화면만 다시 짰다. 계산 로직(`src/calculator.ts`), 저장 키(`moducard.history.v1`, `moducard.notify.v1`), `getTossShareLink('intoss://modu-card-app')`, 결과 화면(`Results`)과 뒤로가기는 그대로 유지했다.

| 첫 화면 구성 | 내용 |
| --- | --- |
| 1. 이번 달 교통비 | `총액`/`편도×횟수` 탭, 큰 금액 입력, 원터치 `5만`·`8만`·`10만`·`12만` |
| 2. 지역·대상 | 긴 설명 없이 칩으로만. 지역 3개 한 줄, 대상 5개 두 줄 |
| 3. 상세 조건 | 기본 접힘. 월 이용 횟수, 광역 3,000원 이상 포함, 시차출근 30%p, 15회 미만·첫 달 |
| 4. 예상 환급액 보기 | 누르면 아래에 결과가 나타나고 그 위치로 이동. 이후 입력 변경은 즉시 반영 |

- 390×643에서 스크롤 없이 입력부터 버튼까지 들어온다(버튼 하단 531px, 320px에서 596px).
- 결과는 버튼을 눌러야 표시된다. 알림 토글의 저장 안내는 결과 카드가 아니라 토글 바로 아래에서 보여 준다.
- 좁은 화면(≤359px)에서는 칩 라벨을 칩 위로 올리고 3열을 유지해 글자가 잘리지 않는다.

검증(Node 24.22.3):

| 항목 | 결과 |
| --- | --- |
| 단위 테스트 | 26/26 통과 |
| 브라우저 스모크(`tests/browser_smoke.py`, 320·390·430px + 모의 SDK 호스트) | 4/4 통과 |
| 배포 번들 E2E(`tests/e2e_full.py`) | **202개 전부 통과**, 페이지·콘솔 오류 0 |
| 이번에 추가한 검사 | 결과 기본 숨김·버튼으로 표시, 상세 조건 기본 접힘, 빠른 금액 5만·12만·8만, 390×643 버튼 노출, 지역 3·대상 5 칩, 알림 안내 위치 |
| AIT | `modu-card-app.ait` 80,238바이트, 압축 해제 234,736바이트(`dist`와 내용 일치) |

`tests/e2e_full.py`는 이제 `상세 조건`을 펼친 뒤 세부 토글·스테퍼를 조작하고, 페이지를 새로 열 때마다 `예상 환급액 보기`를 눌러 결과를 확인한다. `tests/browser_smoke.py`는 시스템 Chromium(`/usr/bin/chromium`)이 있으면 그것을 쓰고, 없으면 Playwright 기본 Chromium으로 돈다.

## 배포 번들 전체 E2E (2026-12-10, 카리)

`npm run build` 산출물 `dist`를 127.0.0.1 HTTP로 띄우고, Chromium(Playwright 1.62, 390×643·DPR 3 모바일 컨텍스트)으로 실제 화면을 클릭·입력하며 검증했다. 표시 금액은 SPEC 4~5장 수식의 독립 구현과 대조했다. 토스 기기 저장·공유는 번들 SDK가 호출하는 브리지 메서드를 모의 호스트로 받아 확인했다.

```sh
npm run build
python3 tests/e2e_full.py   # PLAYWRIGHT_BROWSERS_PATH·LD_LIBRARY_PATH는 환경에 맞게
```

| 항목 | 결과 |
| --- | --- |
| 검사 수 | **191개 전부 통과**, 페이지 오류·콘솔 오류 0 |
| 지역×대상 | 수도권·부산·기타 지방권 × 일반·청년·어르신·2자녀·3자녀 이상·저소득 = 15조합 (80,000원/40회) |
| 광역·시차 | 3,000원 이상 이용액 포함/미포함, 총액 초과 클램프와 경고, 시차 30%p 가산·클램프 |
| 자격 | 10회·15회 경계, 가입 첫 달 예외, 부산 15회 미만 안내 |
| 극단 입력 | 빈 입력·0원·음수(-5000→5000)·10억·9,007,199,254,740,991원, NaN/오류 없음 |
| 입력 방식 | 총액↔편도 전환 값 보존, 3,000원 자동 광역 토글, 79,999원·40회 왕복 2,000원, 편도 0회 |
| 저장·기록 | 5건 제한, 항목 탭 복원, 새로고침 유지(모의 호스트), 삭제 확인/취소 |
| 공유·복사 | 클립보드 문구, 모의 호스트 `getTossShareLink`(`intoss://modu-card-app`)·`share` 페이로드 |
| 레이아웃 | 320·360·430·636px 가로 스크롤 없음, 초대형 금액에서도 유지 |
| 수정한 버그 | **0건** |

남은 미검증: 실제 토스 앱 WebView 안에서의 기기 저장소·네이티브 공유 시트·QR 진입. 콘솔 QR 테스트 배포(`20261210-1`)로 실기기 확인이 필요하다.


## 재현

저장소 루트에서 아래 순서로 실행한다. 캐시에 쓰기 권한이 있는 일반 환경에서는 기본 npm 캐시를 쓸 수 있다. CLI가 생성하는 deploymentId는 빌드마다 바뀔 수 있다.

```sh
npm ci --cache /tmp/modu-npm
npm test
npm run build
npm exec -- ait --version
```

브라우저 스모크는 Python Playwright와 `/usr/bin/chromium`이 있는 환경에서 아래 두 명령을 각각 별도 터미널에서 실행한다.

```sh
npm run preview -- --host 127.0.0.1 --port 4176 --strictPort
python tests/browser_smoke.py
```

320·390·430px의 배포용 첫 화면에서 수도권 일반·저소득, 부산 일반, 기타 지방권 일반 결과를 확인했다. 토스 호스트가 없는 브라우저에서 클립보드 쓰기와 execCommand 실패를 모의해 직접 선택 문구 및 세션 내 최근 계산 복원을 확인했다. 별도 모의 호스트에서는 번들에 포함된 SDK가 호출하는 저장·읽기·공유 메시지를 받아 최근 5건, 재로딩, 알림 기본값과 변경, 삭제 취소·승인, 딥링크와 공유 문구를 검사했다. 실제 토스 기기 저장소, 공개 등록 후 외부 공유 링크·QR 진입은 미검증이다.

### 설치·테스트·빌드·브라우저 로그


```text
added 165 packages in 3s
npm warn install-scripts 2 packages have install scripts not yet covered by allowScripts:
npm warn install-scripts   esbuild@0.28.2 (postinstall: node install.js)
npm warn install-scripts   protobufjs@7.6.6 (postinstall: node scripts/postinstall)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
```

```text
> modu-card-app@0.1.0 test
> node --test tests/*.test.mjs

✔ SPEC §10 #1 (5.266506ms)
✔ SPEC §10 #2 (0.290705ms)
✔ SPEC §10 #3 (0.24857ms)
✔ SPEC §10 #4 (0.245633ms)
✔ SPEC §10 #5 (0.337658ms)
✔ SPEC §10 #6 (0.179862ms)
✔ SPEC §10 #7 (0.183121ms)
✔ SPEC §10 #8 (0.194144ms)
✔ SPEC §10 #9 (0.293217ms)
✔ SPEC §10 #10 (0.368048ms)
✔ SPEC §10 #11 (0.277289ms)
✔ SPEC §10 #12 (0.114233ms)
✔ SPEC §10 #13 (0.144684ms)
✔ SPEC §10 #14 (0.107456ms)
✔ SPEC §10 #15 (0.077235ms)
✔ SPEC §10 #16 (0.075967ms)
✔ SPEC §10 #17 (0.242514ms)
✔ rounding loss on conversion and zero journeys (0.560039ms)
✔ fare boundary and high amount synchronization (0.394938ms)
✔ 15th journey enables benefit; normal wins equal plus (0.135243ms)
✔ high and offset clamp before save and copy (22.770262ms)
✔ invalid and legacy history, five newest snapshots (0.882111ms)
✔ unavailable SDK storage is recoverable (0.291586ms)
✔ successful share skips copy (0.139823ms)
✔ link failure falls back to clipboard (0.396844ms)
✔ clipboard rejection tries execCommand and then manual selection (0.185035ms)
ℹ tests 26
ℹ suites 0
ℹ pass 26
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 173.647144
```

```text
> modu-card-app@0.1.0 build
> tsc --noEmit && vite build && ait build

vite v7.3.8 building client environment for production...
transforming...
✓ 86 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.41 kB │ gzip:  0.30 kB
dist/assets/index-BUyztLlr.css   13.05 kB │ gzip:  3.33 kB
dist/assets/index-D_fMelfe.js   218.70 kB │ gzip: 71.43 kB
✓ built in 1.03s
│
◆  앱인토스 빌드가 완료되었습니다. (modu-card-app.ait)
│
●  deploymentId: 01a25e82-10b9-71bf-8706-fabe0838b578
```

```text
PASS 320px: entry, four estimates, manual share fallback, session history restore, no horizontal overflow
PASS 390px: entry, four estimates, manual share fallback, session history restore, no horizontal overflow
PASS 430px: entry, four estimates, manual share fallback, session history restore, no horizontal overflow
PASS mocked SDK host: five-item retention, reload, notify, share payload, confirmed clear
```

## 번들 검증

아래 검사는 ZIP CRC를 확인하고 임시 디렉터리에 추출한 일반 파일의 길이를 합산한다. 번들 안 웹 파일을 Vite 산출물과 직접 비교한다.

```python
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

bundle = Path("modu-card-app.ait")
with TemporaryDirectory() as temp, ZipFile(bundle) as archive:
    assert archive.testzip() is None
    archive.extractall(temp)
    files = [p for p in Path(temp).rglob("*") if p.is_file()]
    size = sum(p.stat().st_size for p in files)
    for source in Path("dist").rglob("*"):
        if source.is_file():
            assert source.read_bytes() == (Path(temp)/"sources"/source.relative_to("dist")).read_bytes()
    assert size < 100_000_000
    print(f"{bundle}: {bundle.stat().st_size:,} bytes; {len(files)} extracted files: {size:,} bytes")
```

```text
modu-card-app.ait: 80,115 bytes; 5 extracted files: 233,243 bytes
```

## 문제 해결과 출시 전 확인 항목

- 첫 빌드에서 TypeScript가 환급 방식 키를 일반 문자열로 추론해 라벨 조회에 실패했다. 반환 키를 라벨의 실제 키 집합으로 지정하고 전체 설치·테스트·빌드를 다시 실행했다.
- 최초 브라우저 검증에서 Vite의 기본 localhost 리스너에 IPv4로 연결할 수 없었다. 검증용 미리보기를 127.0.0.1에 명시적으로 바인딩해 재실행했다.
- 총액을 편도로 전환할 때 SPEC 6-2의 100원 단위 반올림으로 왕복 전환 시 총액 차이가 생길 수 있다. 79,999원·40회가 편도 2,000원, 다시 총액 80,000원이 되는 사례를 테스트했다. 횟수가 0이면 환산 편도 요금을 0원으로 둔다.
- 부산 연계 금액은 두 제도에 모두 가입한 경우로 표시한다. 부산시 안내는 동시 가입과 45,000원 초과분 연계를 명시한다. 15회 미만의 연계 지급 조건, 지급 수단별 배분, 원 단위 절사는 출시 전 실제 정산 기준과 대조할 항목이다. 이번 결과와 테스트는 SPEC의 수치를 따른다. [부산시 연계 안내](https://www.busan.go.kr/nbnews/1721108)
- 시차시간대 가산은 2026년 12월 기준이다. 2027년 이용분을 계산하려면 적용 기간을 다시 확인해야 한다. [국토교통부 정책 안내](https://www.korea.kr/news/policyNewsView.do?newsId=148972677)
- SDK 3.12.2는 요청된 `getTossShareLink`를 제공하며 타입 선언에서 deprecated로 표시한다. 이 버전에서 공식 대체 API는 `Share.createLink`다. 네이티브 공유 시트는 `Share.sendMessage`로 연다.

---

# 1단계 빌드 기록

2026-12-10에 Linux에서 검증했다. 승인된 기준 커밋은 `d4199a4b179a42999ed138cdb98d363f910fa06e`다.

| 도구 | 버전 |
| --- | --- |
| Node.js | 24.22.3 |
| npm | 11.19.1 |
| React / React DOM | 18.3.1 |
| TypeScript | 5.9.3 |
| Vite | 7.3.8 |
| `@apps-in-toss/web-framework` | 3.12.2 |
| `@apps-in-toss/cli` (`ait --version`) | 3.12.2 |

## 재현

저장소 루트에서 실행한다. `npm ci`는 커밋된 잠금 파일을 사용한다.

```sh
npm ci
npm run build
npm exec -- ait --version
```

빌드는 TypeScript 검사, Vite의 `dist/` 생성, 앱인토스 CLI 패키징 순으로 실행된다. 로컬에서 빌드 결과를 보려면 `npm run preview`를 실행하고 출력된 주소의 `/`를 연다.

Cloud의 기본 npm 캐시 경로에 쓰기 권한이 없어 검증에서는 `npm ci --cache /tmp/modu-npm`을 사용했다. 설치 중 npm 11.19.1이 `esbuild`와 `protobufjs`의 설치 스크립트에 대한 경고를 출력했다. 두 패키지에 대한 별도 승인 없이 설치와 빌드가 성공했다.

## 앱인토스 설정

SDK 3.12.2의 `AppsInTossConfig`는 `displayName` 필드를 제공하지 않는다. `apps-in-toss.config.ts`는 `appName`을 `modu-card-app`, `webBundleDir`을 `dist`로 설정한다. 같은 파일에서 별도 상수로 내보내는 `displayName`은 콘솔 등록명 `모두의카드 계산기`를 기록하며 React 화면 제목에 사용된다. [공식 WebView SDK 가이드](https://developers-apps-in-toss.toss.im/ai-vibe-coding/tutorials/webview.md)

## 산출물과 크기

저장소 루트의 `modu-card-app.ait`는 **50,790바이트**다. 내부 파일 4개를 실제로 압축 해제해 읽은 바이트의 합은 **144,500바이트**로, 100MB 미만이다. AIT 헤더는 압축 해제 합계에서 제외했다. [공식 번들 크기 기준](https://developers-apps-in-toss.toss.im/guide/operation/console-workspace)

```sh
python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile

bundle = Path("modu-card-app.ait")
with ZipFile(bundle) as archive:
    unpacked = sum(
        len(archive.read(entry))
        for entry in archive.infolist()
        if not entry.is_dir()
    )
print(f"{bundle}: {bundle.stat().st_size:,} bytes")
print(f"Uncompressed files: {unpacked:,} bytes")
assert unpacked < 100_000_000
PY
```

## 검증 결과

- 브라우저 스모크 1/1 통과. Cloud 데스크톱의 Chromium에서 빌드 미리보기 `/`를 열어 탭 제목과 본문 제목에 모두 `모두의카드 계산기`가 표시되는 것을 확인했다.
- 기본 헤드리스 Chromium은 Cloud의 SUID 샌드박스 설정 오류로 시작하지 못했다. 임시 프로필과 별도 실행 옵션을 사용한 재시도에서 DOM 출력이 완료되지 않아 데스크톱 Chromium으로 확인했다.
- 자동화 테스트 실행 0건. 프로토타입 계산 케이스와 토스앱 WebView 실행은 이번 빌드에서 검증하지 않았다.

## 빌드 로그

아래는 `npm run build` 성공 로그다.

```text

> modu-card-app@0.1.0 build
> tsc --noEmit && vite build && ait build

vite v7.3.8 building client environment for production...
transforming...
✓ 26 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                  0.34 kB │ gzip:  0.26 kB
dist/assets/index-CtbeMLtr.js  143.13 kB │ gzip: 46.28 kB
✓ built in 753ms
│
◆  앱인토스 빌드가 완료되었습니다. (modu-card-app.ait)
│
●  deploymentId: 01a25e79-b913-71f8-a96a-e1f95c6aac37
```
