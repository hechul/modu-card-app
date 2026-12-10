import { useEffect, useRef, useState } from 'react';
import { Storage, Share, getTossShareLink } from '@apps-in-toss/web-framework';
import { displayName } from '../apps-in-toss.config';
import {
  initial,
  compute,
  copyText,
  fmt,
  regions,
  targets,
  labels,
  type Input,
} from './calculator';
import {
  deliver,
  historyKey,
  notifyKey,
  parseHistory,
  read,
  snapshot,
  write,
  type Entry,
} from './services';
import { Inputs, Toggle } from './Inputs';
import { Results } from './Results';

function legacyCopy(text: string) {
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  try {
    field.select();
    return document.execCommand('copy');
  } finally {
    field.remove();
  }
}
export function App() {
  const [input, setInput] = useState(initial);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [notify, setNotify] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [notifyStatus, setNotifyStatus] = useState('');
  const [manual, setManual] = useState('');
  const [view, setView] = useState(0);
  const manualField = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const r = compute(input);

  useEffect(() => {
    Promise.all([read(Storage, historyKey), read(Storage, notifyKey)]).then(
      ([history, setting]) => {
        setEntries(parseHistory(history));
        setNotify(setting !== '0');
        setReady(true);
      },
    );
  }, []);
  useEffect(() => {
    if (manual) manualField.current?.select();
  }, [manual]);
  useEffect(() => {
    if (view > 0) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [view]);

  function change(next: Input) {
    setInput(next);
    setStatus('');
    setManual('');
  }
  async function save() {
    const item = snapshot(input, r, crypto.randomUUID(), new Date().toISOString());
    const next = [item, ...entries].slice(0, 5);
    setEntries(next);
    return (await write(Storage, historyKey, JSON.stringify(next)))
      ? '최근 계산에 저장했어요.'
      : '이 화면에서만 최근 계산을 유지해요.';
  }
  async function action(kind: 'save' | 'copy' | 'share') {
    setBusy(true);
    setManual('');
    try {
      if (kind === 'save') {
        setStatus(await save());
        return;
      }
      const text = copyText(input, r);
      const send = async () => {
        const link = await getTossShareLink('intoss://modu-card-app');
        await Share.sendMessage({ message: text + '\n' + link });
      };
      const result = await deliver(
        text,
        kind === 'share' ? send : null,
        (value) => navigator.clipboard.writeText(value),
        legacyCopy,
      );
      if (result === 'shared') {
        setStatus('공유 창을 열었어요.');
        return;
      }
      if (result === 'manual') setManual(text);
      const message =
        result === 'manual' ? '아래 문구를 선택해 복사해 주세요.' : '결과를 복사했어요.';
      setStatus(message + ' ' + (await save()));
    } finally {
      setBusy(false);
    }
  }
  async function clearHistory() {
    if (!window.confirm('최근 계산을 모두 삭제할까요?')) return;
    setBusy(true);
    const saved = await write(Storage, historyKey, '[]');
    setEntries([]);
    setStatus(
      saved
        ? '최근 계산을 삭제했어요.'
        : '이 화면의 최근 계산을 지웠어요. 기기 저장소 삭제는 확인할 수 없어요.',
    );
    setBusy(false);
  }
  async function toggleNotify() {
    setBusy(true);
    setNotify(!notify);
    const saved = await write(Storage, notifyKey, notify ? '0' : '1');
    setNotifyStatus(saved ? '알림 설정을 저장했어요.' : '알림 설정은 이 화면에만 반영했어요.');
    setBusy(false);
  }
  const disabled = !ready || busy;
  return (
    <main className="app">
      <header className="hero">
        <h1>{displayName}</h1>
        <span className="badge">
          <span className="dot" />
          2026.12 기준
        </span>
      </header>
      <Inputs input={input} set={change} />
      <button className="btn primary cta" onClick={() => setView((v) => v + 1)}>
        예상 환급액 보기
      </button>
      {view > 0 && (
        <section className="result" aria-label="계산 결과" ref={resultRef} id="result">
        <Results r={r} busan={input.region === 'busan'} />
        <div className="actions">
          <button className="btn primary" disabled={disabled} onClick={() => action('copy')}>
            결과 복사
          </button>
          <button className="btn ghost" disabled={disabled} onClick={() => action('share')}>
            결과 공유
          </button>
          <button className="btn ghost" disabled={disabled} onClick={() => action('save')}>
            이 계산 저장
          </button>
        </div>
        <p className="status" role="status">
          {status}
        </p>
        {manual && (
          <textarea
            className="manual"
            aria-label="직접 복사할 결과"
            ref={manualField}
            readOnly
            value={manual}
            onFocus={(e) => e.target.select()}
          />
        )}
        <details className="formula">
          <summary>이렇게 계산했어요</summary>
          <div className="formula-body">
            <p>
              <b>기본형</b> 월 이용액 × 환급률 + 시차시간대 이용액 × 30%
            </p>
            <p>
              <b>정액 일반형</b> 3,000원 미만 통행 이용액 − 일반형 기준금액
            </p>
            <p>
              <b>정액 플러스형</b> 월 이용액 − 플러스형 기준금액
            </p>
            <p>환승을 포함한 이동을 1회로 세요. 세 방식 중 가장 큰 금액을 선택해요.</p>
          </div>
        </details>
      </section>
      )}
      <section className="history">
        <div className="history-head">
          <h2>최근 계산</h2>
          {entries.length > 0 && (
            <button disabled={disabled} onClick={clearHistory}>
              전체 삭제
            </button>
          )}
        </div>
        {entries.length === 0 ? (
          <p className="empty">아직 저장한 계산이 없어요.</p>
        ) : (
          <ul className="history-list">
            {entries.map((e) => (
              <li key={e.id}>
                <button
                  className="history-item"
                  onClick={() => {
                    change(e);
                    window.scrollTo(0, 0);
                  }}
                >
                  <span className="h-top">
                    {regions[e.region]} · {targets[e.target][0]}{' '}
                    <time>{new Date(e.ts).toLocaleString('ko-KR')}</time>
                  </span>
                  <span className="h-main">
                    {fmt(e.total)}원 → <b className="h-refund">{fmt(e.refund)}원</b>
                  </span>
                  <span className="h-sub">
                    {labels[e.source]} · 실부담 {fmt(e.burden)}원
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <details className="card timeline">
        <summary>2026년에 뭐가 바뀌었어요?</summary>
        <ul>
          <li>
            <b>1월</b>정액형 신설, 월 60회·20만원 한도 폐지
          </li>
          <li>
            <b>4월</b>부산 동백패스 연계 개선
          </li>
          <li>
            <b>8월 12일</b>K-패스에서 모두의카드로 명칭 변경
          </li>
          <li>
            <b>9월 1일</b>기후동행패스 출시
          </li>
          <li>
            <b>10월</b>정액형 기준금액 원상 복구
          </li>
          <li>
            <b>12월 31일</b>시차시간대 30%p 가산 한시 적용 종료 예정
          </li>
        </ul>
      </details>
      <section className="card notify">
        <Toggle
          label="혜택 알림 받기"
          detail="지금은 설정만 기기에 저장돼요. 언제든 끌 수 있어요."
          on={notify}
          disabled={disabled}
          change={toggleNotify}
        />
        <p className="status notify-status" role="status">
          {notifyStatus}
        </p>
      </section>
      <footer className="foot">
        <p className="disclaimer">
          정부·지자체 공식 앱이 아닌 참고용 계산기예요. 실제 환급액은 모두의카드 앱 MY와 카드사 정산
          내역에서 확인하세요.
        </p>
      </footer>
    </main>
  );
}
