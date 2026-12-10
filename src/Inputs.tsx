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
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  unit?: string;
  max?: number;
}) {
  return (
    <label className="field-label">
      {label}
      <span className="amount">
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
const regionHints = {
  metro:
    '서울·경기·인천 기준이에요. 가평·연천·강화·옹진은 우대지원지역으로 실제 기준액이 더 낮아요.',
  busan: '부산 관내 교통비를 입력하면 동백패스와 비교해요.',
  local: '일반 지방권 기준이에요. 군 지역은 기준액이 더 낮을 수 있어요.',
};
export function Inputs({ input, set }: { input: Input; set: (input: Input) => void }) {
  const update = (values: Partial<Input>) => set({ ...input, ...values });
  const trip = input.mode === 'trip';
  const targetHints = {
    general: '만 35~64세',
    youth:
      input.region === 'metro'
        ? '만 19~39세 · 경기 고양시 35~39세는 일반 선택'
        : '만 19~34세 · 울산·경남·전남광주 자치구는 39세까지',
    senior2: '만 65세 이상 또는 미성년 자녀 2명의 부모',
    family3: '미성년 자녀 3명 이상 부모',
    low: '기초생활수급자·차상위계층',
  };
  return (
    <>
      <section className="card">
        <div className="card-head">
          <span className="step">01</span>
          <h2>내 조건</h2>
        </div>
        <div className="field">
          <label>지역</label>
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
          <p className="hint">{regionHints[input.region]}</p>
        </div>
        <div className="field">
          <label>대상</label>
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
          <p className="hint">
            {targetHints[input.target]} · 기본 {targets[input.target][1] / 10}%
          </p>
        </div>
      </section>
      <section className="card">
        <div className="card-head">
          <span className="step">02</span>
          <h2>이번 달 대중교통</h2>
        </div>
        <div className="seg">
          <button aria-pressed={!trip} onClick={() => set(switchMode(input, 'total'))}>
            총액으로
          </button>
          <button aria-pressed={trip} onClick={() => set(switchMode(input, 'trip'))}>
            편도 요금 × 횟수
          </button>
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
              {fmt(input.fare)}원 × {input.count}회 = <b>{fmt(compute(input).total)}원</b>
            </p>
            <p className="hint">총액에서 전환할 때 편도 요금은 100원 단위로 반올림해요.</p>
          </>
        ) : (
          <>
            <Amount label="월 교통비" value={input.total} set={(total) => update({ total })} />
            <div className="presets">
              {[5, 8, 12].map((n) => (
                <button className="preset" key={n} onClick={() => update({ total: n * 10000 })}>
                  {n}만
                </button>
              ))}
            </div>
            <p className="hint">시외·고속버스, KTX·SRT 이용액은 제외해 주세요.</p>
            <p className="field-label">월 이용 횟수</p>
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
          </>
        )}
        <Toggle
          label="광역버스·GTX 탔어요"
          detail={
            trip ? '편도 요금으로 자동 선택해요.' : '환승을 포함해 1회 3,000원 이상인 통행이에요.'
          }
          on={trip ? input.fare >= 3000 : input.highOn}
          disabled={trip}
          change={() => update({ highOn: !input.highOn })}
        />
        {!trip && input.highOn && (
          <Amount label="3,000원 이상 이용액" value={input.high} set={(high) => update({ high })} />
        )}
        <details className="more">
          <summary>더 정확하게 (선택)</summary>
          <Toggle
            label="출퇴근 시차시간대 이용"
            detail="05:30~06:30 · 09~10시 · 16~17시 · 19~20시"
            on={input.offsetOn}
            change={() => update({ offsetOn: !input.offsetOn })}
          />
          {input.offsetOn && (
            <Amount
              label="시차시간대 이용액"
              value={input.offset}
              set={(offset) => update({ offset })}
            />
          )}
          <Toggle
            label="이번 달이 가입 첫 달"
            detail="월 15회 조건을 면제해 계산해요."
            on={input.firstMonth}
            change={() => update({ firstMonth: !input.firstMonth })}
          />
        </details>
      </section>
    </>
  );
}
