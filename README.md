# Cutlasses & Compensation: An ERISA Compliance Game on the High Seas

**[Launch the interactive activity](https://financeprofessormckee.github.io/Cutlasses-and-Compensation-Activity/)**

A pirate crew has captured 100,000 gold pieces, and the student, as Quartermaster, must divide the pool under the Brethren's Code. The Captain wants money for ship repairs now and savings for retirement. The crew wants a fair share. The student picks an allocation formula and a way for the Captain to take the money, predicts the audit result, and then sees whether the plan passes or the crew mutinies.

## Educator Guide: Classroom Integration

The game supports a unit on **qualified retirement plans and profit sharing**. Students should already know what highly compensated employees (HCEs) are. One voyage takes 10 to 15 minutes. Replay is optional.

### What students learn

* **Allocation formulas.** Students compare simplified examples of standard pro-rata, permitted disparity and age-weighted profit sharing with an "Officers' Premium" proposal that favors the Captain and First Mate.
* **Top-heavy rules.** When HCEs take more than 60% of the pool, the plan is top-heavy and the Swabs must receive a minimum contribution, funded out of the Captain's share.
* **Nondiscrimination.** If HCEs still hold 70% or more after the top-heavy fix, the plan fails. The crew throws the Quartermaster overboard and the Captain gets nothing.
* **Cash-out versus rollover.** The Captain is 55. Taking cash now loses 10% to an early-withdrawal penalty, while a rollover keeps more of the money for retirement and leaves none for repairs.

### Predict, then check

Before the audit opens, students forecast whether the plan will pass, pass as top-heavy, or fail, and estimate the Captain's net gold. The results screen compares that forecast with the calculation and shows which rule decided the outcome. No single choice is best: the right answer depends on whether the goal is the Captain's net gold, equal treatment, or protecting the lowest-paid crew. Asking students to name their goal and defend it makes a good discussion prompt.

### A simplified model

The percentages, the 60% and 70% lines, the 3,000 GP minimum and the penalty are classroom abstractions. They show the incentives behind the rules without applying the statutory formulas. The results screen says so.

### Sharing results

The summary screen lists every attempt with its forecast and result. Students can copy it as plain text or print it, then paste it into a discussion post and write their explanation there. A refresh keeps finished attempts, but closing the tab clears them, so copy the summary first.

### Accessibility

This activity has been audited against WCAG 2.2 Level AA, and against WCAG 2.1 Level AA including 4.1.1 Parsing. It conforms to both. The full conformance report, with measured contrast ratios and the ADA Title II statement, is in [ACCESSIBILITY.md](ACCESSIBILITY.md).

### Tests

Dependency-free Node tests cover the compliance engine in `app.js`, the audit screen, the discussion summary, and whether the rules printed in `index.html` match the ones the code applies. Run them from the repository root with `node tests/model-tests.cjs`.

### License and Citation

The source code for this web application is licensed under the [MIT License](LICENSE). You are free to use, modify, and distribute the software.

The pedagogical framing, narrative text, and specific simulation parameters (the "Cutlasses & Compensation" scenario) are the intellectual property of Eric McKee. If you use or adapt this simulation for your own courses, please cite this repository.

---
*Created by [Eric McKee](https://github.com/financeprofessormckee).*
