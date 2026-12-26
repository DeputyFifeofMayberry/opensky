# Plan: Windows drag, phase 1: the gesture

## Implementation rules

1. This plan decides what gets built and what counts as done. You decide how to build it.
2. Read the Intent and the Definition of done first. When something here is unclear or not predicted, they decide.
3. Run Step 1 before any edit. The one exception is a measurement-only script that Step 1 names, which must not change how the product behaves. Failures found in Step 1 are pre-existing. They are not regressions and are out of scope unless this plan says otherwise.
4. If the repo contradicts this plan, or a check fails in a way this plan does not predict: if the difference changes a requirement, a G line, or an Intent line, stop that step, record what you found, and report it. If it does not (a moved helper, a renamed file), adapt, log it under Deviations, and continue.
5. You may decide anything tactical that the Intent and requirements already settle, and log it under Deviations. Stop and ask before you change an Intent line, a G line, a requirement, a public name, a user-facing message, a dependency, or an S decision.
6. Do not game checks. Do not weaken or delete assertions, skip or disable tests, edit snapshots or expected output to match wrong behavior, add type or lint suppressions (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `# type: ignore`, `noqa`), loosen types to `any`, change test, lint, or build config that no requirement tells you to change, or mock away the behavior under test. Change what an existing test expects only if a step names that test. You may also fix its imports, calls, or setup when a requirement makes them wrong, without changing what it checks. Log that under Deviations. If a check cannot pass without one of these, stop and report.
7. Do not change anything listed under "Out of scope." List unrelated bugs or refactors you find as follow-ups in your report. Do not fix them.
8. If the repo has CONTEXT.md, use its terms for names, messages, and comments. If the code needs a term that is not there, report it. Do not add it.
9. Log every deviation under Deviations as you go. If this plan has a Progress section, add one line to it after each step.
10. Re-read this whole plan before you start the Validate step.
11. Verification loop. Run it in the Validate step. Do not hand the work back until it ends.
    1. Run every done check, then UAT if rule 12 applies, then every Strategic check line, on the current code.
    2. Fill the Verification table: one row per requirement, G line, and invariant, marked pass, fail, not checked, or waiting for user. Mark pass only with evidence you produced in this loop. A claim without output is not a pass. A done check whose only failures are the ones recorded in Step 1, and that no requirement or G line is meant to fix, counts as a pass. Name those failures in the evidence.
    3. For each fail or not checked row, find the cause, fix it inside rule 5's limits, and repeat the checks: all done checks, and every Strategic check line or UAT flow the fix could affect. When all pass and anything changed since the last full run, run all done checks and Strategic check lines once more in full.
    4. When every row passes or waits for the user, or nothing more can be fixed, get one independent review from an agent that did not build this. Give it this plan and the full diff since Step 1 (in split work, the full diff of all phases), and ask it to find any line that is not met. If you cannot start one, re-read the plan from the top against the diff yourself and say so in the report. Fix real findings and go back to 3. Any later review covers only the fixes. In split work, only the last phase does this review.
    5. The loop ends as "Complete" when every row passes and no review finding is open. A line marked "(user judges)" gets the result "waiting for user" and does not block this.
    6. The loop ends as "Not complete" when an item still fails after 3 fix attempts, a fix needs a rule 5 change, or a check cannot run. A stop under rule 4, 5, or 6 also ends here. First finish and check everything that does not depend on the blocked item. Never drop, reword, or skip a line to reach "Complete".
12. Autonomous UAT runs only in the Validate step, after every done check passes. Fix findings that break a requirement or a G line through the rule 11 loop, and re-run only the affected flows. All other findings, and any in an Out of scope area, go to follow-ups with their evidence and are not fixed. Never ask the user for manual testing during the build.
13. End with a report. Its first line is "Complete" (in a phase file, "Phase <N> complete") or "Not complete: <the lines that fail or were not checked, and why>". Then give the Verification table, the review result and what was fixed, UAT findings, deviations, follow-ups, lines waiting for the user to judge, and the manual UAT list. If the plan has a UAT charter and the result is "Complete", end with "Ready for manual UAT."

## Intent

- See `README.md` for the full Intent, Definition of done, S decisions and shared rules.
- This phase serves: G2, G4, G5, G6, G9, G11.
- Must not break: I1, I2, I3.

## Definition of done

None. This phase is proven by its requirements.

## Goal

