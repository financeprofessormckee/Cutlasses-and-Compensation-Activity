'use strict';

// Model tests for the compliance engine in app.js. Node only, no dependencies.
// Run with: node tests/model-tests.cjs
//
// Expected values are worked out by hand from the rules in the README
// (pool of 100,000 GP; top-heavy above 60%; 3,000 GP Swabs minimum paid from
// the Captain's share; failure at 70% or more after the minimum; 10% penalty
// on the cash-out; 1,000 GP fee on the rollover), not copied from app.js.

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { test } = require('node:test');
const M = require('../app.js');

// Hand-worked outcome of every formula on the base scenario.
// gross: pool x share. final: after the Swabs minimum, paid by the Captain.
const EXPECTED = {
  prorata: {
    gross: { captain: 40000, mate: 20000, swabs: 20000, deckhands: 20000 },
    final: { captain: 40000, mate: 20000, swabs: 20000, deckhands: 20000 },
    hcePctGross: 0.60, hcePctFinal: 0.60, adjustment: 0, status: 'safe',
    tortuga: 36000, bury: 39000,
  },
  disparity: {
    gross: { captain: 50000, mate: 14000, swabs: 2000, deckhands: 34000 },
    final: { captain: 49000, mate: 14000, swabs: 3000, deckhands: 34000 },
    hcePctGross: 0.64, hcePctFinal: 0.63, adjustment: 1000, status: 'top-heavy',
    tortuga: 44100, bury: 48000,
  },
  ageweight: {
    gross: { captain: 58000, mate: 10000, swabs: 12000, deckhands: 20000 },
    final: { captain: 58000, mate: 10000, swabs: 12000, deckhands: 20000 },
    hcePctGross: 0.68, hcePctFinal: 0.68, adjustment: 0, status: 'top-heavy',
    tortuga: 52200, bury: 57000,
  },
  officers: {
    gross: { captain: 60000, mate: 12000, swabs: 1000, deckhands: 27000 },
    final: { captain: 58000, mate: 12000, swabs: 3000, deckhands: 27000 },
    hcePctGross: 0.72, hcePctFinal: 0.70, adjustment: 2000, status: 'mutiny',
    tortuga: 0, bury: 0,
  },
};

