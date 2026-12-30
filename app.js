/* Cutlasses & Compensation: An ERISA Compliance Game on the High Seas
   Finished attempts are kept in this tab's sessionStorage so a refresh does not
   lose them, and closing the tab clears them. Student choices are never sent.
   Anonymous analytics are optional. */

/* ----------------------------- Analytics ----------------------------- */

function trackEvent(path, title) {
  try {
    if (window.goatcounter && typeof window.goatcounter.count === "function") {
      // Every activity shares one GoatCounter site, so name this one.
      window.goatcounter.count({ path: "cutlasses/" + path, title, event: true });
    }
  } catch (e) {
    /* analytics must never break the game */
  }
}

/* ----------------------------- Model ----------------------------- */

const BASE_SCENARIO = Object.freeze({
  pool: 100000,
  topHeavyThreshold: 0.60,
  mutinyThreshold: 0.70,
  minimumContribution: 3000,
  minimumRecipient: "swabs",
  fundingRecipient: "captain",
});

const CREW = Object.freeze({
  captain: { name: "Captain", salary: 40000, age: 55, hce: true },
  mate: { name: "First Mate", salary: 20000, age: 45, hce: true },
  swabs: { name: "Swabs", salary: 20000, age: 25, hce: false },
  deckhands: { name: "Deckhands", salary: 20000, age: 25, hce: false },
});

/* The shares are deliberately different dimensions of the same decision:
   pro-rata protects equal treatment, permitted disparity protects the
   deckhands while using the Top-Heavy floor, and age-weighting maximizes the
   Captain's qualified share. */
const FORMULAS = Object.freeze({
  prorata: {
    label: "Standard Pro-Rata",
    shares: { captain: 0.40, mate: 0.20, swabs: 0.20, deckhands: 0.20 },
  },
  disparity: {
    label: "Permitted Disparity",
    shares: { captain: 0.50, mate: 0.14, swabs: 0.02, deckhands: 0.34 },
  },
  ageweight: {
    label: "Age-Weighted",
    shares: { captain: 0.58, mate: 0.10, swabs: 0.12, deckhands: 0.20 },
  },
  officers: {
    label: "Officers' Premium",
    shares: { captain: 0.60, mate: 0.12, swabs: 0.01, deckhands: 0.27 },
  },
});

const DISTRIBUTIONS = Object.freeze({
  tortuga: { label: "Cash out in Tortuga" },
  bury: { label: "Bury the Treasure (rollover)" },
});

const state = {
  formula: null,
  distribution: null,
  predictionStatus: null,
  predictionNet: null,
  attemptNumber: 1,
  attempts: [],
  committed: false,
};

/* --------------------------- Utilities --------------------------- */

const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");

function gold(n) {
  return (n === 0 ? 0 : n).toLocaleString("en-US");
}

function fmtGP(n) {
  if (n === 0) return "0 GP";
  const s = gold(Math.abs(Math.round(n)));
  return (n < 0 ? "−" + s : s) + " GP";
}

function fmtPct(p) {
  return Number((p * 100).toFixed(1)) + "%";
}

function scenarioOrDefault(scenario) {
  return scenario || BASE_SCENARIO;
}

/* ------------------------ Compliance engine ------------------------ */

// Stage 1: convert the selected formula's percentages into gross GP.
function computeGrossAllocation(formulaKey, scenario = BASE_SCENARIO) {
  const f = FORMULAS[formulaKey];
  const s = scenarioOrDefault(scenario);
  if (!f) throw new Error(`Unknown allocation formula: ${formulaKey}`);
  return Object.fromEntries(Object.keys(f.shares).map((key) => [key, Math.round(f.shares[key] * s.pool)]));
}

// Stage 2a: determine Top-Heavy status from the gross HCE share only.
function evaluateTopHeavy(gross, scenario = BASE_SCENARIO) {
  const s = scenarioOrDefault(scenario);
  const hceGross = Object.keys(CREW)
    .filter((key) => CREW[key].hce)
    .reduce((sum, key) => sum + gross[key], 0);
  const hcePctGross = hceGross / s.pool;
  return {
    hceGross,
    hcePctGross,
    topHeavy: hcePctGross > s.topHeavyThreshold,
  };
}