- Build: a safe press, move and release that nothing calls yet.
- Branch: `feat/windows-drag`

## Context

Feature:
- Current behavior: Opensky can only send a complete click. It can't hold a button while it moves.
- Expected behavior: One tested drag gesture exists, with safe release on every way out.

## Requirements

- R1: A drag sends one press at the start, moves through points in between, and sends one release at the end. Serves: G2, I3. Check: `test/pointer.test.js`.
- R2: The person's hand can't change the path. Serves: G9. Check: `test/pointer.test.js` and `windows-drag`.
- R3: A normal drag holds the button for at most 1 second. Serves: G9. Check: `test/pointer.test.js` and the time printed by `windows-drag`.
- R4: After Stop, an error or a change of window, it returns to the start and releases within 0.2 seconds. The dragged window coming forward doesn't count as a change. Serves: G4. Check: `test/pointer.test.js` and the time printed by `windows-drag`.
- R5: If the person clicks, it sends no more movement, leaves the button released and throws "Paused · You took control". Serves: G5. Check: `test/pointer.test.js` and `windows-drag`.
- R6: If the release is refused, it retries only the release for up to 1 second. Then it throws "Paused · Windows didn’t let go of the mouse button. Click once to let go." Serves: G6, I2. Check: `test/pointer.test.js` with a fake refusal.
- R7: It presses nothing if the app at either point has more rights than Opensky (ACT-8 in `PRODUCT.md`). Serves: project rule. Check: driver test.
- R8: It waits while the person holds a button, as a click does (ACT-5 in `PRODUCT.md`). Serves: project rule. Check: `test/pointer.test.js`.
- R9: With swapped mouse buttons, it sends and reads the correct button. Serves: G11. Check: `test/input-guard.test.js`.
- R10: Quitting Opensky during a drag releases the button. Serves: I2. Check: `test/pointer.test.js`.
- R11: Existing click and scroll tests pass unchanged. Serves: I1. Check: `node --test`.

## Examples

- Do: on Stop, move to the start, then release. Not: release at the current point, as #791 does.

## Interface

| File | Name | Kind | Change | Contract (inputs, outputs, or shape) | Purpose |
|---|---|---|---|---|---|
| `app/pointer.js` | `Pointer.drag(from, to, { check, signal })` | method | new | Resolves after the release, or throws a message above | The gesture |
| `app/native.js` | `hold(point)` | driver function | new | Presses the main button at a point | Start |
| `app/native.js` | `letGo()` | driver function | new | Releases it. Returns true or false | End |
| `app/native.js` | `holding()` | driver function | new | Returns whether the main button is down | Notice the person's click |
| `app/native.js` | `rootAt(point)` | driver function | new | The top-level window at a point, or null | Compare windows |
| `scripts/windows-drag.js` | real-input check | script | new | Refuses to run without `OPENSKY_REAL_INPUT=1` | Real proof |
| `scripts/run-window.js` | allowed names | script | modify | Adds `windows-drag` | Launcher |

Affected call sites, in order:
1. `app/main.js`: the `will-quit` handler

## Decisions made

- D9 (T): Use the Windows input functions already in `app/native.js`. No new dependency.
- D10 (T): Slow window and focus checks run before the press. Only fast checks run while the button is held, so R4 can be met.
- D11 (T): The retry limit in R6 is outside the 1 second limit in R3. It applies only when Windows refuses the release.

## Out of scope

- The AI tool, approval questions and `execute`.
- Releasing the button after a force-close. Opensky can't do that.

## Riskiest assumption

- Going back to the start leaves items in place, and Opensky can notice the person's click while it holds the same button. Tested by step 2.

## Steps

1. Baseline: confirm the branch and a clean working tree, then run every done check. Expected on Windows: 1,850 pass, 10 skipped, 0 fail. Check: output shown.
2. Tracer: write failing tests for R1, R4 and R5, then the gesture and the real script. With consent, run the script on its own window: canvas, slider, text, drop area and window edge. If an item doesn't stay in place after Stop, stop and report. Check: those tests pass, the script passes, and all other tests give the Step 1 result.
3. Write failing tests for R2, R3 and R6 to R10. Check: new tests fail for the expected reason. All other tests give the Step 1 result.
4. Build R2, R3 and R6 to R10. Check: all tests pass, and the script passes again with consent.
5. Validate: run the verification loop in rule 11 until it ends. Check: the Verification table is full, with evidence in every row.

