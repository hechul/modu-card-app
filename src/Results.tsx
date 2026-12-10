import { fmt, labels, type Result } from './calculator';

export function Results({ r, busan }: { r: Result; busan: boolean }) {
  const a = r.amounts;
  const cardWinner = (['basic', 'normal', 'plus'] as const).find(
    (k) => r.moduBest > 0 && a[k] === r.moduBest,
  );
  function row(key: keyof typeof a, detail: string, active: boolean) {
    return (
      <div className={'method' + (active ? ' on' : '')}>
        <div className="m-left">
          <div className="m-name">
            {labels[key]}
            <span className="check">✓</span>
          </div>
          <div className="m-desc">{detail}</div>
        </div>
        <b className="m-amt">{fmt(a[key])}원</b>
      </div>
    );
  }
  return (
    <>
      <div className="summary" aria-live="polite">
        <div className="summary-top">
          <span>이번 달 예상 환급액</span>
          <b className="winner-pill">{labels[r.source]}</b>
        </div>
        <div className="refund">
          <b>{fmt(r.refund)}</b>
          <span>원</span>
        </div>
        <div className="summary-sub">
          월 {fmt(r.total)}원 기준{' '}
          {busan && (
            <>
              · 모두의카드 {fmt(r.moduBest)}원 / 동백패스 {fmt(a.busanLinked)}원
            </>
          )}
        </div>
        <div className="summary-line" />
        <div className="burden">
          <span>예상 실부담</span>
          <b>{fmt(r.burden)}원</b>
        </div>
      </div>
      {!r.eligible && (
        <p className="warn">
          월 15회 미만으로 모두의카드 예상 환급액은 0원이에요. 가입 첫 달은 예외예요.{' '}
          {busan && '동백패스는 횟수 조건이 없어요.'}
        </p>
      )}
      {r.highClamped && <p className="warn">3,000원 이상 이용액을 월 교통비까지로 계산했어요.</p>}
      {r.offsetClamped && <p className="warn">시차시간대 이용액을 월 교통비까지로 계산했어요.</p>}
      <div className="methods">
        <div className="methods-head">
          <h3>모두의카드 세 방식</h3>
        </div>
        {row(
          'basic',
          r.rate / 10 + '%' + (r.offset ? ' + 시차시간대 30%p' : ''),
          cardWinner === 'basic',
        )}
        {row(
          'normal',
          fmt(r.total - r.high) + '원 − 기준 ' + fmt(r.normalLimit) + '원',
          cardWinner === 'normal',
        )}
        {row('plus', fmt(r.total) + '원 − 기준 ' + fmt(r.plusLimit) + '원', cardWinner === 'plus')}
      </div>
      {busan && (
        <div className="methods busan-card">
          <div className="methods-head">
            <h3>부산 동백패스와 비교</h3>
          </div>
          {row('busanOnly', '45,000원 초과분 · 최대 45,000원', false)}
          {row('busanLinked', '45,000원 초과분 · 상한 없음', a.busanLinked > 0)}
          <p className="note">
            두 제도에 모두 가입한 경우의 연계 예상액이에요. 부산 관내 교통 기준이며 2000번·타지역 등록 버스는 제외해요. 연계 환급금 중 1만원까지
            동백전, 나머지는 계좌로 받는 조건으로 계산해요.
          </p>
        </div>
      )}
    </>
  );
}
