"""모두의카드 계산기 — 배포 번들(dist) 기준 전체 E2E 검증.

사용법 (저장소 루트):
    npm run build
    python3 tests/e2e_full.py

Playwright(Chromium)가 필요하다. dist를 로컬 HTTP로 띄워 실제 화면을 클릭·입력하며
계산 결과를 SPEC 수식의 독립 구현과 대조하고, 토스 SDK 모의 호스트로 기기 저장·공유를 검사한다.
"""
import json, os, subprocess, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = str(Path(__file__).resolve().parent.parent)
PORT = int(os.environ.get("E2E_PORT", "4177"))
BASE = f"http://127.0.0.1:{PORT}/"

RATES = {"general": 200, "youth": 300, "senior2": 300, "family3": 500, "low": 533}
GROUP = {"general": 0, "youth": 1, "senior2": 1, "family3": 2, "low": 2}
TH = {
    "metro": [[62000, 100000], [55000, 90000], [45000, 80000]],
    "local": [[55000, 95000], [50000, 85000], [40000, 75000]],
}
TARGET_LABEL = {"general": "일반", "youth": "청년", "senior2": "어르신·2자녀", "family3": "3자녀 이상", "low": "저소득"}
LABELS = {"basic": "기본형(정률)", "normal": "정액 일반형", "plus": "정액 플러스형",
          "busanLinked": "동백패스+모두의카드", "busanOnly": "동백패스", "none": "환급 없음"}


def ref(region="metro", target="general", mode="total", total=80000, trips=40, fare=2000,
        count=40, high=0, high_on=False, offset=0, offset_on=False, first=False):
    t = int(min(200, max(0, count if mode == "trip" else trips)))
    f = max(0, int(fare))
    tot = max(0, int(f * t if mode == "trip" else total))
    raw_high = (tot if (mode == "trip" and f >= 3000) else (high if (mode != "trip" and high_on) else 0))
    raw_off = offset if offset_on else 0
    hi = min(tot, raw_high)
    off = min(tot, raw_off)
    rate = RATES[target]
    normal_limit, plus_limit = TH["metro" if region == "metro" else "local"][GROUP[target]]
    eligible = first or t >= 15
    basic = (tot * rate + off * 300) // 1000 if eligible else 0
    normal = max(0, tot - hi - normal_limit) if eligible else 0
    plus = max(0, tot - plus_limit) if eligible else 0
    linked = max(0, tot - 45000) if region == "busan" else 0
    only = min(45000, linked)
    amounts = {"basic": basic, "normal": normal, "plus": plus, "busanLinked": linked, "busanOnly": only}
    refund = max(amounts.values())
    src = "none"
    for k in amounts:
        if refund > 0 and amounts[k] == refund:
            src = k
            break
    return {"total": tot, "trips": t, "amounts": amounts, "refund": refund, "source": LABELS[src],
            "burden": tot - refund, "eligible": eligible,
            "highClamped": raw_high > tot, "offsetClamped": raw_off > tot}


results = []
errors = []


def check(name, got, want):
    ok = got == want
    results.append((ok, name, got, want))
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"\n   got={got!r}\n   want={want!r}"))
    return ok


def open_page(page):
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(300)


def show_result(page):
    """예상 환급액 보기 — 결과는 버튼을 눌러야 나타난다."""
    if page.locator(".result").count() == 0:
        page.locator("button", has_text="예상 환급액 보기").click()
        page.wait_for_timeout(450)


def chip(page, group, name):
    page.locator(f'[aria-label="{group}"] button', has_text=name).first.click()


