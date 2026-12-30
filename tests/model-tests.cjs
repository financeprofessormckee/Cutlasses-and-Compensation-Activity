'use strict';

// Model tests for the compliance engine in app.js and for the page that shows
// its results. Node only, no dependencies.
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

const markup = readFileSync(require.resolve('../index.html'), 'utf8');

// Give each voyage its own page state. Run the real event handlers with just
// the controls they use, each starting the way index.html marks it up. The
// browser supplies the number field's validity, the clipboard and printing.
function startVoyage({ window = {}, navigator = {}, saves = new Map() } = {}) {
  const elements = new Map();
  // The element in focus, the text selected and the section scrolled to the top.
  const view = {};
  function element(value = '', tag = '') {
    const handlers = {};
    const attributes = {};
    const headings = {};
    const el = {
      value, validity: { valid: true }, disabled: /\sdisabled\b/.test(tag),
      addEventListener(type, handler) { handlers[type] = handler; },
      fire(type, event) { return handlers[type](event); },
      hidden: /class="[^"]*\bhidden\b/.test(tag),
      classList: {
        add(name) { if (name === 'hidden') el.hidden = true; },
        remove(name) { if (name === 'hidden') el.hidden = false; },
        toggle(name, force) { if (name === 'hidden') el.hidden = force; },
      },
      nextElementSibling: { appendChild(line) { el.printed = line.textContent; } },
      querySelector(selector) { return headings[selector] ||= element(); },
      getAttribute: name => attributes[name] ?? null,
      setAttribute(name, text) { attributes[name] = text; },
      removeAttribute(name) { delete attributes[name]; },
      focus() { view.focused = el; },
      select() { view.selected = el; },
      scrollIntoView({ block }) { if (block === 'start') view.top = el; },
    };
    return el;
  }
  function get(id) {
    if (!elements.has(id)) {
      // In a browser, a missing or repeated id breaks the page.
      const tags = markup.match(new RegExp(`<[^>]*\\sid="${id}"[^>]*>`, 'g')) || [];
      assert.equal(tags.length, 1, `elements in index.html with id="${id}"`);
      elements.set(id, element('', tags[0]));
    }
    return elements.get(id);
  }
  // The choices are the ones on the page, so app.js has to know their values.
  const choices = name => [...markup.matchAll(new RegExp(`<input type="radio" name="${name}" value="([^"]*)"`, 'g'))]
    .map(([, value]) => element(value));
  const formulas = choices('formula');
  const distributions = choices('distribution');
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
  // `saves` plays the part of the tab's sessionStorage, which outlives a refresh.
  const sessionStorage = {
    getItem: key => saves.get(key) ?? null, setItem(key, value) { saves.set(key, value); },
  };
  // Run what waits for the page to finish loading straight away.
  window.addEventListener ||= (type, handler) => { if (type === 'load') handler(); };
  vm.runInNewContext(source, { document, window, navigator, sessionStorage }, { filename: 'app.js' });
  document.fire('DOMContentLoaded');
  function choose(group, value) {
    const input = group.find(el => el.value === value);
    for (const el of group) el.checked = el === input;
    input.fire('change');
  }
  return {
    get, view, choose, formulas, distributions,
    begin() { get('beginBtn').fire('click'); },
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
    copy() { return get('copyBtn').fire('click'); },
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
  assert.match(cash, /HCE share 64% before the transfer, 63% after \| Captain to Swabs 1,000 GP/);
  assert.match(cash, /Allocation \(GP\) \| Captain 49,000, First Mate 14,000, Swabs 3,000, Deckhands 34,000/);
  assert.match(cash, /Charge 4,900 GP \| Cash now 44,100 GP \| Retirement 0 GP/);

  assert.match(rollover, /^Attempt 2 \| Standard Pro-Rata \| Bury the Treasure/);
  assert.match(rollover, /Forecast Mutiny \(fail\), 0 GP \| Actual Pass, 39,000 GP net/);
  assert.match(rollover, /HCE share 60% \| Captain to Swabs 0 GP/);
  assert.match(rollover, /Charge 1,000 GP \| Cash now 0 GP \| Retirement 39,000 GP/);

  // After the 2,000 GP transfer the officers still hold 70%, so the
  // Captain loses the full adjusted share even with a rollover selected.
  assert.match(failed, /^Attempt 3 \| Officers' Premium \| Bury the Treasure/);
  assert.match(failed, /Forecast Top-Heavy pass, 57,000 GP \| Actual Mutiny \(fail\), 0 GP net/);
  assert.match(failed, /HCE share 72% before the transfer, 70% after \| Captain to Swabs 2,000 GP/);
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

// The tests below follow a student through the page. They check its figures,
// its verdicts and what each button does, with only a few key words, so the page
// can be reworded. Their figures come from EXPECTED above. To confirm them by
// hand, start from the split printed on each choice (1% is 1,000 GP) and take
// the four numbered steps beside the forecast:
//
//                            Pro-Rata   Disparity  Age-Weighted  Officers'
//   1. Captain + First Mate  40 + 20    50 + 14    58 + 10       60 + 12
//                            60%        64%        68%           72%
//   2. above 60%?            no         yes        yes           yes
//      the Swabs start with  20,000     2,000      12,000        1,000
//      topped up to 3,000    -          + 1,000    -             + 2,000
//      the Captain keeps     40,000     49,000     58,000        58,000
//   3. Captain + First Mate  60%        63%        68%           70%, fails
//   4. cash, less 10%        36,000     44,100     52,200        0
//      rollover, less 1,000  39,000     48,000     57,000        0
const NAMES = { captain: 'Captain', mate: 'First Mate', swabs: 'Swabs', deckhands: 'Deckhands' };
const LABELS = {
  prorata: 'Standard Pro-Rata', disparity: 'Permitted Disparity',
  ageweight: 'Age-Weighted', officers: "Officers' Premium",
  tortuga: 'Cash out in Tortuga', bury: 'Bury the Treasure (rollover)',
};
const OUTCOMES = Object.keys(EXPECTED).flatMap(key => ['tortuga', 'bury'].map(dist => [key, dist]));

const gold = n => n.toLocaleString('en-US');
const officersHold = alloc => alloc.captain + alloc.mate;
// The words a student reads in some markup, on one line, with straight apostrophes.
const words = part => part.replace(/<[^>]*>/g, ' ')
  .replace(/&rsquo;|’/g, "'").replace(/&frac12;/g, '½').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
// The percentages and amounts among them, in order: "60%", "3,000 GP".
const figures = part => words(part).match(/\d[\d,]*(?:%| GP| gold pieces)/g) || [];
// A table as rows of cells, none of them blank. A browser prints anything left
// between the rows, such as the commas of a forgotten join, above the table.
const rows = part => {
  const row = /<tr[\s\S]*?<\/tr>/g;
  assert.equal(words(part.replace(row, '')), '', 'text between the table rows');
  const table = part.match(row).map(cells => cells.match(/<t[hd][\s\S]*?<\/t[hd]>/g).map(words));
  assert.ok(table.flat().every(cell => cell), `blank cell in ${JSON.stringify(table)}`);
  return table;
};
// The part of index.html inside the first element with this class or id.
const inside = (tag, name) => markup
  .match(new RegExp(`<${tag} [^>]*"(?:[^"]* )?${name}(?: [^"]*)?"[^>]*>([\\s\\S]*?)</${tag}>`))[1];
// The title or the description printed on one of the choices.
const onChoice = (value, part) => words(markup
  .match(new RegExp(`value="${value}"[\\s\\S]*?class="choice-row__${part}">([\\s\\S]*?)</span>`))[1]);
// The verdicts a student can forecast, as the page words them.
const FORECASTS = Object.fromEntries([...markup.matchAll(/<option value="([^"]+)">([^<]*)<\/option>/g)]
  .map(([, status, text]) => [status, words(text)]));

test('the ledger printed on the page is the crew the code holds', () => {
  const [, ...ledger] = rows(inside('table', 'ledger-table'));
  const crew = Object.values(M.CREW);
  assert.deepEqual(ledger, [
    ...crew.map(({ name, age, salary }) => [name, String(age), gold(salary)]),
    ['Total ship payroll', gold(crew.reduce((total, { salary }) => total + salary, 0))],
  ]);
});

test('the rules printed on the page are the ones the audit applies', () => {
  const rules = M.BASE_SCENARIO;
  const percent = share => `${Number((100 * share).toFixed(1))}%`;
  const topHeavy = percent(rules.topHeavyThreshold);
  const failure = percent(rules.mutinyThreshold);
  const minimum = `${gold(rules.minimumContribution)} GP`;
  // Pay the Captain a share of 100 GP: a cash-out then loses the penalty in
  // percent, a rollover loses the fee, and a failed plan leaves nothing.
  const pay = (dist, mutiny = false) => M.computeDistribution({ mutiny, finalAlloc: { captain: 100 } }, dist);
  const penalty = `${pay('tortuga').deduction}%`;
  const fee = `${gold(pay('bury').deduction)} GP`;
  const nothing = `${pay('bury', true).net} GP`;

  // The figures in each part of the page, leaving out repeats. They are compared
  // all at once, so changing a rule in the code lists every place to update.
  const given = part => [...new Set(figures(part))];
  const items = part => part.match(/<li>[\s\S]*?<\/li>/g);
  const code = items(inside('ul', 'rules-list'));
  const steps = items(inside('ol', 'sealed-steps'));
  assert.deepEqual({
    introduction: given(inside('p', 'intro')),
    objectives: given(inside('section', 'sec-welcome')),
    ledger: given(inside('div', 'ledger-block__value')),
    code: code.map(given),
    cashOut: given(onChoice('tortuga', 'sub')),
    rollover: given(onChoice('bury', 'sub')),
    steps: steps.map(given),
    noteUnderResults: given(inside('div', 'reminder-box')),
  }, {
    introduction: [`${gold(rules.pool)} gold pieces`],
    objectives: [penalty],
    ledger: [`${gold(rules.pool)} GP`],
    code: [[topHeavy, minimum], [failure, nothing], [penalty]],
    cashOut: [penalty],
    rollover: [fee],
    steps: [[], [topHeavy, minimum], [failure], [topHeavy]],
    noteUnderResults: [failure],
  });

  // Two plans land exactly on a line, so its wording matters: Pro-Rata is not
  // above 60%, and Officers' Premium is at 70% or more.
  const above = new RegExp(`(more than|above|over|exceed\\w*) ${topHeavy}`, 'i');
  const orMore = new RegExp(`${failure} or more|at least ${failure}`, 'i');
  for (const rule of [code[0], steps[1], steps[3]]) assert.match(words(rule), above);
  for (const rule of [code[1], steps[2]]) assert.match(words(rule), orMore);

  // The code takes the 10% from every cash-out. That is the printed rule only
  // while the Captain is under 59½.
  assert.match(words(code[2]), new RegExp(`\\b${M.CREW.captain.age}\\b.*before age 59½`));
  assert.ok(M.CREW.captain.age < 59.5);

  const text = words(markup);
  assert.match(text, new RegExp(`1% of the pool equals ${gold(rules.pool / 100)} GP`));
  const { captain, mate } = EXPECTED.prorata.gross;
  assert.match(text, new RegExp(`payroll split assigns ${gold(captain)} GP to the Captain and ${gold(mate)} GP each`));
});

test('each choice prints the split the audit uses', () => {
  const { formulas, distributions } = startVoyage();
  assert.deepEqual([...formulas, ...distributions].map(({ value }) => [value, onChoice(value, 'title')]), [
    ['prorata', 'A. Standard Pro-Rata'],
    ['disparity', 'B. Permitted Disparity'],
    ['ageweight', 'C. Age-Weighted'],
    ['officers', "D. Officers' Premium"],
    ['tortuga', '1. Cash out in Tortuga'],
    ['bury', '2. Bury the Treasure'],
  ]);
  for (const { value, printed } of formulas) {
    // At 1,000 GP for each 1%, "Captain 50%, First Mate 14%, Swabs 2%, Deckhands 34%"
    // has to give the Gross column of the audit.
    const split = printed.split(', ').map(share => share.match(/^(.+) (\d+)%$/).slice(1));
    assert.deepEqual(split.map(([name, percent]) => [name, 1000 * percent]),
      Object.keys(NAMES).map(who => [NAMES[who], EXPECTED[value].gross[who]]), value);
  }
});

test('each split does what its description on the page says', () => {
  const crew = Object.keys(M.CREW);
  const payroll = crew.reduce((total, who) => total + M.CREW[who].salary, 0);
  // The Captain earns 40,000 of the 100,000 payroll, or 40%. The other groups earn 20% each.
  const pay = who => M.CREW[who].salary / payroll;
  const share = (key, who) => M.FORMULAS[key].shares[who];

  assert.match(onChoice('prorata', 'sub'), /proportional to .*salary/i);
  for (const who of crew) close(share('prorata', who), pay(who), `pro-rata share of the ${who}`);

  assert.match(onChoice('disparity', 'sub'), /higher pay.*larger Deckhand share/);
  // The Captain gets 50% on 40% of the pay, and the Deckhands 34% on 20%.
  assert.ok(share('disparity', 'captain') > pay('captain'));
  assert.ok(share('disparity', 'deckhands') > pay('deckhands'));

  assert.match(onChoice('ageweight', 'sub'), /weight for the oldest/);
  // The Captain, the oldest at 55, gets 58% on 40% of the pay. The First Mate,
  // next at 45, is not checked: 10% on 20% of the pay is no extra weight.
  assert.ok(crew.every(who => who === 'captain' || M.CREW[who].age < M.CREW.captain.age));
  assert.ok(share('ageweight', 'captain') > pay('captain'));

  assert.match(onChoice('officers', 'sub'), /higher combined share/);
  // 72%, against 60%, 64% and 68%.
  for (const key of ['prorata', 'disparity', 'ageweight']) {
    assert.ok(officersHold(M.FORMULAS.officers.shares) > officersHold(M.FORMULAS[key].shares), key);
  }
});

// What the audit screen has to say. The styles are its green, amber and red.
const VERDICTS = {
  safe: { says: /passed without a Top-Heavy warning/, style: 'win' },
  'top-heavy': { says: /passed with a Top-Heavy warning/, style: 'ok' },
  mutiny: { says: /failed/, style: 'bad' },
};
// What becomes of the Captain's share: where it goes, what is lost on the way
// (words, then figures) and what the other distribution would have given.
const PAYOUTS = {
  tortuga: {
    use: /now.*repairs/, loss: /10%.*penalty/, lost: e => ['10%', `${gold(e.final.captain / 10)} GP`],
    instead: /rollover.*retirement/, other: e => e.bury,
  },
  bury: {
    use: /retirement.*No cash/, loss: /1,000 GP.*fee/, lost: () => ['1,000 GP'],
    instead: /cash.*repairs/, other: e => e.tortuga,
  },
  // A failed plan pays nothing, however the Captain asked to take it.
  mutiny: {
    use: /forfeited/, loss: /forfeit/, lost: e => [`${gold(e.final.captain)} GP`],
    instead: /still leave the Captain with/, other: () => 0,
  },
};
const payoutOf = (key, dist) => PAYOUTS[EXPECTED[key].status === 'mutiny' ? 'mutiny' : dist];

test('the audit screen shows the hand-worked result of all eight outcomes', () => {
  // One page, replayed, so a figure left over from the last audit would show.
  const page = startVoyage();
  const text = id => words(page.get(id).textContent);
  const table = id => rows(page.get(id).innerHTML);
  OUTCOMES.forEach(([key, dist], i) => {
    const plan = `${key} + ${dist}`;
    const { gross, final, status, [dist]: net } = EXPECTED[key];
    const payout = payoutOf(key, dist);
    if (i > 0) page.replay();
    page.plan(key, dist);
    page.forecast(status, String(net));
    page.commit();

    assert.match(text('resultHeadline'), VERDICTS[status].says, plan);
    assert.equal(page.get('resultHeadline').className, `result-headline result-headline--${VERDICTS[status].style}`, plan);
    assert.equal(text('netGold'), `${gold(net)} GP`, plan);
    assert.match(text('goldUse'), payout.use, plan);
    // An exact forecast reads the same in both columns.
    assert.deepEqual(table('predictionCheckBody').map(([, ...cells]) => cells), [
      [FORECASTS[status], FORECASTS[status]],
      [`${gold(net)} GP`, `${gold(net)} GP`],
    ], plan);

    // Show the math starts closed, even if the student left it open last time.
    assert.equal(page.get('resultMath').open, false, plan);
    page.get('resultMath').open = true;
    assert.equal(text('attemptLabel'), `Attempt ${i + 1} · ${LABELS[key]} + ${LABELS[dist]}`, plan);
    assert.match(text('allocationHeading'), status === 'mutiny' ? /^Rejected/ : /^Crew allocation/, plan);
    // Shift is what each group gained or gave up, so every row adds across.
    const row = (name, before, after) => [name, gold(before), gold(after - before), gold(after)];
    assert.deepEqual(table('resultAllocBody'), [
      ...Object.keys(NAMES).map(who => row(NAMES[who], gross[who], final[who])),
      row('HCE total', officersHold(gross), officersHold(final)),
    ], plan);
    const [kept, loss, left] = table('resultCaptainBody');
    assert.deepEqual([kept[1], loss[1], left[1]],
      [`${gold(final.captain)} GP`, `−${gold(final.captain - net)} GP`, `${gold(net)} GP`], plan);
    assert.match(loss[0], payout.loss, plan);
    assert.match(text('alternative'), payout.instead, plan);
    assert.deepEqual(figures(text('alternative')), [`${gold(payout.other(EXPECTED[key]))} GP`], plan);
  });

  // The summary then lists all eight in order, each with its own payout.
  const records = page.summary();
  assert.equal(records.length, 8);
  OUTCOMES.forEach(([key, dist], i) => {
    const net = `${gold(EXPECTED[key][dist])} GP`;
    assert.ok(records[i].startsWith(`Attempt ${i + 1} | ${LABELS[key]} | ${LABELS[dist]}\n`), records[i]);
    assert.ok(records[i].endsWith(dist === 'tortuga'
      ? ` | Cash now ${net} | Retirement 0 GP` : ` | Cash now 0 GP | Retirement ${net}`), records[i]);
  });
});

test('the explanation gives the rule that decided each plan, with its figures', () => {
  // Every figure in the explanation, in order, and the words that settle the plan.
  const reasons = {
    // 40 + 20 = 60%, which is not above 60%.
    prorata: [['60%', '60%'], /Only a share above 60%/],
    // 50 + 14 = 64%. The Swabs' 2,000 GP is 1,000 short. (49,000 + 14,000) / 100,000 = 63%.
    disparity: [['64%', '1,000 GP', '3,000 GP', '63%', '70%'], /transfer 1,000 GP to the Swabs.* 63%, below the 70%/],
    // 58 + 10 = 68%, and the Swabs already have 12,000 GP.
    ageweight: [['68%', '70%', '3,000 GP'], /68% .*below the 70%.*no adjustment was needed/],
    // 60 + 12 = 72%. The Swabs' 1,000 GP is 2,000 short. (58,000 + 12,000) / 100,000 = 70%.
    officers: [['72%', '2,000 GP', '3,000 GP', '70%'], /transfer 2,000 GP to the Swabs.* 70%, enough to trigger mutiny.*failed nondiscrimination/],
  };
  for (const [key, dist] of OUTCOMES) {
    const page = startVoyage();
    page.plan(key, dist);
    page.forecast('safe', '0');
    page.commit();
    const why = words(page.get('ruleEvidence').textContent);
    const [decided, says] = reasons[key];
    const { loss, lost } = payoutOf(key, dist);
    assert.deepEqual(figures(why), [...decided, ...lost(EXPECTED[key])], why);
    assert.match(why, says);
    assert.match(why, loss);
  }
});

test('the forecast table sets what the student picked beside what the audit found', () => {
  assert.deepEqual(Object.keys(FORECASTS), ['safe', 'top-heavy', 'mutiny']);
  for (const [status, picked] of Object.entries(FORECASTS)) {
    const page = startVoyage();
    page.plan('disparity', 'tortuga');
    page.forecast(status, '45000');
    page.commit();
    assert.deepEqual(rows(page.get('predictionCheckBody').innerHTML).map(([, ...cells]) => cells), [
      [picked, FORECASTS['top-heavy']],
      ['45,000 GP', '44,100 GP'],
    ]);
  }
});

test('the forecast stays locked until both levers are chosen, in either order and on a replay', () => {
  const page = startVoyage();
  const locked = () => ['predictionStatus', 'predictionNet', 'finalizeBtn'].map(id => page.get(id).disabled);
  const prompt = () => page.get('predictionChoice').textContent;
  const formula = [page.formulas, 'disparity'];
  const distribution = [page.distributions, 'bury'];
  // On the second and third rounds, a lever left over from the last attempt
  // would unlock the forecast early.
  for (const [first, second] of [[formula, distribution], [distribution, formula], [formula, distribution]]) {
    assert.deepEqual(locked(), [true, true, true]);
    page.choose(...first);
    assert.deepEqual(locked(), [true, true, true], `only ${first[1]} chosen`);
    assert.match(prompt(), /^Choose one formula and one distribution/);
    page.choose(...second);
    assert.deepEqual(locked(), [false, false, true], `${second[1]} chosen second`);
    assert.ok(prompt().includes(`${LABELS.disparity} + ${LABELS.bury}`), prompt());
    page.forecast('top-heavy', '48000');
    page.commit();
    page.replay();
  }
});

test('a lever changed after the forecast keeps the forecast and is the one audited', () => {
  const page = startVoyage();
  page.plan('officers', 'tortuga');
  page.forecast('mutiny', '0');
  page.plan('ageweight', 'bury');
  assert.ok(page.get('predictionChoice').textContent.includes(`${LABELS.ageweight} + ${LABELS.bury}`));
  assert.equal(page.get('finalizeBtn').disabled, false);
  page.commit();
  assert.deepEqual(rows(page.get('predictionCheckBody').innerHTML).map(([, ...cells]) => cells), [
    [FORECASTS.mutiny, FORECASTS['top-heavy']],
    ['0 GP', '57,000 GP'],
  ]);
});

test('a forecast outside 0 to 100,000 GP is refused, with the reason, until it is corrected', () => {
  // The browser judges the entry by these limits: whole numbers from 0 to the pool.
  const { pool } = M.BASE_SCENARIO;
  const field = markup.match(/<input id="predictionNet"[^>]*>/)[0];
  for (const limit of ['type="number"', 'min="0"', `max="${pool}"`, 'step="1"']) assert.ok(field.includes(limit), limit);

  const page = startVoyage();
  const net = page.get('predictionNet');
  const hint = () => page.get('finalizeHint').textContent;
  const reason = new RegExp(`whole number from 0 to ${pool}\\b`);
  page.plan('prorata', 'tortuga');
  assert.doesNotMatch(hint(), reason);
  page.forecast('safe', '100001', false);
  // Neither the reason nor the lock may go away when a lever changes.
  for (const dist of ['tortuga', 'bury']) {
    page.choose(page.distributions, dist);
    assert.equal(net.getAttribute('aria-invalid'), 'true');
    assert.match(hint(), reason);
    assert.equal(page.get('finalizeBtn').disabled, true);
  }
  page.forecast('safe', '39000');
  assert.equal(net.getAttribute('aria-invalid'), 'false');
  assert.match(hint(), /Commit when you are ready/);
  assert.equal(page.get('finalizeBtn').disabled, false);

  // A replay left with a bad entry does not mark the next one's empty field.
  page.commit();
  page.replay();
  page.plan('prorata', 'tortuga');
  page.forecast('safe', '-1', false);
  page.returnToSummary();
  page.replay();
  assert.equal(net.getAttribute('aria-invalid'), null);
  assert.match(hint(), /^Choose both levers/);
});

test('each step opens its screen, closes the last one and moves focus to the new heading', () => {
  const page = startVoyage();
  const screens = ['sec-welcome', 'sec-game', 'sec-results', 'sec-summary'];
  const open = () => screens.filter(id => !page.get(id).hidden);
  function arrivesAt(screen, heading = page.get(screen).querySelector('h2')) {
    assert.equal(page.view.focused, heading, `focus on ${screen}`);
    assert.equal(heading.tabIndex, -1, 'a heading takes focus only with a tabindex');
    assert.equal(page.view.top, page.get(screen), `${screen} scrolled into view`);
  }
  assert.deepEqual(open(), ['sec-welcome']);
  page.begin();
  assert.deepEqual(open(), ['sec-game']);
  arrivesAt('sec-game');
  page.plan('ageweight', 'bury');
  page.forecast('top-heavy', '57000');
  page.commit();
  assert.deepEqual(open(), ['sec-results']);
  arrivesAt('sec-results', page.get('resultHeadline'));
  page.summary();
  assert.deepEqual(open(), ['sec-results', 'sec-summary']);
  arrivesAt('sec-summary');
  page.replay();
  assert.deepEqual(open(), ['sec-game']);
  arrivesAt('sec-game');
  page.returnToSummary();
  assert.deepEqual(open(), ['sec-results', 'sec-summary']);
  arrivesAt('sec-summary');
});

test('returning from a replay shows every recorded attempt, even if the summary was never opened', () => {
  const page = startVoyage();
  for (const [key, dist] of [['disparity', 'tortuga'], ['ageweight', 'bury']]) {
    page.plan(key, dist);
    page.forecast('top-heavy', '50000');
    page.commit();
    page.replay();
  }
  page.returnToSummary();
  const [, first, second] = page.get('summary').textContent.split('\n\n');
  assert.match(first, /^Attempt 1 \| Permitted Disparity \| [\s\S]*, 44,100 GP net\n/);
  assert.match(second, /^Attempt 2 \| Age-Weighted \| [\s\S]*, 57,000 GP net\n/);
});

test('the summary on the page can be copied whole, or printed', async () => {
  const copied = [];
  let prints = 0;
  const page = startVoyage({
    window: { print() { prints += 1; } },
    navigator: { clipboard: { async writeText(text) { copied.push(text); } } },
  });
  page.plan('disparity', 'tortuga');
  page.forecast('top-heavy', '44100');
  page.commit();
  page.replay();
  page.plan('officers', 'bury');
  page.forecast('mutiny', '0');
  page.commit();
  page.summary();
  await page.copy();
  assert.deepEqual(copied, [page.get('summary').textContent]);
  assert.match(copied[0], /^CUTLASSES & COMPENSATION \| 100,000 GP\n\nAttempt 1 \| [\s\S]+\n\nAttempt 2 \| /);
  assert.match(page.get('copyStatus').textContent, /copied/);
  assert.equal(page.get('summaryFallback').hidden, true);
  page.get('printBtn').fire('click');
  assert.equal(prints, 1);
});

test('when the browser blocks copying, the summary is ready to copy by hand', async () => {
  const refuses = { clipboard: { writeText: async () => { throw new Error('NotAllowedError'); } } };
  // The second browser has no clipboard to ask.
  for (const navigator of [refuses, {}]) {
    const page = startVoyage({ navigator });
    const box = page.get('summaryFallback');
    const label = page.get('fallbackLabel');
    const status = () => page.get('copyStatus').textContent;
    page.plan('prorata', 'bury');
    page.forecast('safe', '39000');
    page.commit();
    page.summary();
    assert.deepEqual([box.hidden, label.hidden, status()], [true, true, '']);
    await page.copy();
    assert.deepEqual([box.hidden, label.hidden], [false, false]);
    assert.equal(box.value, page.get('summary').textContent);
    assert.equal(page.view.focused, box);
    assert.equal(page.view.selected, box);
    assert.match(status(), /blocked/);
    // Once the browser allows it, copying again puts the box away.
    navigator.clipboard = { async writeText() {} };
    await page.copy();
    assert.deepEqual([box.hidden, label.hidden], [true, true]);
    assert.match(status(), /copied/);
  }
});

test('the usage counts say what was pressed, never what was chosen or forecast', async () => {
  // The welcome screen promises that choices and forecasts stay in the tab.
  async function countsFor(formula, distribution, status, net) {
    const counts = [];
    const page = startVoyage({ window: { goatcounter: { count: sent => counts.push({ ...sent }) } } });
    page.begin();
    page.plan(formula, distribution);
    page.forecast(status, net);
    page.commit();
    page.summary();
    await page.copy();
    page.replay();
    return counts;
  }
  const counts = await countsFor('prorata', 'tortuga', 'safe', '36000');
  // Marked as events, so none of them adds to the page visits.
  assert.deepEqual(counts.map(({ path, event }) => [path, event]),
    [['cutlasses/start', true], ['cutlasses/complete', true], ['cutlasses/copy-summary', true], ['cutlasses/play-again', true]]);
  assert.deepEqual(await countsFor('ageweight', 'bury', 'top-heavy', '57000'), counts);
  assert.deepEqual(await countsFor('officers', 'bury', 'safe', '100000'), counts);
});

test('a refresh keeps every finished attempt and counts no second audit', () => {
  const saves = new Map();
  const before = startVoyage({ saves });
  before.begin();
  before.plan('ageweight', 'bury');
  before.forecast('top-heavy', '57000');
  before.commit();
  before.replay();
  before.plan('officers', 'tortuga');
  before.forecast('safe', '0');
  before.commit();
  const summary = before.summary();
  before.replay();                       // an unfinished third attempt is not kept
  before.plan('prorata', 'bury');

  const counts = [];
  const after = startVoyage({ saves, window: { goatcounter: { count: sent => counts.push(sent.path) } } });
  assert.deepEqual(['sec-welcome', 'sec-game', 'sec-results', 'sec-summary'].map(id => after.get(id).hidden),
    [true, true, false, false]);
  assert.deepEqual(counts, ['cutlasses/resume']);
  assert.match(after.get('attemptLabel').textContent, /^Attempt 2 /);
  assert.deepEqual(after.summary(), summary);
  after.replay();
  after.plan('disparity', 'bury');
  after.forecast('top-heavy', '48000');
  after.commit();
  assert.match(after.get('attemptLabel').textContent, /^Attempt 3 /);
  assert.deepEqual(after.summary().slice(0, 2), summary);
});

test('unreadable saved attempts are ignored', () => {
  for (const bad of ['{', '{}', '[null]', '[{"formula":"plunder"}]',
    '[{"formula":"prorata","distribution":"bury","predictionStatus":"<b>","predictionNet":1}]']) {
    const page = startVoyage({ saves: new Map([['cutlasses-attempts-v1', bad]]) });
    assert.deepEqual(['sec-welcome', 'sec-results'].map(id => page.get(id).hidden), [false, true], bad);
  }
});

test('setting sail clears choices the browser refilled when it reopened the tab', () => {
  const page = startVoyage();
  // A reopened tab can check the cards itself, without a change event.
  page.formulas[0].checked = page.distributions[0].checked = true;
  page.get('predictionNet').value = '36000';
  page.begin();
  assert.ok([...page.formulas, ...page.distributions].every(input => !input.checked));
  assert.equal(page.get('predictionNet').value, '');
  page.plan('prorata', 'tortuga');
  assert.equal(page.get('predictionNet').disabled, false);
});

test('the hint names what is still missing', () => {
  const page = startVoyage();
  const hint = () => page.get('finalizeHint').textContent;
  assert.match(hint(), /^Choose both levers/);
  page.choose(page.formulas, 'prorata');
  assert.match(hint(), /^Next, choose how the Captain takes his share/);
  page.choose(page.distributions, 'tortuga');
  assert.match(hint(), /^Next, predict how the crew will react and the Captain's net gold/);
  page.forecast('', '36000');
  assert.equal(hint(), 'Next, predict how the crew will react.');
  page.forecast('safe', '');
  assert.equal(hint(), "Next, predict the Captain's net gold.");
  page.forecast('safe', '36000');
  assert.match(hint(), /^Forecast entered/);
});

test('the second click of a double-click on Commit does not skip the audit', () => {
  const page = startVoyage();
  page.plan('ageweight', 'tortuga');
  page.forecast('top-heavy', '52200');
  page.commit();
  for (const id of ['playAgainBtn', 'toSummary', 'summaryPlayAgainBtn']) page.get(id).fire('click', { detail: 2 });
  assert.deepEqual(['sec-game', 'sec-results', 'sec-summary'].map(id => page.get(id).hidden), [true, false, true]);
  // A keyboard press reports a detail of 0.
  page.get('toSummary').fire('click', { detail: 0 });
  assert.equal(page.get('sec-summary').hidden, false);
  page.get('summaryPlayAgainBtn').fire('click', { detail: 1 });
  assert.deepEqual(['sec-game', 'sec-results', 'sec-summary'].map(id => page.get(id).hidden), [false, true, true]);
});

test('the forecast steps come before the forecast fields, outside the sealed audit', () => {
  const at = text => { const i = markup.indexOf(text); assert.ok(i > 0, text); return i; };
  assert.ok(at('class="sealed-steps"') > at('id="predictionLabel"'));
  assert.ok(at('class="sealed-steps"') < at('id="predictionStatus"'));
  assert.ok(at('id="attemptLabel"') < at('id="resultMath"'), 'the plan is named outside Show the math');
});

test('a usage counter that fails does not stop the voyage', () => {
  const page = startVoyage({ window: { goatcounter: { count() { throw new Error('blocked'); } } } });
  page.begin();
  page.plan('disparity', 'bury');
  page.forecast('top-heavy', '48000');
  page.commit();
  assert.equal(page.get('netGold').textContent, '48,000 GP');
  assert.equal(page.summary().length, 1);
});
