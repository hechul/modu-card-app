export const regions = { metro: '수도권', busan: '부산', local: '기타 지방권' };
export const targets = {
  general: ['일반', 200, 0],
  youth: ['청년', 300, 1],
  senior2: ['어르신·2자녀', 300, 1],
  family3: ['3자녀 이상', 500, 2],
  low: ['저소득', 533, 2],
} as const;
const thresholds = {
  metro: [
    [62000, 100000],
    [55000, 90000],
    [45000, 80000],
  ],
  local: [
    [55000, 95000],
    [50000, 85000],
    [40000, 75000],
  ],
};
export const labels = {
  basic: '기본형(정률)',
  normal: '정액 일반형',
  plus: '정액 플러스형',
  busanLinked: '동백패스+모두의카드',
  busanOnly: '동백패스',
  none: '환급 없음',
};
export interface Input {
  region: keyof typeof regions;
  target: keyof typeof targets;
  mode: 'total' | 'trip';
  total: number;
  trips: number;
  fare: number;
  count: number;
  high: number;
  highOn: boolean;
  offset: number;
  offsetOn: boolean;
  firstMonth: boolean;
}
export const initial: Input = {
  region: 'metro',
  target: 'general',
  mode: 'total',
  total: 80000,
  trips: 40,
  fare: 2000,
  count: 40,
  high: 0,
  highOn: false,
  offset: 0,
  offsetOn: false,
  firstMonth: false,
};
export function integer(value: number, max = Number.MAX_SAFE_INTEGER) {
  return Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0;
}
export function compute(input: Input) {
  const trip = input.mode === 'trip';
  const trips = integer(trip ? input.count : input.trips, 200);
  const fare = integer(input.fare);
  const total = integer(trip ? fare * trips : input.total);
  const rawHigh = trip ? (fare >= 3000 ? total : 0) : input.highOn ? integer(input.high) : 0;
  const rawOffset = input.offsetOn ? integer(input.offset) : 0;
  const high = Math.min(total, rawHigh);
  const offset = Math.min(total, rawOffset);
  const [, rate, group] = targets[input.target];
  const [normalLimit, plusLimit] = thresholds[input.region === 'metro' ? 'metro' : 'local'][group];
  const eligible = input.firstMonth || trips >= 15;
  const basic = eligible
    ? Number((BigInt(total) * BigInt(rate) + BigInt(offset) * 300n) / 1000n)
    : 0;
  const normal = eligible ? Math.max(0, total - high - normalLimit) : 0;
  const plus = eligible ? Math.max(0, total - plusLimit) : 0;
  const busanLinked = input.region === 'busan' ? Math.max(0, total - 45000) : 0;
  const busanOnly = Math.min(45000, busanLinked);
  const amounts = { basic, normal, plus, busanLinked, busanOnly };
  const refund = Math.max(...Object.values(amounts));
  const moduBest = Math.max(basic, normal, plus);
  const source: keyof typeof labels =
    (Object.keys(amounts) as (keyof typeof amounts)[]).find(
      (key) => refund > 0 && amounts[key] === refund,
    ) ?? 'none';
  return {
    total,
    trips,
    high,
    offset,
    eligible,
    rate,
    normalLimit,
    plusLimit,
    amounts,
    moduBest,
    refund,
    source,
    burden: total - refund,
    highClamped: rawHigh > total,
    offsetClamped: rawOffset > total,
  };
}
export function switchMode(input: Input, mode: Input['mode']): Input {
  if (input.mode === mode) return input;
  const { total, trips, high } = compute(input);
  if (mode === 'trip')
    return {
      ...input,
      mode,
      count: trips,
      fare: trips ? Math.round(total / trips / 100) * 100 : 0,
    };
  return { ...input, mode, total, trips, high, highOn: input.fare >= 3000 };
}
export const fmt = (value: number) => value.toLocaleString('ko-KR');
export type Result = ReturnType<typeof compute>;
export function copyText(input: Input, r: Result) {
  const a = r.amounts;
  return [
    '[2026 모두의카드 환급 계산]',
    regions[input.region] +
      ' · ' +
      targets[input.target][0] +
      ' · 월 ' +
      fmt(r.total) +
      '원 (' +
      r.trips +
      '회)',
    '가장 유리한 방법: ' + labels[r.source],
    '환급 ' + fmt(r.refund) + '원 / 실부담 ' + fmt(r.burden) + '원',
    '· 기본형 ' + fmt(a.basic) + '원',
    '· 정액 일반형 ' + fmt(a.normal) + '원',
    '· 정액 플러스형 ' + fmt(a.plus) + '원',
    ...(input.region === 'busan'
      ? [
          '· 동백패스만 ' + fmt(a.busanOnly) + '원',
          '· 동백패스+모두의카드 ' + fmt(a.busanLinked) + '원',
        ]
      : []),
    '※ 2026.12 기준 · 실제 금액은 모두의카드 앱에서 확인',
  ].join('\n');
}