def read_state(page):
    return page.evaluate("""() => {
      const txt = (el) => el ? el.textContent.trim() : null;
      const nums = (el) => el ? el.textContent.replace(/[^0-9]/g,'') : '';
      const methods = [...document.querySelectorAll('.methods')];
      const rows = methods.length ? [...methods[0].querySelectorAll('.method')].map(m => ({
        name: txt(m.querySelector('.m-name')).replace('✓','').trim(),
        desc: txt(m.querySelector('.m-desc')),
        amt: Number(nums(m.querySelector('.m-amt'))),
        on: m.classList.contains('on'),
      })) : [];
      const busanRows = methods.length > 1 ? [...methods[1].querySelectorAll('.method')].map(m => ({
        name: txt(m.querySelector('.m-name')).replace('✓','').trim(),
        amt: Number(nums(m.querySelector('.m-amt'))),
        on: m.classList.contains('on'),
      })) : [];
      return {
        refund: Number(nums(document.querySelector('.summary .refund'))),
        source: txt(document.querySelector('.summary .winner-pill')),
        burden: Number(nums(document.querySelector('.summary .burden b'))),
        summary: txt(document.querySelector('.summary .summary-sub')),
        warns: [...document.querySelectorAll('.warn')].map(e => e.textContent.trim()),
        rows,
        busanRows,
        methodsHead: [...document.querySelectorAll('.methods-head h3')].map(e => e.textContent.trim()),
        status: txt(document.querySelector('.status')),
        notifyStatus: txt(document.querySelector('.notify-status')),
        manual: txt(document.querySelector('.manual')),
        history: [...document.querySelectorAll('.history-item')].map(e => e.textContent.replace(/\\s+/g,' ').trim()),
        notify: (document.querySelector('[aria-label="혜택 알림 받기"]') || {}).getAttribute ? document.querySelector('[aria-label="혜택 알림 받기"]').getAttribute('aria-checked') : null,
        total: (() => { const el = document.querySelector('input[aria-label="월 교통비"]'); return el ? Number(el.value.replace(/[^0-9]/g,'')) : null; })(),
        tripLine: txt(document.querySelector('.calc-line')),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    }""")


def set_basic(page, region=None, target=None):
    if region:
        chip(page, "지역", region)
    if target:
        chip(page, "대상", target)


def set_total(page, value):
    field = page.locator('input[aria-label="월 교통비"]')
    field.fill("")
    if value != "":
        field.fill(str(value))
    page.wait_for_timeout(60)


def set_trips(page, n, current=40):
    """Adjust the stepper from its current value to n."""
    open_more(page)
    cur = current
    dec = page.locator('button[aria-label="이용 횟수 줄이기"]')
    inc = page.locator('button[aria-label="이용 횟수 늘리기"]')
    while cur > n:
        dec.click()
        cur -= 1
    while cur < n:
        inc.click()
        cur += 1
    page.wait_for_timeout(60)


def open_more(page):
    d = page.locator('details.more')
    if not d.evaluate("el => el.open"):
        d.locator("summary").click()
    page.wait_for_timeout(120)


def compare(page, name, exp):
    s = read_state(page)
    ok = True
    ok &= check(f"{name} · 환급액", s["refund"], exp["refund"])
    ok &= check(f"{name} · 방식", s["source"], exp["source"])
    ok &= check(f"{name} · 실부담", s["burden"], exp["burden"])
    got_amounts = {r["name"]: r["amt"] for r in s["rows"]}
    want_amounts = {LABELS[k]: v for k, v in exp["amounts"].items() if k in ("basic", "normal", "plus")}
    ok &= check(f"{name} · 세 방식", got_amounts, want_amounts)
    if exp["amounts"]["busanLinked"] or exp["amounts"]["busanOnly"]:
        got_b = {r["name"]: r["amt"] for r in s["busanRows"]}
        ok &= check(f"{name} · 부산 비교", got_b, {LABELS["busanOnly"]: exp["amounts"]["busanOnly"], LABELS["busanLinked"]: exp["amounts"]["busanLinked"]})
    return ok, s


