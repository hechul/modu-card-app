import test from 'node:test';
import assert from 'node:assert/strict';
import { compute, initial, switchMode, copyText } from '../src/calculator.ts';
import { snapshot, parseHistory, deliver, read, write } from '../src/services.ts';

// SPEC §10 in order: basic, normal, plus, Dongbaek alone, linked, source, refund, burden.
const cases = [
  [{}, [16000, 18000, 0, 0, 0, 'normal', 18000, 62000]],
  [{ total: 70000 }, [14000, 8000, 0, 0, 0, 'basic', 14000, 56000]],
  [{ total: 100000 }, [20000, 38000, 0, 0, 0, 'normal', 38000, 62000]],
  [
    { total: 130000, highOn: true, high: 50000 },
    [26000, 18000, 30000, 0, 0, 'plus', 30000, 100000],
  ],
  [{ target: 'youth' }, [24000, 25000, 0, 0, 0, 'normal', 25000, 55000]],
  [{ target: 'low' }, [42640, 35000, 0, 0, 0, 'basic', 42640, 37360]],
  [{ total: 40000, trips: 10 }, [0, 0, 0, 0, 0, 'none', 0, 40000]],
  [{ total: 40000, trips: 10, firstMonth: true }, [8000, 0, 0, 0, 0, 'basic', 8000, 32000]],
  [{ region: 'busan' }, [16000, 25000, 0, 35000, 35000, 'busanLinked', 35000, 45000]],
  [
    { region: 'busan', total: 100000 },
    [20000, 45000, 5000, 45000, 55000, 'busanLinked', 55000, 45000],
  ],
  [
    { region: 'busan', target: 'youth', total: 50000 },
    [15000, 0, 0, 5000, 5000, 'basic', 15000, 35000],
  ],
  [{ region: 'busan', trips: 10 }, [0, 0, 0, 35000, 35000, 'busanLinked', 35000, 45000]],
  [{ total: 77500 }, [15500, 15500, 0, 0, 0, 'basic', 15500, 62000]],
  [{ offsetOn: true, offset: 40000 }, [28000, 18000, 0, 0, 0, 'basic', 28000, 52000]],
  [{ total: 50000, highOn: true, high: 90000 }, [10000, 0, 0, 0, 0, 'basic', 10000, 40000]],
  [{ total: 0 }, [0, 0, 0, 0, 0, 'none', 0, 0]],
  [{ region: 'local', total: 120000 }, [24000, 65000, 25000, 0, 0, 'normal', 65000, 55000]],
];
for (const [i, [patch, expected]] of cases.entries()) {
  test('SPEC §10 #' + (i + 1), () => {
    const r = compute({ ...initial, ...patch });
    const { basic, normal, plus, busanOnly, busanLinked } = r.amounts;
    assert.deepEqual(
      [basic, normal, plus, busanOnly, busanLinked, r.source, r.refund, r.burden],
      expected,
    );
  });
}
test('rounding loss on conversion and zero journeys', () => {
  const trip = switchMode({ ...initial, total: 79999 }, 'trip');
  assert.equal(trip.fare, 2000);
  assert.equal(switchMode(trip, 'total').total, 80000);
  assert.equal(switchMode({ ...initial, trips: 0 }, 'trip').fare, 0);
});
test('fare boundary and high amount synchronization', () => {
  for (const [fare, high] of [
    [2999, 0],
    [3000, 120000],
  ]) {
    const trip = { ...initial, mode: 'trip', fare };
    const next = switchMode(trip, 'total');
    assert.equal(next.high, high);
    assert.deepEqual(compute(trip), compute(next));
  }
});
test('15th journey enables benefit; normal wins equal plus', () => {
  const input = { ...initial, total: 150000, highOn: true, high: 38000 };
  assert.equal(compute({ ...input, trips: 14 }).refund, 0);
  const r = compute({ ...input, trips: 15 });
  assert.equal(r.amounts.plus, r.amounts.normal);
  assert.equal(r.source, 'normal');
});
test('high and offset clamp before save and copy', () => {
  const input = { ...initial, total: 101, high: 300, offset: 300, highOn: true, offsetOn: true };
  const r = compute(input);
  assert.deepEqual([r.high, r.offset, r.highClamped, r.offsetClamped], [101, 101, true, true]);
  assert.equal(r.amounts.basic, 50);
  const record = snapshot(input, r, 1, '2026-12-10T00:00:00Z');
  assert.equal(record.offset, 101);
  assert.match(copyText(input, r), /환급 50원 \/ 실부담 51원/);
});
test('invalid and legacy history, five newest snapshots', () => {
  assert.deepEqual(parseHistory('bad json'), []);
  const record = snapshot(initial, compute(initial), 1, '2026-12-10T00:00:00Z');
  const rows = Array.from({ length: 7 }, (_, i) => ({
    ...record,
    id: 8 - i,
    highOn: undefined,
    offsetOn: undefined,
  }));
  const restored = parseHistory(
    JSON.stringify([null, { ...record, target: '__proto__' }, ...rows]),
  );
  assert.deepEqual(
    restored.map((r) => r.id),
    [8, 7, 6, 5, 4],
  );
  assert.equal(restored[0].highOn, false);
});
test('unavailable SDK storage is recoverable', async () => {
  const store = {
    getItem() {
      throw Error();
    },
    async setItem() {
      throw Error();
    },
  };
  assert.equal(await read(store, 'k'), null);
  assert.equal(await write(store, 'k', 'v'), false);
});
test('successful share skips copy', async () => {
  let calls = 0;
  assert.equal(
    await deliver(
      'text',
      async () => {},
      () => {
        calls++;
      },
      () => {
        calls++;
      },
    ),
    'shared',
  );
  assert.equal(calls, 0);
});
test('link failure falls back to clipboard', async () => {
  let copied;
  assert.equal(
    await deliver(
      'result',
      async () => {
        throw Error();
      },
      async (text) => {
        copied = text;
      },
      () => false,
    ),
    'copied',
  );
  assert.equal(copied, 'result');
});
test('clipboard rejection tries execCommand and then manual selection', async () => {
  for (const ok of [true, false]) {
    let calls = 0;
    const result = await deliver(
      'text',
      null,
      async () => {
        throw Error();
      },
      () => {
        calls++;
        return ok;
      },
    );
    assert.equal(calls, 1);
    assert.equal(result, ok ? 'copied' : 'manual');
  }
});