// Stage 2b: apply the minimum contribution as a separate deterministic step.
function applyMinimumContribution(gross, topHeavyState, scenario = BASE_SCENARIO) {
  const s = scenarioOrDefault(scenario);
  const finalAlloc = { ...gross };
  const recipient = s.minimumRecipient;
  const fundingRecipient = s.fundingRecipient;
  const shortfall = Math.max(0, s.minimumContribution - gross[recipient]);
  const topHeavyAdjustment = topHeavyState.topHeavy ? shortfall : 0;

  finalAlloc[recipient] += topHeavyAdjustment;
  finalAlloc[fundingRecipient] -= topHeavyAdjustment;

  return {
    finalAlloc,
    topHeavyAdjustment,
    minimumRecipient: recipient,
    fundingRecipient,
    minimumApplied: topHeavyAdjustment > 0,
  };
}

// Stage 3: apply the nondiscrimination proxy after all minimum adjustments.
function evaluateNondiscrimination(finalAlloc, scenario = BASE_SCENARIO) {
  const s = scenarioOrDefault(scenario);
  const hceFinal = Object.keys(CREW)
    .filter((key) => CREW[key].hce)
    .reduce((sum, key) => sum + finalAlloc[key], 0);
  const hcePctFinal = hceFinal / s.pool;
  return {
    hceFinal,
    hcePctFinal,
    mutiny: hcePctFinal >= s.mutinyThreshold,
  };
}

function computeAllocation(formulaKey, scenario = BASE_SCENARIO) {
  const s = scenarioOrDefault(scenario);
  const gross = computeGrossAllocation(formulaKey, s);
  const topHeavyState = evaluateTopHeavy(gross, s);
  const minimumStage = applyMinimumContribution(gross, topHeavyState, s);
  const nondiscrimination = evaluateNondiscrimination(minimumStage.finalAlloc, s);

  return {
    formulaKey,
    gross,
    ...topHeavyState,
    ...minimumStage,
    ...nondiscrimination,
  };
}

// Distribution is intentionally independent of allocation and compliance.
function computeDistribution(alloc, distributionKey) {
  if (alloc.mutiny) {
    return {
      gross: alloc.finalAlloc.captain,
      deduction: alloc.finalAlloc.captain,
      deductionLabel: "Mutiny forfeiture",
      net: 0,
      distributionKey,
    };
  }
  if (distributionKey === "tortuga") {
    const deduction = alloc.finalAlloc.captain * 0.10;
    return {
      gross: alloc.finalAlloc.captain,
      deduction,
      deductionLabel: "10% Governor's penalty",
      net: alloc.finalAlloc.captain - deduction,
      distributionKey,
    };
  }
  if (distributionKey === "bury") {
    return {
      gross: alloc.finalAlloc.captain,
      deduction: 1000,
      deductionLabel: "1,000 GP map custodial fee",
      net: alloc.finalAlloc.captain - 1000,
      distributionKey,
    };
  }
  throw new Error(`Unknown distribution method: ${distributionKey}`);
}

function evaluatePlan(formulaKey, distributionKey, scenario = BASE_SCENARIO) {
  const allocation = computeAllocation(formulaKey, scenario);
  const distribution = computeDistribution(allocation, distributionKey);
  const status = allocation.mutiny ? "mutiny" : allocation.topHeavy ? "top-heavy" : "safe";
  return { allocation, distribution, status };
}

function proceeds(result) {
  const { net, distributionKey } = result.distribution;
  return { cash: distributionKey === "tortuga" ? net : 0,
    retirement: distributionKey === "bury" ? net : 0 };
}

/* --------------------------- UI: prediction and commit --------------------------- */

function selectedChoicesText() {
  if (!state.formula || !state.distribution) return "Choose both levers before making a forecast.";
  return `${FORMULAS[state.formula].label} + ${DISTRIBUTIONS[state.distribution].label}`;
}

