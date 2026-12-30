# Accessibility Conformance Report

**Product:** Cutlasses & Compensation, West Texas A&M University, Paul and Virginia Engler College of Business
**Version:** Single voyage with eight outcomes and expandable calculations in Final Reckoning
**Report date:** 2026-12-16
**Assessment:** The tested activity supports WCAG 2.2 and WCAG 2.1 at Levels A and AA, including the separate 2.1 parsing check. This assessment covers the activity through copying its summary. It excludes the course platform and external hosting.

## Methods and limits

- Reviewed the source against the W3C WCAG 2.1 and 2.2 Recommendations. Checked HTML structure, unique IDs, accessible roles, labels and calculated contrast.
- Ran Edge 159 with Playwright at eight widths from 320 to 1366 CSS pixels. Tested keyboard and emulated touch, 200% root text sizing, increased text spacing, replay, print and blocked clipboard recovery. External requests were blocked.
- Axe found no A or AA violations at 320 and 1366 pixels across all screens, including both states of Show the math. Reviewed narrow tables visually. No physical phone, screen reader or student testing was performed.

## WCAG 2.1 conformance

Related criteria share a row when the evidence applies to all of them. Supports means the assessment found no failure. Not Applicable means the activity has no relevant content or action.

| SC | Criterion | Level | Status | Evidence |
|----|------|-------|--------|-------|
| 1.1.1 | Non-text Content | A | Supports | The seal has alternative text. Assistive technology skips the ornament. |
| 1.2.1–1.2.5 | Time-based media | A, AA | Not Applicable | No audio or video. |
| 1.3.1–1.3.3 | Structure, sequence and cues | A | Supports | Landmarks, named radio groups, visible splits and table headers identify relationships. Instructions use names and numbers. |
| 1.3.4 | Orientation | AA | Supports | No orientation lock. Panels stack at narrow widths. |
| 1.3.5 | Input purpose | AA | Not Applicable | No personal information fields. |
| 1.4.1 | Use of Color | A | Supports | Verdicts, predictions and amounts appear in words and numbers. |
| 1.4.2 | Audio Control | A | Not Applicable | No audio. |
| 1.4.3 | Contrast | AA | Supports | Text meets the applicable ratios. See measured pairs below. |
| 1.4.4 | Resize Text | AA | Supports | At double root text size the content wraps and controls remain available. |
| 1.4.5 | Images of Text | AA | Supports | Live text throughout. The seal identifies the institution. |
| 1.4.10 | Reflow | AA | Supports | The three-column forecast and expanded calculations fit at 320 CSS pixels without horizontal scrolling. |
| 1.4.11 | Non-text Contrast | AA | Supports | Visible input boundaries, checked states and focus rings exceed 3 to 1. |
| 1.4.12 | Text Spacing | AA | Supports | Tested line height 1.5, paragraph spacing 2 em, letter spacing 0.12 em and word spacing 0.16 em. |
| 1.4.13 | Hover or Focus | AA | Not Applicable | Persistent option descriptions replace hover panels. |
| 2.1.1–2.1.2 | Keyboard and traps | A | Supports | Tab and arrows navigate the controls. Enter opens Show the math, Space closes it and Tab moves to the summary button. |
| 2.1.4 | Character shortcuts | A | Not Applicable | No single-character shortcuts. |
| 2.2.1–2.2.2 | Timing and motion | A | Not Applicable | No deadline, automatic scrolling content or timed update. |
| 2.3.1 | Flashes | A | Supports | No flashing content. |
| 2.4.1–2.4.3 | Bypass, title and focus order | A | Supports | Skip link and page title. Starting, committing, retrying and opening the summary move focus to the new content. |
| 2.4.4 | Link Purpose | A | Supports | The skip link names its destination. |
| 2.4.5 | Multiple Ways | AA | Not Applicable | One page in a linear process. |
| 2.4.6–2.4.7 | Headings, labels and focus | AA | Supports | Descriptive headings and labels. Visible focus outlines include the full radio row. |
| 2.5.1–2.5.3 | Gestures, cancellation and label in name | A | Supports | Native click activation, single taps and visible labels in accessible names. |
| 2.5.4 | Motion Actuation | A | Not Applicable | No device motion commands. |
| 3.1.1 | Page language | A | Supports | Root language is English. |
| 3.1.2 | Language of parts | AA | Not Applicable | English throughout. |
| 3.2.1–3.2.2 | Focus and input | A | Supports | Selecting a split updates readiness. Only an explicit commitment reveals the audit. |
| 3.2.3–3.2.4 | Consistency | AA | Supports | Same controls and terms throughout a single page. |
| 3.3.1–3.3.2 | Errors and labels | A | Supports | Labelled forecasts, disabled commit until ready, descriptive status and invalid state. |
| 3.3.3 | Error Suggestion | AA | Supports | The hint gives the whole-number range. A wrong prediction remains a valid entry. |
| 3.3.4 | Error Prevention | AA | Not Applicable | No transactions, course submissions, grades or stored user records. |
| 4.1.1 | Parsing | A | Supports | Checked nesting, closing order, attributes and duplicate IDs. Retained for WCAG 2.1 only. |
| 4.1.2 | Name, Role, Value | A | Supports | Native details and summary expose the disclosure state. Headings name all three result tables. |
| 4.1.3 | Status Messages | AA | Supports | Readiness and copy feedback use live status. Clipboard denial focuses a labelled, selected text field. |