const sum = (alloc) => Object.values(alloc).reduce((a, b) => a + b, 0);
const close = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message}: ${actual} vs ${expected}`);

test('the four formulas offered are exactly the ones worked out here', () => {
  assert.deepEqual(Object.keys(M.FORMULAS).sort(), Object.keys(EXPECTED).sort());
  assert.deepEqual(Object.keys(M.DISTRIBUTIONS).sort(), ['bury', 'tortuga']);
});

test('only the Captain and First Mate count as highly compensated', () => {
  const hce = Object.keys(M.CREW).filter((key) => M.CREW[key].hce).sort();
  assert.deepEqual(hce, ['captain', 'mate']);
});

test('every formula divides the whole 100,000 GP pool, before and after the minimum', () => {
  for (const key of Object.keys(EXPECTED)) {
    const a = M.computeAllocation(key);
    assert.equal(sum(a.gross), 100000, `${key} gross`);
    assert.equal(sum(a.finalAlloc), 100000, `${key} final`);
  }
});

test('gross and final allocations match the hand-worked splits', () => {
  for (const [key, e] of Object.entries(EXPECTED)) {
    const a = M.computeAllocation(key);
    assert.deepEqual(a.gross, e.gross, `${key} gross`);
    assert.deepEqual(a.finalAlloc, e.final, `${key} final`);
    close(a.hcePctGross, e.hcePctGross, `${key} HCE share before the minimum`);
    close(a.hcePctFinal, e.hcePctFinal, `${key} HCE share after the minimum`);
  }
});

test('top-heavy applies only strictly above 60%: Pro-Rata at exactly 60% is clear', () => {
  const at = M.evaluateTopHeavy(EXPECTED.prorata.gross);
  assert.equal(at.hceGross, 60000);
  assert.equal(at.topHeavy, false);
  const justAbove = M.evaluateTopHeavy({ captain: 40001, mate: 20000, swabs: 19999, deckhands: 20000 });
  assert.equal(justAbove.topHeavy, true);
  for (const key of ['disparity', 'ageweight', 'officers']) {
    assert.equal(M.computeAllocation(key).topHeavy, true, key);
  }
});

test('a top-heavy plan tops the Swabs up to 3,000 GP out of the Captain\'s share', () => {
  for (const key of ['disparity', 'officers']) {
    const e = EXPECTED[key];
    const a = M.computeAllocation(key);
    assert.equal(a.topHeavyAdjustment, 3000 - e.gross.swabs, key);
    assert.equal(a.minimumApplied, true, key);
    assert.equal(a.finalAlloc.swabs, 3000, key);
    assert.equal(a.finalAlloc.captain, e.gross.captain - a.topHeavyAdjustment, key);
    // Nobody else's share moves.
    assert.equal(a.finalAlloc.mate, e.gross.mate, key);
    assert.equal(a.finalAlloc.deckhands, e.gross.deckhands, key);
  }
});

test('the minimum moves no gold when the Swabs already have 3,000 GP or more', () => {
  const a = M.computeAllocation('ageweight');
  assert.equal(a.topHeavy, true);
  assert.equal(a.topHeavyAdjustment, 0);
  assert.equal(a.minimumApplied, false);
  // Exactly at the minimum is enough.
  const atMinimum = { captain: 60000, mate: 12000, swabs: 3000, deckhands: 25000 };
  const m = M.applyMinimumContribution(atMinimum, { topHeavy: true });
  assert.equal(m.topHeavyAdjustment, 0);
  assert.deepEqual(m.finalAlloc, atMinimum);
});

test('the minimum is never applied to a plan that is not top-heavy', () => {
  const lowSwabs = { captain: 40000, mate: 15000, swabs: 500, deckhands: 44500 };
  assert.equal(M.evaluateTopHeavy(lowSwabs).topHeavy, false);
  const m = M.applyMinimumContribution(lowSwabs, { topHeavy: false });
  assert.equal(m.topHeavyAdjustment, 0);
  assert.deepEqual(m.finalAlloc, lowSwabs);
});

test('the minimum is a fixed 3,000 GP, not a share of the pool', () => {
  // Doubling the pool doubles the Swabs' 2% under Permitted Disparity to 4,000 GP,
  // which already clears the minimum, so nothing is transferred.
  const scenario = { ...M.BASE_SCENARIO, pool: 200000 };
  const a = M.computeAllocation('disparity', scenario);
  assert.equal(a.gross.swabs, 4000);
  assert.equal(a.topHeavy, true);
  assert.equal(a.topHeavyAdjustment, 0);
  // Officers' Premium gives the Swabs 2,000 GP of a 200,000 pool: 1,000 GP short.
  assert.equal(M.computeAllocation('officers', scenario).topHeavyAdjustment, 1000);
});

test('the plan fails at 70% or more after the minimum: Officers\' Premium lands exactly on 70%', () => {
  const a = M.computeAllocation('officers');
  assert.equal(a.hceFinal, 70000);
  assert.equal(a.mutiny, true);
  assert.equal(M.evaluateNondiscrimination({ captain: 57999, mate: 12000, swabs: 3001, deckhands: 27000 }).mutiny, false);
  for (const key of ['prorata', 'disparity', 'ageweight']) {
    assert.equal(M.computeAllocation(key).mutiny, false, key);
  }
});

test('the failure test uses the share after the minimum, not before', () => {
  // Gross 72% would fail; it is the 70% left after the 2,000 GP transfer that decides.
  const scenario = { ...M.BASE_SCENARIO, mutinyThreshold: 0.71 };
  const a = M.computeAllocation('officers', scenario);
  close(a.hcePctGross, 0.72, 'gross share');
  assert.equal(a.mutiny, false);
});

test('each formula ends in the hand-worked audit status', () => {
  for (const [key, e] of Object.entries(EXPECTED)) {
    for (const dist of ['tortuga', 'bury']) {
      assert.equal(M.evaluatePlan(key, dist).status, e.status, `${key} + ${dist}`);
    }
  }
});

test('the cash-out loses 10% to the early-withdrawal penalty', () => {
  for (const [key, e] of Object.entries(EXPECTED)) {
    if (e.status === 'mutiny') continue;
    const d = M.evaluatePlan(key, 'tortuga').distribution;
    assert.equal(d.gross, e.final.captain, key);
    close(d.deduction, e.final.captain / 10, `${key} penalty`);
    close(d.net, e.tortuga, `${key} net`);
  }
});

test('the rollover costs a flat 1,000 GP fee and keeps more than the cash-out', () => {
  for (const [key, e] of Object.entries(EXPECTED)) {
    if (e.status === 'mutiny') continue;
    const cash = M.evaluatePlan(key, 'tortuga').distribution;
    const roll = M.evaluatePlan(key, 'bury').distribution;
    assert.equal(roll.deduction, 1000, key);
    assert.equal(roll.net, e.bury, key);
    assert.ok(roll.net > cash.net, `${key}: rollover should beat cash-out`);
  }
});

test('the cash-out pays for repairs now; the rollover is retirement only', () => {
  const cash = M.proceeds(M.evaluatePlan('disparity', 'tortuga'));
  assert.equal(cash.retirement, 0);
  close(cash.cash, 44100, 'cash now');
  assert.deepEqual(M.proceeds(M.evaluatePlan('disparity', 'bury')), { cash: 0, retirement: 48000 });
});

test('a failed plan forfeits the Captain\'s whole share whichever way it is taken', () => {
  for (const dist of ['tortuga', 'bury']) {
    const r = M.evaluatePlan('officers', dist);
    assert.equal(r.distribution.gross, 58000, dist);
    assert.equal(r.distribution.deduction, 58000, dist);
    assert.equal(r.distribution.net, 0, dist);
    assert.deepEqual(M.proceeds(r), { cash: 0, retirement: 0 }, dist);
  }
});

test('the Captain\'s best net comes from Age-Weighted plus the rollover', () => {
  let best = null;
  for (const key of Object.keys(M.FORMULAS)) {
    for (const dist of Object.keys(M.DISTRIBUTIONS)) {
      const net = M.evaluatePlan(key, dist).distribution.net;
      if (!best || net > best.net) best = { key, dist, net };
    }
  }
  assert.deepEqual(best, { key: 'ageweight', dist: 'bury', net: 57000 });
});

test('unknown choices are rejected rather than scored', () => {
  assert.throws(() => M.computeAllocation('plunder'), /Unknown allocation formula/);
  assert.throws(() => M.evaluatePlan('prorata', 'spend-it'), /Unknown distribution method/);
});

test('evaluating a plan does not change the shared scenario or formulas', () => {
  const before = JSON.stringify([M.BASE_SCENARIO, M.CREW, M.FORMULAS]);
  for (const key of Object.keys(M.FORMULAS)) M.evaluatePlan(key, 'tortuga');
  assert.equal(JSON.stringify([M.BASE_SCENARIO, M.CREW, M.FORMULAS]), before);
});

// Give each voyage its own page state. Run the real event handlers with just
// the controls they use. The browser supplies the number field's validity.
function startVoyage() {
  const elements = new Map();
  function element(value = '') {
    const handlers = {};
    const el = {
      value, validity: { valid: true },
      addEventListener(type, handler) { handlers[type] = handler; },
      fire(type) { handlers[type](); },
      hidden: false,
      classList: {
        add() { el.hidden = true; },
        remove() { el.hidden = false; },
        toggle(_, force) { el.hidden = force; },
      },
      nextElementSibling: { appendChild() {} },
      querySelector: () => element(),
      setAttribute() {}, removeAttribute() {}, focus() {}, scrollIntoView() {},
    };
    return el;
  }
  function get(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  const formulas = Object.keys(M.FORMULAS).map(element);
  const distributions = Object.keys(M.DISTRIBUTIONS).map(element);
  const document = {
    ...element(),
    getElementById: get,
    createElement: () => element(),
    querySelectorAll: selector => ({
      'input[name="formula"]': formulas,
      'input[name="distribution"]': distributions,
    })[selector],
  };
  const source = readFileSync(require.resolve('../app.js'), 'utf8');
  vm.runInNewContext(source, { document, window: {} }, { filename: 'app.js' });
  document.fire('DOMContentLoaded');
  function choose(group, value) {
    const input = group.find(el => el.value === value);
    input.checked = true;
    input.fire('change');
  }
  return {
    get, formulas, distributions,
    plan(formula, distribution) {
      choose(formulas, formula);
      choose(distributions, distribution);
    },
    forecast(status, net, valid = true) {
      get('predictionStatus').value = status;
      get('predictionStatus').fire('change');
      get('predictionNet').value = net;
      get('predictionNet').validity.valid = valid;
      get('predictionNet').fire('input');
    },
    commit() { get('finalizeBtn').fire('click'); },
    replay() { get('playAgainBtn').fire('click'); },
    returnToSummary() { get('returnToSummaryBtn').fire('click'); },
    summary() {
      get('toSummary').fire('click');
      return get('summary').textContent.split('\n\n').slice(1);
    },
  };
}

test('only a complete forecast can commit, and a zero estimate counts exactly once', () => {
  const page = startVoyage();
  const button = page.get('finalizeBtn');
  assert.equal(page.get('predictionNet').disabled, true);
  page.plan('prorata', 'bury');
  assert.equal(page.get('predictionNet').disabled, false);
  // Invoke the handler directly to check its guard even on a disabled button.
  for (const forecast of [['', '39000'], ['safe', ''], ['safe', '-1', false]]) {
    page.forecast(...forecast);
    assert.equal(button.disabled, true);
    page.commit();
  }
  page.forecast('mutiny', '0');
  assert.equal(button.disabled, false);
  page.commit();
  // The game section is hidden after commitment. A repeated event must
  // still leave just one record in the discussion summary.
  page.commit();
  const attempts = page.summary();
  assert.equal(attempts.length, 1);
  assert.match(attempts[0], /Forecast Mutiny \(fail\), 0 GP \| Actual Pass, 39,000 GP net/);
});

test('replay clears both choices and the forecast while preserving the first record', () => {
  const page = startVoyage();
  page.plan('disparity', 'tortuga');
  page.forecast('safe', '45000');
  page.commit();
  const [first] = page.summary();
  page.replay();
  assert.ok([...page.formulas, ...page.distributions].every(input => !input.checked));
  for (const id of ['predictionStatus', 'predictionNet']) {
    assert.equal(page.get(id).value, '');
    assert.equal(page.get(id).disabled, true);
  }
  page.plan('ageweight', 'bury');
  assert.equal(page.get('finalizeBtn').disabled, true);
  page.forecast('top-heavy', '100000');
  assert.equal(page.get('finalizeBtn').disabled, false);
  page.commit();
  assert.match(page.get('attemptLabel').textContent, /^Attempt 2\b/);
  const attempts = page.summary();
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], first);
  assert.match(attempts[1], /Forecast Top-Heavy pass, 100,000 GP \| Actual Top-Heavy pass, 57,000 GP net/);
});

test('the discussion summary separates cash, retirement and forfeiture across three attempts', () => {
  const page = startVoyage();
  page.plan('disparity', 'tortuga');
  page.forecast('safe', '45000');
  page.commit();
  page.replay();
  page.plan('prorata', 'bury');
  page.forecast('mutiny', '0');
  page.commit();
  page.replay();
  page.plan('officers', 'bury');
  page.forecast('top-heavy', '57000');
  page.commit();

  const attempts = page.summary();
  assert.equal(attempts.length, 3);
  const [cash, rollover, failed] = attempts;
  // The 1,000 GP transfer leaves 49,000 GP subject to the 10% penalty.
  assert.match(cash, /^Attempt 1 \| Permitted Disparity \| Cash out in Tortuga/);
  assert.match(cash, /Forecast Pass, 45,000 GP \| Actual Top-Heavy pass, 44,100 GP net/);
  assert.match(cash, /HCE share 64% to 63% \| Captain to Swabs 1,000 GP/);
  assert.match(cash, /Allocation \(GP\) \| Captain 49,000, First Mate 14,000, Swabs 3,000, Deckhands 34,000/);
  assert.match(cash, /Charge 4,900 GP \| Cash now 44,100 GP \| Retirement 0 GP/);

  assert.match(rollover, /^Attempt 2 \| Standard Pro-Rata \| Bury the Treasure/);
  assert.match(rollover, /Forecast Mutiny \(fail\), 0 GP \| Actual Pass, 39,000 GP net/);
  assert.match(rollover, /HCE share 60% to 60% \| Captain to Swabs 0 GP/);
  assert.match(rollover, /Charge 1,000 GP \| Cash now 0 GP \| Retirement 39,000 GP/);

  // After the 2,000 GP transfer the officers still hold 70%, so the
  // Captain loses the full adjusted share even with a rollover selected.
  assert.match(failed, /^Attempt 3 \| Officers' Premium \| Bury the Treasure/);
  assert.match(failed, /Forecast Top-Heavy pass, 57,000 GP \| Actual Mutiny \(fail\), 0 GP net/);
  assert.match(failed, /HCE share 72% to 70% \| Captain to Swabs 2,000 GP/);
  assert.match(failed, /Rejected proposal \(GP\) \| Captain 58,000, First Mate 12,000, Swabs 3,000, Deckhands 27,000/);
  assert.match(failed, /Forfeit 58,000 GP \| Cash now 0 GP \| Retirement 0 GP/);
});

test('a student can leave an unstarted replay and return to the summary without adding an attempt', () => {
  const page = startVoyage();
  const back = page.get('returnToSummaryBtn');
  // The markup hides the button until a first attempt is recorded.
  const html = readFileSync(require.resolve('../index.html'), 'utf8');
  assert.match(html, /class="[^"]*\bhidden\b[^"]*" id="returnToSummaryBtn"/);
  page.plan('disparity', 'tortuga');
  page.forecast('top-heavy', '44100');
  page.commit();
  const [first] = page.summary();
  page.replay();
  assert.equal(back.hidden, false);
  assert.equal(page.get('sec-results').hidden, true);
  // Half-finished choices in the abandoned replay are discarded.
  page.plan('prorata', 'bury');
  page.returnToSummary();
  assert.equal(page.get('sec-game').hidden, true);
  assert.equal(page.get('sec-results').hidden, false);
  assert.equal(page.get('sec-summary').hidden, false);
  assert.deepEqual(page.get('summary').textContent.split('\n\n').slice(1), [first]);
  // A later replay is still Attempt 2.
  page.replay();
  page.plan('prorata', 'bury');
  page.forecast('mutiny', '0');
  page.commit();
  assert.match(page.get('attemptLabel').textContent, /^Attempt 2\b/);
  const attempts = page.summary();
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], first);
  assert.match(attempts[1], /^Attempt 2 \| Standard Pro-Rata \| Bury the Treasure/);
});