function updatePredictionPanel() {
  const readyForPrediction = Boolean(state.formula && state.distribution);
  $("predictionStatus").disabled = !readyForPrediction;
  $("predictionNet").disabled = !readyForPrediction;
  $("predictionChoice").textContent = readyForPrediction
    ? `Your choices will be ${selectedChoicesText()}. The audit remains sealed until you commit.`
    : "Choose one formula and one distribution. The audit remains sealed while you decide.";
}

// Name whatever the student still has to do before the forecast can be committed.
function nextStepHint() {
  if (!state.formula && !state.distribution) return "Choose both levers, then make your forecast.";
  if (!state.formula) return "Next, choose an allocation formula.";
  if (!state.distribution) return "Next, choose how the Captain takes his share.";
  const needsNet = !Number.isFinite(state.predictionNet);
  if (!state.predictionStatus) {
    return "Next, predict how the crew will react" + (needsNet ? " and the Captain's net gold." : ".");
  }
  return needsNet ? "Next, predict the Captain's net gold."
    : "Forecast entered. Commit when you are ready to reveal the audit.";
}

function updateFinalizeButton() {
  const ready = state.formula && state.distribution && state.predictionStatus && Number.isFinite(state.predictionNet);
  $("finalizeBtn").disabled = !ready || state.committed;
  $("finalizeHint").textContent = state.committed
    ? "This attempt is committed. Start a new recorded attempt to try another strategy."
    : nextStepHint();
}

function updateCommitReadiness() {
  state.predictionStatus = $("predictionStatus").value || null;
  const raw = $("predictionNet").value;
  const invalid = !$("predictionNet").validity.valid;
  $("predictionNet").setAttribute("aria-invalid", String(invalid));
  state.predictionNet = invalid || raw === "" ? null : Number(raw);
  updateFinalizeButton();
  if (invalid) $("finalizeHint").textContent = "Enter a whole number from 0 to 100000 without commas.";
}

/* --------------------------- Results and reveal --------------------------- */

function predictionLabel(status) {
  return {
    safe: "Pass",
    "top-heavy": "Top-Heavy pass",
    mutiny: "Mutiny (fail)",
  }[status] || "No forecast entered";
}

function renderPredictionCheck(result) {
  $("predictionCheckBody").innerHTML = `
    <tr><th scope="row">Audit</th><td>${predictionLabel(state.predictionStatus)}</td><td>${predictionLabel(result.status)}</td></tr>
    <tr><th scope="row">Net gold</th><td>${fmtGP(state.predictionNet)}</td><td>${fmtGP(result.distribution.net)}</td></tr>
  `;
}

function renderAllocationTable(result) {
  const alloc = result.allocation;
  const rows = Object.keys(CREW).map((key) => ({
    who: CREW[key].name,
    gross: alloc.gross[key],
    adj: key === alloc.minimumRecipient ? alloc.topHeavyAdjustment : key === alloc.fundingRecipient ? -alloc.topHeavyAdjustment : 0,
    final: alloc.finalAlloc[key],
    hce: CREW[key].hce,
  }));
  $("resultAllocBody").innerHTML = rows.map((r) => `
    <tr class="${r.hce ? "row-hce" : ""}">
      <th scope="row">${r.who}</th><td>${gold(r.gross)}</td><td>${gold(r.adj)}</td><td><strong>${gold(r.final)}</strong></td>
    </tr>
  `).join("") + `
    <tr class="row-total"><th scope="row">HCE total</th><td>${gold(alloc.hceGross)}</td><td>${gold(-alloc.topHeavyAdjustment)}</td><td><strong>${gold(alloc.hceFinal)}</strong></td></tr>
  `;
}

function renderCaptainTable(result) {
  const alloc = result.allocation;
  const dist = result.distribution;
  const captainRows = [
    ["Captain's allocation", fmtGP(alloc.finalAlloc.captain)],
    [dist.deductionLabel, "−" + fmtGP(dist.deduction).replace("−", "")],
    ["<strong>Captain's Net Gold</strong>", `<strong>${fmtGP(dist.net)}</strong>`],
  ];
  $("resultCaptainBody").innerHTML = captainRows.map(([a, b]) => `<tr><td>${a}</td><td style="text-align:right;">${b}</td></tr>`).join("");
}

