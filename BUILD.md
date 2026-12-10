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