## Done checks

- [ ] `npx prettier --check app scripts test "design/*.html" "design/*.json" package.json` passes
- [ ] `node --test` passes (run at the same time as the line above)
- [ ] `npm run smoke` passes, run alone
- [ ] `node scripts/run-window.js windows-drag` passes with `OPENSKY_REAL_INPUT=1`, run alone and with consent
- [ ] Every requirement has a passing test or shown result

## Strategic check

- None. No G line becomes fully true in this phase.

## UAT

UAT: none (runs in the last phase)

## Deviations

| Step | What differed | What you did | Intent still met? |
|---|---|---|---|
| 1 | `npm run smoke` failed 3 of 3 times before any edit. Windows didn't give a window the keyboard, or the test saw typing. | Recorded it as pre-existing. In Validate, compared it with the untouched commit. | Yes |
| 1 | This PC has Node 26.15. `AGENTS.md` asks for Node 24. | Used Node 26.15 for every check. | Yes |
| 2 | The pin (R2), the time limit (R3) and the wait (R8) are part of the smallest safe gesture. | Built them in step 2, so their step 3 tests passed at once. | Yes |
| 2 | Resizing a window blocks the process that owns it. | The real script shows its window in one process and drags from another. | Yes |
| 2 | The first real run stopped on a script error, before any input. | Fixed the script and asked again. | Yes |
| 4 | `hold(point)` sees only the start, but R7 covers both ends. | It is `hold(point, end)`. It checks the rights at both ends right before the press. | Yes |
| 4 | `holding()` can't notice a right click, or a second press of the main button. | The gesture also compares `driver.clicks()`, which exists already. | Yes |
| 4 | R10 needs something that `will-quit` can call without waiting. | Added `Pointer.letGo()`. It goes back to the start and tries the release once. | Yes |
| 4 | R9 names `test/input-guard.test.js`, but the button choice was in the driver. | Added `mainButton(swapped)` to `app/input-guard.js`. | Yes |
| 4 | The fake `SendInput` in `test/windows-rights.test.js` kept events that weren't sent. | It now keeps only the sent ones. No existing check changed. | Yes |

## Verification

| Item | Result (pass, fail, not checked, waiting for user) | Evidence |
|---|---|---|
| R1, I3 | pass | `pointer.test.js`: one press, points on the line, one release. `windows-drag` counts 1 press and 1 release in each drag. |
| R2, G9 (part) | pass | `pointer.test.js`. `windows-drag`: with a pushed mouse, the path is off by at most 0.8 pixels. |
| R3, G9 (part) | pass | `pointer.test.js`, also with a 400 ms stall. `windows-drag`: longest hold 518 ms. |
| R4, G4 (part) | pass | `pointer.test.js`. `windows-drag`: slowest release 50 ms after Stop, and 5 of 5 items stayed in place. A window behind another came forward and the drag went on. |
| R5, G5 (part) | pass | `pointer.test.js`. `windows-drag`: stayed at 158, 186 with the button up. |
| R6, G6, I2 | pass | `pointer.test.js` with a fake refusal. `windows-rights.test.js`: a dropped release isn't taken for one. |
| R7 | pass | `windows-rights.test.js`: nothing sent with such an app at the start, at the end or in front. |
| R8 | pass | `pointer.test.js` |
| R9, G11 (part) | pass | `input-guard.test.js` and `windows-rights.test.js`. Not tried with really swapped buttons. |
| R10, I2 | pass | `pointer.test.js`. Not tried by quitting the real app during a drag. |
| R11, I1 | pass | `node --test`: 1,865 pass, 10 skipped, 0 fail. Baseline: 1,850 pass, 10 skipped, 0 fail. |
| G2 (part) | pass | `windows-drag`: slider at 80, text "across these" selected, width 700 to 580, item dropped once. |
| Done check: prettier | pass | All matched files use Prettier code style |
| Done check: `windows-drag` | pass | Exit 0, with consent |
| Done check: `npm run smoke` | fail | "Timeout waiting for a click on the bar". The untouched commit fails at the same step, 3 of 3 times. Step 1 recorded other focus failures, so this one isn't exempt. A temporary copy with this change that skipped only that step passed to the end, including quitting. |

## Progress

- 2026-12-26: Steps 1 to 5 done. Next: one `npm run smoke` that passes on a PC where Windows gives the test window the keyboard, then phase 2.