function explainResult({ allocation: a, distribution: d }) {
  const gross = fmtPct(a.hcePctGross);
  const limit = fmtPct(BASE_SCENARIO.mutinyThreshold);
  const minimum = fmtGP(BASE_SCENARIO.minimumContribution);
  const reasons = [];
  if (!a.topHeavy) {
    reasons.push(`The Captain and First Mate together received ${gross} of the gold. Only a share above ${fmtPct(BASE_SCENARIO.topHeavyThreshold)} triggers a Top-Heavy warning.`);
  } else if (!a.topHeavyAdjustment) {
    reasons.push(`The Captain and First Mate’s combined share of ${gross} triggered a warning but stayed below the ${limit} mutiny threshold. The Swabs already met the ${minimum} minimum, so no adjustment was needed.`);
  } else {
    reasons.push(`The Captain and First Mate initially claimed ${gross} of the gold. The Captain had to transfer ${fmtGP(a.topHeavyAdjustment)} to the Swabs to meet the ${minimum} minimum.`);
    const final = fmtPct(a.hcePctFinal);
    if (a.mutiny) {
      reasons.push(`The officers still claimed ${final}, enough to trigger mutiny. The plan failed nondiscrimination because too much went to the highly compensated employees. The Captain forfeited the entire ${fmtGP(d.deduction)} share.`);
      return reasons.join(" ");
    }
    reasons.push(`That brought the officers’ share down to ${final}, below the ${limit} mutiny threshold.`);
  }
  reasons.push(d.distributionKey === "bury"
    ? `The rollover cost the Captain a ${fmtGP(d.deduction)} custodial fee.`
    : `The 10% early distribution penalty cost the Captain ${fmtGP(d.deduction)}.`);
  return reasons.join(" ");
}

function renderResults(result) {
  const { allocation, distribution, status } = result;
  const headline = $("resultHeadline");
  const kind = { safe: "win", "top-heavy": "ok", mutiny: "bad" }[status];
  headline.className = "result-headline result-headline--" + kind;
  headline.textContent = {
    safe: "Your plan passed without a Top-Heavy warning.",
    "top-heavy": "Your plan passed with a Top-Heavy warning.",
    mutiny: "Mutiny! Your plan failed.",
  }[status];
  $("netGold").textContent = fmtGP(distribution.net);
  $("goldUse").textContent = allocation.mutiny ? "The Captain forfeited the entire share."
    : distribution.distributionKey === "bury" ? "Held for retirement. No cash available for repairs."
    : "Available now for ship repairs";
  $("ruleEvidence").textContent = explainResult(result);
  $("resultMath").open = false;
  $("attemptLabel").textContent = "Attempt " + state.attemptNumber + " · " + selectedChoicesText();
  $("allocationHeading").textContent = allocation.mutiny ? "Rejected proposal (GP)" : "Crew allocation (GP)";
  renderPredictionCheck(result);
  renderAllocationTable(result);
  renderCaptainTable(result);
  const other = result.distribution.distributionKey === "bury" ? "tortuga" : "bury";
  const alternate = computeDistribution(allocation, other);
  $("alternative").textContent = allocation.mutiny
    ? "Changing the distribution alone would still leave the Captain with 0 GP."
    : "With the same distribution among the crew, " + (other === "bury" ? "a rollover would leave " : "a cash payment would provide ") +
      fmtGP(alternate.net) + (other === "bury" ? " for retirement." : " for repairs today.");
}

/* --------------------------- Discussion summary --------------------------- */

