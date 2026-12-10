import { compute, fmt, integer, regions, switchMode, targets, type Input } from './calculator';

export function Toggle({
  label,
  detail,
  on,
  disabled,
  change,
}: {
  label: string;
  detail: string;
  on: boolean;
  disabled?: boolean;
  change: () => void;
}) {
  return (
    <div className="switch-row">
      <div className="txt">
        <b>{label}</b>
        <small>{detail}</small>
      </div>
      <button
        className="switch"
        role="switch"
        aria-label={label}
        aria-checked={on}
        disabled={disabled}
        onClick={change}
      />
    </div>
  );
}
function Amount({
  label,
  value,
  set,
  unit = '원',
  max = Number.MAX_SAFE_INTEGER,
  small = false,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  unit?: string;
  max?: number;
  small?: boolean;
}) {
  return (
    <label className="field-label">
      {label}
      <span className={'amount' + (small ? ' small' : '')}>
        <input
          inputMode="numeric"
          aria-label={label}
          value={fmt(value)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set(integer(Number(e.target.value.replace(/[^0-9]/g, '')), max))}
        />
        <span>{unit}</span>
      </span>
    </label>
  );
}
const presets = [50000, 80000, 100000, 120000];
export function Inputs({ input, set }: { input: Input; set: (input: Input) => void }) {
  const update = (values: Partial<Input>) => set({ ...input, ...values });
  const trip = input.mode === 'trip';
  const trips = trip ? input.count : input.trips;
  const total = compute(input).total;
  const extra = input.highOn || input.offsetOn || input.firstMonth || trips < 15;
  return (
    <>
      <section className="card amount-card">
        <div className="card-head">
          <h2>이번 달 교통비</h2>
          <div className="seg" role="group" aria-label="입력 방식">
            <button aria-pressed={!trip} onClick={() => set(switchMode(input, 'total'))}>
              총액
            </button>
            <button aria-pressed={trip} onClick={() => set(switchMode(input, 'trip'))}>
              편도×횟수
            </button>
          </div>
        </div>
        {trip ? (
          <>
            <div className="grid2">
              <Amount label="편도 요금" value={input.fare} set={(fare) => update({ fare })} />
              <Amount
                label="월 이용 횟수"
                unit="회"
                max={200}
                value={input.count}
                set={(count) => update({ count })}
              />
            </div>
            <p className="calc-line">
              {fmt(input.fare)}원 × {input.count}회 = <b>{fmt(total)}원</b>
            </p>
          </>
        ) : (
          <>
            <div className="amount big">
              <input
                inputMode="numeric"
                aria-label="월 교통비"
                value={fmt(input.total)}
                onFocus={(e) => e.target.select()}
                onChange={(e) =>
                  update({ total: integer(Number(e.target.value.replace(/[^0-9]/g, ''))) })
                }
              />
              <span>원</span>
            </div>
            <div className="presets" role="group" aria-label="빠른 금액">
              {presets.map((n) => (
                <button
                  className="preset"
                  key={n}
                  aria-pressed={input.total === n}
                  onClick={() => update({ total: n })}
                >
                  {n / 10000}만
                </button>
              ))}
            </div>
          </>
        )}
      </section>
      <section className="card cond-card">
        <div className="chip-row">
          <span className="chip-label">지역</span>
          <div className="chips" role="group" aria-label="지역">
            {(Object.keys(regions) as Input['region'][]).map((region) => (
              <button
                className="chip"
                key={region}
                aria-pressed={region === input.region}
                onClick={() => update({ region })}
              >
                {regions[region]}
              </button>
            ))}
          </div>
        </div>
        <div className="chip-row">
          <span className="chip-label">대상</span>
          <div className="chips" role="group" aria-label="대상">
            {(Object.keys(targets) as Input['target'][]).map((target) => (
              <button
                className="chip"
                key={target}
                aria-pressed={target === input.target}
                onClick={() => update({ target })}
              >
                {targets[target][0]}
              </button>
            ))}
          </div>
        </div>
      </section>
      <details className="card more">
        <summary>
          <span>
            상세 조건
            {extra && <i className="more-dot" aria-hidden="true" />}
          </span>
          <span className="more-meta">월 {trips}회</span>
        </summary>
        <div className="more-body">
          {trip ? (
            <p className="hint">편도 요금과 횟수는 위에서 입력해요.</p>
          ) : (
            <div className="stepper-row">
              <span className="stepper-label">월 이용 횟수</span>
              <div className="stepper">
                <button
                  aria-label="이용 횟수 줄이기"
                  disabled={!input.trips}
                  onClick={() => update({ trips: input.trips - 1 })}
                >
                  −
                </button>
                <output>{input.trips}회</output>
                <button
                  aria-label="이용 횟수 늘리기"
                  disabled={input.trips >= 200}
                  onClick={() => update({ trips: input.trips + 1 })}
                >
                  +
                </button>
              </div>
            </div>
          )}
          <Toggle
            label="광역 3,000원 이상 포함"
            detail={
              trip ? '편도 요금으로 자동 선택해요.' : '환승을 포함해 1회 3,000원 이상인 통행이에요.'
            }
            on={trip ? input.fare >= 3000 : input.highOn}
            disabled={trip}
            change={() => update({ highOn: !input.highOn })}
          />
          {!trip && input.highOn && (
            <div className="subfield">
              <Amount
                small
                label="3,000원 이상 이용액"
                value={input.high}
                set={(high) => update({ high })}
              />
            </div>
          )}
          <Toggle
            label="시차출근 30%p"
            detail="05:30~06:30 · 09~10시 · 16~17시 · 19~20시"
            on={input.offsetOn}
            change={() => update({ offsetOn: !input.offsetOn })}
          />
          {input.offsetOn && (
            <div className="subfield">
              <Amount
                small
                label="시차시간대 이용액"
                value={input.offset}
                set={(offset) => update({ offset })}
              />
            </div>
          )}
          <Toggle
            label="15회 미만·첫 달"
            detail="가입 첫 달은 15회 조건을 면제해 계산해요."
            on={input.firstMonth}
            change={() => update({ firstMonth: !input.firstMonth })}
          />
        </div>
      </details>
    </>
  );
}