## Additional WCAG 2.2 criteria

| SC | Criterion | Level | Status | Evidence |
|----|------|-------|--------|-------|
| 2.4.11 | Focus Not Obscured | AA | Supports | No overlays or sticky headers. The verdict and summary receive visible focus. |
| 2.5.7 | Dragging Movements | AA | Supports | Every action works without dragging. |
| 2.5.8 | Target Size | AA | Supports | Radio labels, buttons, form fields and Show the math provide targets at least 24 by 24 CSS pixels. |
| 3.2.6 | Consistent Help | A | Not Applicable | No repeated help mechanism. |
| 3.3.7 | Redundant Entry | A | Not Applicable | Replay is optional. Each new choice calls for its own forecast. Refreshing the page keeps finished attempts. |
| 3.3.8 | Accessible Authentication | AA | Not Applicable | No authentication. |

## ADA Title II

The U.S. Department of Justice’s April 2024 Title II rule adopts WCAG 2.1 Level AA as the technical standard for state and local government web content. The assessment supports that standard for the activity in the scope described above.

## Measured contrast

Ratios use WCAG relative luminance. The minimum is 4.5 to 1 for ordinary text and 3 to 1 for the final three non-text indicators.

| Element | Foreground | Background | Ratio | Result |
|---------|-----------|-----------|-------|--------|
| Body | #2c2416 | #f5efe0 | 13.35 | Pass |
| Heading | #1e1609 | #fdfaf4 | 17.17 | Pass |
| Ledger note | #7a6040 | #fffdf6 | 5.77 | Pass |
| Audit tagline | #7a6040 | #f9f3e1 | 5.30 | Pass |
| Selected option details | #5a4a30 | #f3e6c8 | 6.90 | Pass |
| Selected shares | #5C0025 | #f3e6c8 | 11.45 | Pass |
| Pass | #1e3d28 | #eaf2ea | 10.49 | Pass |
| Warning | #5a3e00 | #f9f0dc | 8.72 | Pass |
| Mutiny | #4a1010 | #f7e9e9 | 12.96 | Pass |
| Net gold and Show the math | #5C0025 | #fdfaf4 | 13.60 | Pass |
| Real-world qualification | #5a4a30 | #fdfaf4 | 8.20 | Pass |
| Copy status | #2d5a3d | #fdfaf4 | 7.63 | Pass |
| Summary | #3a2e1c | #fdf8ee | 12.50 | Pass |
| Footer | #6e655a | #f5efe0 | 4.98 | Pass |
| Masthead secondary | #6b6b6b | #ffffff | 5.33 | Pass |
| Primary button | #f5efe0 | #5C0025 | 12.35 | Pass |
| Input border | #7a6a45 | #fffdf8 | 5.20 | Pass |
| Focus ring | #5C0025 | #f5efe0 | 12.35 | Pass |
| Button focus | #8a6a1a | #fdfaf4 | 4.85 | Pass |