function formatAttempt(record, index) {
  const { allocation: a, distribution: d, status } = record.result;
  const { cash, retirement } = proceeds(record.result);
  const crew = a.finalAlloc;
  return [
    "Attempt " + (index + 1) + " | " + FORMULAS[a.formulaKey].label + " | " + DISTRIBUTIONS[d.distributionKey].label,
    "Forecast " + predictionLabel(record.predictionStatus) + ", " + fmtGP(record.predictionNet) +
      " | Actual " + predictionLabel(status) + ", " + fmtGP(d.net) + " net",
    "HCE share " + fmtPct(a.hcePctGross) +
      (a.topHeavyAdjustment ? " before the transfer, " + fmtPct(a.hcePctFinal) + " after" : "") +
      " | Captain to Swabs " + fmtGP(a.topHeavyAdjustment),
    (a.mutiny ? "Rejected proposal" : "Allocation") + " (GP) | Captain " + gold(crew.captain) +
      ", First Mate " + gold(crew.mate) + ", Swabs " + gold(crew.swabs) + ", Deckhands " + gold(crew.deckhands),
    (a.mutiny ? "Forfeit " : "Charge ") + fmtGP(d.deduction) +
      " | Cash now " + fmtGP(cash) + " | Retirement " + fmtGP(retirement),
  ].filter(Boolean).join("\n");
}

function buildDiscussionSummary() {
  return "CUTLASSES & COMPENSATION | 100,000 GP\n\n" + state.attempts.map(formatAttempt).join("\n\n");
}

function renderSummary() {
  $("summary").textContent = buildDiscussionSummary();
  hide("summaryFallback");
  hide("fallbackLabel");
  showCopyStatus("");
}

function showCopyStatus(msg) {
  $("copyStatus").textContent = msg;
}

async function copyDiscussionSummary() {
  const summary = buildDiscussionSummary();
  renderSummary();
  trackEvent("copy-summary", "Requested summary copy");
  try {
    await navigator.clipboard.writeText(summary);
    showCopyStatus("Summary copied. Paste it into the discussion board.");
  } catch (err) {
    const fallback = $("summaryFallback");
    const label = $("fallbackLabel");
    fallback.value = summary;
    fallback.classList.remove("hidden");
    label.classList.remove("hidden");
    fallback.focus();
    fallback.select();
    showCopyStatus("Clipboard copy was blocked. Copy the text from the box below.");
  }
}

/* --------------------------- Wiring --------------------------- */

function resetCurrentAttempt(startNewAttempt = false) {
  if (startNewAttempt) state.attemptNumber += 1;
  state.formula = null;
  state.distribution = null;
  state.predictionStatus = null;
  state.predictionNet = null;
  $("predictionNet").removeAttribute("aria-invalid");
  state.committed = false;
  document.querySelectorAll('input[name="formula"]').forEach((el) => { el.checked = false; });
  document.querySelectorAll('input[name="distribution"]').forEach((el) => { el.checked = false; });
  $("predictionStatus").value = "";
  $("predictionNet").value = "";
  $("returnToSummaryBtn").classList.toggle("hidden", state.attempts.length === 0);
  updatePredictionPanel();
  updateFinalizeButton();
}

// Leave an unstarted replay without recording it and restore the page as it
// was before the replay: the last audit and the summary. The next replay
// reuses the attempt number this one would have taken.
function returnToSummary() {
  if (state.attempts.length === 0) return;
  trackEvent("return-to-summary", "Left a replay without recording it");
  resetCurrentAttempt();
  state.attemptNumber = state.attempts.length;
  state.committed = true;
  updateFinalizeButton();
  hide("sec-game");
  show("sec-results");
  renderSummary();
  openSection("sec-summary");
}

function commitAttempt() {
  if (state.committed || !state.formula || !state.distribution || !state.predictionStatus || !Number.isFinite(state.predictionNet)) return;
  const result = evaluatePlan(state.formula, state.distribution);
  state.committed = true;
  state.attempts.push({
    result, predictionStatus: state.predictionStatus, predictionNet: state.predictionNet,
  });
  saveAttempts();
  trackEvent("complete", "Revealed audit");
  renderResults(result);
  hide("sec-game");
  openSection("sec-results", $("resultHeadline"));
}

/* --------------------------- Surviving a refresh --------------------------- */

const SAVE_KEY = "cutlasses-attempts-v1";

// Keep only what the student entered. Results are worked out again on return.
function saveAttempts() {
  try {
    sessionStorage.setItem(SAVE_KEY, JSON.stringify(state.attempts.map((record) => ({
      formula: record.result.allocation.formulaKey,
      distribution: record.result.distribution.distributionKey,
      predictionStatus: record.predictionStatus,
      predictionNet: record.predictionNet,
    }))));
  } catch (e) {
    /* storage blocked: the activity still works, but a refresh starts over */
  }
}

