import os
from playwright.sync_api import sync_playwright, expect
SYSTEM_CHROMIUM = '/usr/bin/chromium'
with sync_playwright() as p:
    # 로컬 시스템 Chromium이 있으면 그것을, 없으면 Playwright 기본 Chromium을 쓴다.
    browser = (
        p.chromium.launch(executable_path=SYSTEM_CHROMIUM, args=['--no-sandbox', '--disable-dev-shm-usage'])
        if os.path.exists(SYSTEM_CHROMIUM)
        else p.chromium.launch()
    )
    for width in [320,390,430]:
        page=browser.new_page(viewport={'width':width,'height':844})
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('test denied')}}}); document.execCommand=()=>false;""")
        page.goto('http://127.0.0.1:4176/',wait_until='domcontentloaded',timeout=15000)
        expect(page.get_by_role('heading',name='모두의카드 계산기')).to_be_visible()
        page.get_by_role('button',name='예상 환급액 보기').click()
        def result(n,b):
            expect(page.locator('.refund b')).to_have_text(n)
            expect(page.locator('.burden b')).to_have_text(b+'원')
        result('18,000','62,000')
        page.get_by_role('button',name='저소득',exact=True).click()
        result('42,640','37,360')
        page.get_by_role('button',name='일반',exact=True).click()
        page.get_by_role('button',name='부산',exact=True).click()
        page.get_by_label('월 교통비',exact=True).fill('100000')
        result('55,000','45,000')
        page.get_by_role('button',name='결과 공유').click()
        manual=page.get_by_label('직접 복사할 결과')
        expect(manual).to_be_visible()
        assert '환급 55,000원 / 실부담 45,000원' in manual.input_value()
        page.get_by_role('button',name='기타 지방권').click()
        page.get_by_role('button',name='12만').click()
        result('65,000','55,000')
        page.locator('.history-item').first.click()
        result('55,000','45,000')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        print(f'PASS {width}px: entry, four estimates, manual share fallback, session history restore, no horizontal overflow',flush=True)
        page.close()
    # Exercise the bundled SDK against an in-memory native host double.
    page = browser.new_page(viewport={"width": 390, "height": 844})
    values = {}
    shared = []
    paths = []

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

    page.expose_function("mockHost", host)
    page.add_init_script("""
        window.__appsInTossConstants = {operationalEnvironment: 'sandbox'};
        window.__bridgeMethods__ = ['getStorageItem','setStorageItem','getTossShareLink','share'];
        window.ReactNativeWebView = {async postMessage(raw) {
            const {type,body,bridgeId} = JSON.parse(raw);
            if (type !== 'bridge') return;
            const data = await window.mockHost(body.method, body.args);
            window.nativeEmitterMap[bridgeId].emit(body.method+'-'+body.eventId,data);
        }};
    """)
    page.goto('http://127.0.0.1:4176/')
    page.get_by_role('button',name='예상 환급액 보기').click()
    amount = page.get_by_label('월 교통비', exact=True)
    for n in range(6):
        amount.fill(str(80000 + n))
        page.get_by_role('button', name='이 계산 저장').click()
    expect(page.locator('.history-item')).to_have_count(5)
    toggle = page.get_by_role('switch', name='혜택 알림 받기')
    expect(toggle).to_be_checked()
    toggle.click()
    expect(page.get_by_role('status').filter(has_text='알림 설정을 저장했어요.')).to_be_visible()
    page.reload()
    page.get_by_role('button',name='예상 환급액 보기').click()
    expect(toggle).not_to_be_checked()
    expect(page.locator('.history-item')).to_have_count(5)
    page.locator('.history-item').first.click()
    expect(amount).to_have_value('80,005')
    page.get_by_role('button', name='결과 공유').click()
    expect(page.get_by_text('공유 창을 열었어요.')).to_be_visible()
    assert paths == ['intoss://modu-card-app']
    assert len(shared) == 1 and shared[0].endswith('https://example.invalid/test-share')
    page.once('dialog', lambda d: d.dismiss())
    page.get_by_role('button', name='전체 삭제').click()
    expect(page.locator('.history-item')).to_have_count(5)
    page.once('dialog', lambda d: d.accept())
    page.get_by_role('button', name='전체 삭제').click()
    expect(page.locator('.history-item')).to_have_count(0)
    assert values['moducard.history.v1'] == '[]' and values['moducard.notify.v1'] == '0'
    print('PASS mocked SDK host: five-item retention, reload, notify, share payload, confirmed clear')
    browser.close()