def run():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                           cwd=os.path.join(ROOT, "dist"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            ctx = browser.new_context(viewport={"width": 390, "height": 844},
                                      device_scale_factor=2, is_mobile=True, has_touch=True)
            ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
            page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
            open_page(page)

            # --- 첫 화면 (간단 입력) ---
            check("첫 화면 · 결과 숨김", page.locator(".result").count(), 0)
            check("첫 화면 · 상세 조건 기본 접힘", page.locator("details.more").evaluate("el => el.open"), False)
            check("첫 화면 · 금액 기본값", page.locator('input[aria-label="월 교통비"]').input_value(), "80,000")
            check("첫 화면 · 지역 칩 3개", page.locator('[aria-label="지역"] button').count(), 3)
            check("첫 화면 · 대상 칩 5개", page.locator('[aria-label="대상"] button').count(), 5)
            page.locator(".preset", has_text="5만").click()
            page.wait_for_timeout(120)
            check("빠른 금액 5만", page.locator('input[aria-label="월 교통비"]').input_value(), "50,000")
            page.locator(".preset", has_text="12만").click()
            page.wait_for_timeout(120)
            check("빠른 금액 12만", page.locator('input[aria-label="월 교통비"]').input_value(), "120,000")
            check("빠른 금액 · 선택 표시", page.locator(".preset", has_text="12만").get_attribute("aria-pressed"), "true")
            page.locator(".preset", has_text="8만").click()
            page.wait_for_timeout(120)
            check("빠른 금액 8만 복귀", page.locator('input[aria-label="월 교통비"]').input_value(), "80,000")
            page.set_viewport_size({"width": 390, "height": 643})
            page.wait_for_timeout(250)
            first = page.evaluate("""() => {
              const cta = document.querySelector('.cta').getBoundingClientRect();
              return {bottom: Math.round(cta.bottom), vh: window.innerHeight, y: window.scrollY};
            }""")
            print(f"   첫 화면 버튼 하단 {first['bottom']}px / 화면 {first['vh']}px (스크롤 {first['y']})")
            check("첫 화면 390×643 · 스크롤 없이 입력~버튼", first["bottom"] <= first["vh"] and first["y"] == 0, True)
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(250)

            show_result(page)
            check("결과 보기 · 결과 표시", page.locator(".result").count(), 1)
            open_more(page)

            # --- 기본값 ---
            ok, s = compare(page, "기본값 수도권·일반 80,000/40", ref())
            check("기본값 · 히어로 제목", page.locator("h1").inner_text(), "모두의카드 계산기")
            check("기본값 · 15회 미만 경고 없음", s["warns"], [])
            check("기본값 · 알림 기본 ON", s["notify"], "true")

            # --- 지역 × 대상 매트릭스 (80,000원/40회) ---
            for region in ["수도권", "부산", "기타 지방권"]:
                for target in ["일반", "청년", "어르신·2자녀", "3자녀 이상", "저소득"]:
                    set_basic(page, region, target)
                    key = {"수도권": "metro", "부산": "busan", "기타 지방권": "local"}[region]
                    tk = {v: k for k, v in TARGET_LABEL.items()}[target]
                    compare(page, f"{region}·{target} 80,000/40", ref(region=key, target=tk))
            # 매트릭스 후 기본값 복귀
            set_basic(page, "수도권", "일반")

            # --- 광역 3,000원 이상 ---
            open_more(page)
            page.locator('[aria-label="광역 3,000원 이상 포함"]').click()
            page.locator('input[aria-label="3,000원 이상 이용액"]').fill("50000")
            set_total(page, "130000")
            compare(page, "수도권·일반 130,000·광역 50,000", ref(total=130000, high=50000, high_on=True))
            # 클램프
            set_total(page, "50000")
            page.locator('input[aria-label="3,000원 이상 이용액"]').fill("90000")
            ok, s = compare(page, "광역 클램프 50,000·고액 90,000", ref(total=50000, high=90000, high_on=True))
            check("광역 클램프 · 경고", any("3,000원 이상 이용액을" in w for w in s["warns"]), True)
            page.locator('[aria-label="광역 3,000원 이상 포함"]').click()
            page.locator('input[aria-label="3,000원 이상 이용액"]').count()

            # --- 시차시간대 ---
            set_total(page, "80000")
            open_more(page)
            page.locator('[aria-label="시차출근 30%p"]').click()
            page.locator('input[aria-label="시차시간대 이용액"]').fill("40000")
            compare(page, "수도권·일반 80,000·시차 40,000", ref(total=80000, offset=40000, offset_on=True))
            # 시차 클램프
            page.locator('input[aria-label="시차시간대 이용액"]').fill("200000")
            ok, s = compare(page, "시차 클램프 80,000·시차 200,000", ref(total=80000, offset=200000, offset_on=True))
            check("시차 클램프 · 경고", any("시차시간대 이용액을" in w for w in s["warns"]), True)
            page.locator('[aria-label="시차출근 30%p"]').click()

            # --- 15회 미만 / 첫 달 ---
            set_total(page, "40000")
            set_trips(page, 10, current=40)
            ok, s = compare(page, "15회 미만 40,000/10", ref(total=40000, trips=10))
            check("15회 미만 · 경고", any("월 15회 미만" in w for w in s["warns"]), True)
            page.locator('[aria-label="15회 미만·첫 달"]').click()
            ok, s = compare(page, "15회 미만 + 가입 첫 달", ref(total=40000, trips=10, first=True))
            check("가입 첫 달 · 경고 사라짐", [w for w in s["warns"] if "월 15회 미만" in w], [])
            page.locator('[aria-label="15회 미만·첫 달"]').click()
            set_trips(page, 15, current=10)
            compare(page, "15회 경계(15회)", ref(total=40000, trips=15))
            set_trips(page, 40, current=15)

            # --- 빈 입력 / 0 / 음수 / 큰 금액 ---
            set_total(page, "")
            ok, s = compare(page, "빈 입력", ref(total=0, trips=40))
            check("빈 입력 · 환급 없음 라벨", s["source"], "환급 없음")
            set_total(page, "0")
            compare(page, "0원", ref(total=0, trips=40))
            set_total(page, "-5000")
            ok, s = compare(page, "음수 입력(-5000)", ref(total=5000, trips=40))
            check("음수 입력 · 필드값 비음수", s["total"] >= 0, True)
            set_total(page, "1000000000")
            ok, s = compare(page, "큰 금액 10억", ref(total=1000000000, trips=40))
            set_total(page, "999999999999999999999")
            page.wait_for_timeout(120)
            s = read_state(page)
            check("초대형 입력 · NaN 없음", ("NaN" in json.dumps(s, ensure_ascii=False)), False)
            check("초대형 입력 · 환급액 숫자", isinstance(s["refund"], int), True)
            print(f"   (초대형 입력 결과: 총 {s['total']}, 환급 {s['refund']}, 방식 {s['source']})")

            # --- 편도 모드 ---
            set_total(page, "80000")
            page.locator('.seg button', has_text="편도×횟수").click()
            page.wait_for_timeout(120)
            s = read_state(page)
            check("편도 전환 · 편도요금 2,000", page.locator('input[aria-label="편도 요금"]').input_value(), "2,000")
            check("편도 전환 · 횟수 40", page.locator('input[aria-label="월 이용 횟수"]').input_value(), "40")
            check("편도 전환 · 총액 라인", "80,000" in (s["tripLine"] or ""), True)
            compare(page, "편도 2,000×40", ref(mode="trip", fare=2000, count=40))
            # 편도 3,000 이상 자동 ON
            page.locator('input[aria-label="편도 요금"]').fill("4000")
            page.locator('input[aria-label="월 이용 횟수"]').fill("30")
            page.wait_for_timeout(100)
            check("편도 4,000 · 광역 토글 자동 ON",
                  page.locator('[aria-label="광역 3,000원 이상 포함"]').get_attribute("aria-checked"), "true")
            compare(page, "편도 4,000×30", ref(mode="trip", fare=4000, count=30))
            # 편도 3,000 미만 자동 OFF·비활성
            page.locator('input[aria-label="편도 요금"]').fill("1500")
            page.wait_for_timeout(100)
            check("편도 1,500 · 광역 토글 OFF",
                  page.locator('[aria-label="광역 3,000원 이상 포함"]').get_attribute("aria-checked"), "false")
            check("편도 1,500 · 광역 토글 비활성",
                  page.locator('[aria-label="광역 3,000원 이상 포함"]').is_disabled(), True)
            # 왕복 전환 반올림 손실 (SPEC: 79,999원·40회)
            page.locator('.seg button', has_text="총액").click()
            set_total(page, "79999")
            set_trips(page, 40, current=30)
            page.locator('.seg button', has_text="편도×횟수").click()
            page.wait_for_timeout(100)
            check("79,999 → 편도 2,000", page.locator('input[aria-label="편도 요금"]').input_value(), "2,000")
            page.locator('.seg button', has_text="총액").click()
            page.wait_for_timeout(100)
            check("다시 총액 80,000", page.locator('input[aria-label="월 교통비"]').input_value(), "80,000")
            # 편도 0회
            page.locator('.seg button', has_text="편도×횟수").click()
            page.locator('input[aria-label="월 이용 횟수"]').fill("0")
            page.locator('input[aria-label="편도 요금"]').fill("2000")
            page.wait_for_timeout(100)
            s = read_state(page)
            check("편도 0회 · 총액 0", s["refund"], 0)
            check("편도 0회 · NaN 없음", "NaN" in json.dumps(s, ensure_ascii=False), False)
            page.locator('.seg button', has_text="총액").click()
            page.wait_for_timeout(100)
            set_trips(page, 40, current=0)

            # --- 광역 토글 OFF면 고액 무시 ---
            set_basic(page, "수도권", "일반")
            set_total(page, "130000")
            compare(page, "수도권 130,000·광역 OFF", ref(total=130000))

            # --- 부산 비교 카드 노출/숨김 ---
            chip(page, "지역", "부산")
            page.wait_for_timeout(100)
            s = read_state(page)
            check("부산 · 비교 카드 노출", s["methodsHead"], ["모두의카드 세 방식", "부산 동백패스와 비교"])
            check("부산 · 요약에 모두의/동백", "모두의카드" in (s["summary"] or "") and "동백패스" in (s["summary"] or ""), True)
            chip(page, "지역", "수도권")
            page.wait_for_timeout(100)
            check("수도권 · 비교 카드 숨김", read_state(page)["methodsHead"], ["모두의카드 세 방식"])

            # --- 부산 경계: 45,000 이하 / 15회 미만 안내 ---
            chip(page, "지역", "부산")
            set_total(page, "30000")
            ok, s = compare(page, "부산·일반 30,000", ref(region="busan", total=30000))
            check("부산 30,000 · 동백 체크 없음", [r["on"] for r in s["busanRows"]], [False, False])
            chip(page, "지역", "수도권")
            set_trips(page, 40, current=40)
            set_total(page, "80000")

            # --- 15회 미만 + 부산 안내 문구 ---
            chip(page, "지역", "부산")
            set_total(page, "40000")
            set_trips(page, 10, current=40)
            s = read_state(page)
            check("부산·15회 미만 · 동백 조건 없음 안내",
                  any("동백패스는 횟수 조건이 없어요" in w for w in s["warns"]), True)
            set_trips(page, 40, current=10)
            chip(page, "지역", "수도권")
            set_total(page, "80000")

            # --- 스테퍼 경계 ---
            set_trips(page, 0, current=40)
            check("스테퍼 0 · 감소 비활성", page.locator('button[aria-label="이용 횟수 줄이기"]').is_disabled(), True)
            set_trips(page, 200, current=0)
            check("스테퍼 200 · 증가 비활성", page.locator('button[aria-label="이용 횟수 늘리기"]').is_disabled(), True)
            set_trips(page, 40, current=200)

            # --- 큰 금액에서 좁은 화면 레이아웃 ---
            set_total(page, "9007199254740991")
            for w in (320, 390):
                page.set_viewport_size({"width": w, "height": 900})
                page.wait_for_timeout(200)
                m = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
                check(f"초대형 금액 {w}px · 가로 스크롤 없음", m["sw"] <= m["iw"], True)
            page.set_viewport_size({"width": 390, "height": 844})
            set_total(page, "80000")

            # --- 복사 · 저장 · 최근 계산 ---
            open_page(page)
            show_result(page)
            set_total(page, "80000")
            page.locator('button', has_text="결과 복사").click()
            page.wait_for_timeout(400)
            s = read_state(page)
            print("   복사 status:", s["status"], "| manual:", bool(s["manual"]))
            check("복사 · 항목 1건 저장", len(s["history"]), 1)
            page.locator('button', has_text="이 계산 저장").click()
            page.wait_for_timeout(300)
            check("저장 버튼 · 2건", len(read_state(page)["history"]), 2)
            # 5건 제한
            for v in ["50000", "60000", "70000", "90000"]:
                set_total(page, v)
                page.locator('button', has_text="이 계산 저장").click()
                page.wait_for_timeout(220)
            s = read_state(page)
            check("최근 계산 5건 제한", len(s["history"]), 5)
            print("   최근 항목:", s["history"][0])
            # 항목 탭 → 복원
            page.locator('.history-item').nth(2).click()
            page.wait_for_timeout(200)
            restored = page.evaluate("() => ({total: document.querySelector('input[aria-label=\"월 교통비\"]').value, scrollY: window.scrollY})")
            print("   복원:", restored)
            check("기록 탭 · 입력 복원", restored["total"] != "", True)
            # 새로고침 유지
            open_page(page)
            s2 = read_state(page)
            print("   새로고침 후 기록:", len(s2["history"]), "| 상태:", s2["status"])
            check("일반 브라우저(비토스) · 기기 저장 불가 시 세션 유지 안내", len(s2["history"]), 0)

            # --- 알림 토글 ---
            before = read_state(page)["notify"]
            page.locator('[aria-label="혜택 알림 받기"]').click()
            page.wait_for_timeout(200)
            after = read_state(page)
            check("알림 토글 반전", (before, after["notify"]), ("true", "false"))
            check("비토스 브라우저 · 알림 저장 불가 안내", "이 화면에만" in (after["notifyStatus"] or ""), True)
            page.reload(wait_until="networkidle")
            page.wait_for_timeout(300)
            check("비토스 브라우저 · 새로고침 후 기본 ON(기기 저장 없음)", read_state(page)["notify"], "true")
            page.locator('[aria-label="혜택 알림 받기"]').click()
            page.wait_for_timeout(150)

            # --- 공유 ---
            show_result(page)
            page.locator('button', has_text="결과 공유").click()
            page.wait_for_timeout(500)
            s = read_state(page)
            print("   공유 status:", s["status"], "| manual:", (s["manual"] or "")[:40])
            check("공유 · 상태 문구 있음", bool(s["status"]), True)
            page.evaluate("() => navigator.clipboard.readText().catch(() => '')")
            clip = page.evaluate("() => navigator.clipboard.readText().catch(e => 'ERR:'+e)")
            if isinstance(clip, str) and clip.startswith("[2026 모두의카드 환급 계산]"):
                print("   클립보드:", clip.replace("\n", " / ")[:160])

            # --- 전체 삭제 ---
            s = read_state(page)
            if s["history"]:
                page.once("dialog", lambda d: d.accept())
                page.locator('button', has_text="전체 삭제").click()
                page.wait_for_timeout(400)
                s = read_state(page)
                check("전체 삭제", len(s["history"]), 0)
                check("전체 삭제 · 빈 상태 문구", page.locator(".empty").count(), 1)
            else:
                print("   (기록이 없어 삭제 단계 생략)")

            # --- 삭제 취소 ---
            set_total(page, "60000")
            page.locator('button', has_text="이 계산 저장").click()
            page.wait_for_timeout(250)
            page.once("dialog", lambda d: d.dismiss())
            page.locator('button', has_text="전체 삭제").click()
            page.wait_for_timeout(250)
            check("삭제 취소 · 기록 유지", len(read_state(page)["history"]), 1)

            # --- 접힘 UI · 뒤로가기 ---
            page.locator('details.formula summary').click()
            page.wait_for_timeout(120)
            check("계산식 펼침", page.locator("details.formula").evaluate("el => el.open"), True)
            page.locator('details.timeline summary').click()
            page.wait_for_timeout(120)
            check("타임라인 펼침", page.locator("details.timeline").evaluate("el => el.open"), True)
            page.go_back()
            page.wait_for_timeout(400)
            page.go_forward()
            page.wait_for_timeout(400)
            check("뒤로/앞으로 이동 · 앱 복귀", page.locator("h1").inner_text(), "모두의카드 계산기")

            # --- 좁은 화면 가로 스크롤 ---
            for w in (320, 360, 430, 636):
                page.set_viewport_size({"width": w, "height": 900})
                page.wait_for_timeout(200)
                m = page.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
                check(f"{w}px · 가로 스크롤 없음", m["sw"] <= m["iw"], True)

            # --- 토스 SDK 모의 호스트: 기기 저장·공유 실제 경로 ---
            values, shared, paths = {}, [], []

            def host(method, args):
                payload = args[0]
                if method == "getStorageItem":
                    return values.get(payload["key"])
                if method == "setStorageItem":
                    values[payload["key"]] = payload["value"]
                if method == "getTossShareLink":
                    paths.append(payload["url"])
                    return {"shareLink": "https://example.invalid/test-share"}
                if method == "share":
                    shared.append(payload["message"])
                return None

            ctx2 = browser.new_context(viewport={"width": 390, "height": 844})
            p2 = ctx2.new_page()
            ctx2.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
            errors2 = []
            p2.on("pageerror", lambda e: errors2.append(str(e)))
            p2.expose_function("mockHost", host)
            p2.add_init_script("""
                window.__appsInTossConstants = {operationalEnvironment: 'sandbox'};
                window.__bridgeMethods__ = ['getStorageItem','setStorageItem','getTossShareLink','share'];
                window.ReactNativeWebView = {async postMessage(raw) {
                    const {type,body,bridgeId} = JSON.parse(raw);
                    if (type !== 'bridge') return;
                    const data = await window.mockHost(body.method, body.args);
                    window.nativeEmitterMap[bridgeId].emit(body.method+'-'+body.eventId,data);
                }};
            """)
            p2.goto(BASE, wait_until="networkidle")
            p2.wait_for_timeout(300)
            p2.locator("button", has_text="예상 환급액 보기").click()
            p2.wait_for_timeout(300)

            def st():
                return p2.evaluate("""() => ({
                  history: [...document.querySelectorAll('.history-item')].length,
                  notify: document.querySelector('[aria-label=\"혜택 알림 받기\"]').getAttribute('aria-checked'),
                  status: (document.querySelector('.status')||{}).textContent,
                  total: document.querySelector('input[aria-label=\"월 교통비\"]').value,
                })""")

            amount2 = p2.locator('input[aria-label="월 교통비"]')
            for n in range(6):
                amount2.fill(str(80000 + n))
                p2.locator('button', has_text="이 계산 저장").click()
                p2.wait_for_timeout(180)
            check("모의 호스트 · 5건 보관", st()["history"], 5)
            check("모의 호스트 · 저장 키", sorted(values.keys()), ["moducard.history.v1"])
            p2.reload(wait_until="networkidle")
            p2.wait_for_timeout(300)
            check("모의 호스트 · 새로고침 후 5건", st()["history"], 5)
            p2.locator('[aria-label="혜택 알림 받기"]').click()
            p2.wait_for_timeout(200)
            check("모의 호스트 · 알림 저장 키", values.get("moducard.notify.v1"), "0")
            p2.reload(wait_until="networkidle")
            p2.wait_for_timeout(300)
            check("모의 호스트 · 알림 유지 OFF", st()["notify"], "false")
            p2.locator('.history-item').first.click()
            p2.wait_for_timeout(200)
            check("모의 호스트 · 기록 복원", st()["total"], "80,005")
            p2.locator("button", has_text="예상 환급액 보기").click()
            p2.wait_for_timeout(300)
            p2.locator('button', has_text="결과 공유").click()
            p2.wait_for_timeout(400)
            check("모의 호스트 · 공유 창", "공유 창을 열었어요" in (st()["status"] or ""), True)
            check("모의 호스트 · 딥링크", paths, ["intoss://modu-card-app"])
            check("모의 호스트 · 공유 문구", bool(shared) and shared[0].endswith("https://example.invalid/test-share"), True)
            p2.once("dialog", lambda d: d.dismiss())
            p2.locator('button', has_text="전체 삭제").click()
            p2.wait_for_timeout(250)
            check("모의 호스트 · 삭제 취소 유지", st()["history"], 5)
            p2.once("dialog", lambda d: d.accept())
            p2.locator('button', has_text="전체 삭제").click()
            p2.wait_for_timeout(350)
            check("모의 호스트 · 삭제 완료", st()["history"], 0)
            check("모의 호스트 · 저장소 비움", values.get("moducard.history.v1"), "[]")
            check("모의 호스트 · 페이지 오류 없음", errors2, [])
            ctx2.close()

            print("\n콘솔/페이지 오류:", errors if errors else "없음")
            browser.close()
    finally:
        srv.terminate()

    fails = [r for r in results if not r[0]]
    print(f"\n==== 총 {len(results)}개 검사 · 실패 {len(fails)} ====")
    for f in fails:
        print("FAIL:", f[1], "got", f[2], "want", f[3])
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(run())