function loadAttempts() {
  try {
    const entries = JSON.parse(sessionStorage.getItem(SAVE_KEY)) || [];
    return entries.map(({ formula, distribution, predictionStatus, predictionNet }) => {
      if (!["safe", "top-heavy", "mutiny"].includes(predictionStatus) || !Number.isFinite(predictionNet)) {
        throw new Error("Unreadable saved attempt");
      }
      return { result: evaluatePlan(formula, distribution), predictionStatus, predictionNet };
    });
  } catch (e) {
    return [];
  }
}

// After a refresh, show the last audit and the summary of every finished attempt.
function restoreAttempts() {
  const attempts = loadAttempts();
  if (attempts.length === 0) return;
  const { result, predictionStatus, predictionNet } = attempts[attempts.length - 1];
  Object.assign(state, {
    attempts, predictionStatus, predictionNet,
    formula: result.allocation.formulaKey,
    distribution: result.distribution.distributionKey,
    attemptNumber: attempts.length,
    committed: true,
  });
  renderResults(result);
  renderSummary();
  hide("sec-welcome");
  show("sec-results");
  show("sec-summary");
  // The counter loads separately, so wait for it.
  window.addEventListener("load", () => trackEvent("resume", "Returned after a refresh"));
}

// The second click of a double-click can land on a button that the first click
// has just brought under the pointer. Only the first click counts.
function onFirstClick(id, handler) {
  $(id).addEventListener("click", (event) => {
    if (event && event.detail > 1) return;
    handler();
  });
}

function openSection(id, target = $(id).querySelector("h2")) {
  show(id);
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  $(id).scrollIntoView({ block: "start", behavior: "instant" });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('input[name="formula"]').forEach(input => {
      const shares = FORMULAS[input.value].shares;
      const line = document.createElement("span");
      line.className = "choice-row__sub split";
      line.textContent = Object.entries(shares)
        .map(([key, share]) => CREW[key].name + " " + Math.round(100 * share) + "%").join(", ");
      input.nextElementSibling.appendChild(line);
    });

    $("beginBtn").addEventListener("click", () => {
      trackEvent("start", "Set sail (began game)");
      // A browser can refill the choices when a tab is reopened, without telling the script.
      resetCurrentAttempt();
      hide("sec-welcome");
      openSection("sec-game");
    });

    document.querySelectorAll('input[name="formula"]').forEach((el) => {
      el.addEventListener("change", () => {
        state.formula = el.value;
        updatePredictionPanel();
        updateCommitReadiness();
      });
    });

    document.querySelectorAll('input[name="distribution"]').forEach((el) => {
      el.addEventListener("change", () => {
        state.distribution = el.value;
        updatePredictionPanel();
        updateCommitReadiness();
      });
    });

    $("predictionStatus").addEventListener("change", updateCommitReadiness);
    $("predictionNet").addEventListener("input", updateCommitReadiness);
    $("finalizeBtn").addEventListener("click", commitAttempt);
    $("returnToSummaryBtn").addEventListener("click", returnToSummary);

    const playAgain = () => {
      trackEvent("play-again", "Started a new recorded attempt");
      hide("sec-results");
      hide("sec-summary");
      resetCurrentAttempt(true);
      openSection("sec-game");
    };
    onFirstClick("playAgainBtn", playAgain);
    onFirstClick("summaryPlayAgainBtn", playAgain);

    onFirstClick("toSummary", () => {
      renderSummary();
      openSection("sec-summary");
    });

    $("copyBtn").addEventListener("click", copyDiscussionSummary);
    $("printBtn").addEventListener("click", () => window.print());

    updatePredictionPanel();
    updateFinalizeButton();
    restoreAttempts();
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    BASE_SCENARIO,
    CREW,
    FORMULAS,
    DISTRIBUTIONS,
    computeGrossAllocation,
    evaluateTopHeavy,
    applyMinimumContribution,
    evaluateNondiscrimination,
    computeAllocation,
    computeDistribution,
    evaluatePlan,
    proceeds,
  };
}
