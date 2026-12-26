# Plan: Windows drag, phase 2: the checks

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
- This phase serves: G3, G7, G8, G10, G11.
- Must not break: I1, I3.

## Definition of done

None. This phase is proven by its requirements.

## Goal

- Build: the drag step, its validation and its safety checks. The AI still can't see it.
- Branch: `feat/windows-drag`

## Context

Feature:
- Current behavior: The tool has no drag step, and the safety checks look at one point.
- Expected behavior: A drag step is validated, and every check covers the start and the end.

## Requirements

- R1: `x`, `y`, `toX` and `toY` must all be from 0 to 1000, and the two points must differ. Otherwise the whole batch is refused before step 1. Serves: G8. Check: `test/drag.test.js`.
- R2: `drag`, `toX` and `toY` appear in the tool only when `client.drag === true`. Without it, the tool is identical to today's. Serves: G11, I1. Check: `test/drag.test.js`.
- R3: The tool text tells the AI to use effect `move` when a drag moves a file, message, event or card. Serves: G3. Check: `test/drag.test.js`.
- R4: A drag after a change needs a new picture first. So does any click after a drag. Serves: G7. Check: `test/drag.test.js`.
- R5: In a close-up, both points are mapped to the full screen, and a point outside the close-up is refused. Serves: G8. Check: `test/zoom.test.js`.
- R6: Both ends must match the AI's picture before a question, after it, and right before the press. Serves: G7. Check: `test/control-guard.test.js`.
- R7: A drag never uses the direct button press that some clicks use. Serves: G3. Check: `test/control-guard.test.js`.
- R8: On the default setting it asks in the four G3 cases, and when the app at either end is unknown. Serves: G3. Check: `test/approval.test.js`.
- R9: "Every click and keystroke" always asks. "Never" doesn't. Saved workflows still ask (ASK-11 in `PRODUCT.md`). Serves: G3. Check: `test/approval.test.js`.
- R10: If neither end changed, the result says that Opensky isn't sure, and the same drag is blocked. Serves: G10, I3. Check: `test/control-guard.test.js`.

## Examples

- Input: `{"action":"drag","x":320,"y":340,"toX":680,"toY":720,"effect":"none"}` inside Paint. Output: no question on the default setting.
- Input: the same step from File Explorer to Chrome. Output: a question.

## Interface

| File | Name | Kind | Change | Contract (inputs, outputs, or shape) | Purpose |
|---|---|---|---|---|---|
| `app/commands.js` | `modelTool`, `validate`, `mutates`, `nextLook`, `repeats` | function | modify | Accept `{action:"drag", x, y, toX, toY, effect}` | The step |
| `app/zoom.js` | `translate` | function | modify | Maps both points | Close-ups |
| `app/controls/front.js` | `appOf(window)` | function | new | Returns `{id, name}` for any window, or null | Name both apps |
| `app/controls/cost.js` | `cost(step, { item, app, ends })` | function | modify | `ends` is `{from, to, same}`: two `appOf` results, and whether the windows match | Decide to ask |
| `app/controls/guard.js` | `needsReview`, `signature`, `before`, `recheck`, `after` | function, method | modify | Check both ends | Safety |

Affected call sites, in order:
1. `app/controls/guard.js:Guard.before`, which calls `cost`
2. `app/gemini.js`, `app/realtime.js` and `app/zoom.js`, which call `modelTool`

## Decisions made

- D12 (T): `fromX` and `fromY` aren't accepted as other names. The error hint tells the AI the right names.
- D13 (T): Reuse `patchMatches` once for each end. No new picture comparison.

## Out of scope

- The action list and prompt in `app/local-vision.js`.
- A drag inside another app's "Open file" window counts as an ordinary drag.

## Riskiest assumption

- The app of a window that isn't in front can be named reliably. Tested by step 2.

## Steps

1. Baseline: confirm the branch and a clean working tree, then run every done check. Check: output shown.
2. Tracer: write the failing test for R8 with File Explorer behind another window, then make it pass. Also show `appOf` naming a real window that isn't in front. Check: the test passes, and all other tests give the Step 1 result.
3. Write failing tests for the other requirements. Reuse #791's tests where they match this plan. Check: new tests fail for the expected reason, except the "identical tool" test in R2, which may pass.
4. Build R1 to R5. Check: their tests pass, and existing tests give the Step 1 result.
5. Build R6, R7, R9 and R10. Check: their tests pass, and existing tests give the Step 1 result.
6. Validate: run the verification loop in rule 11 until it ends. Check: the Verification table is full, with evidence in every row.

## Done checks

- [ ] `npx prettier --check app scripts test "design/*.html" "design/*.json" package.json` passes
- [ ] `node --test` passes (run at the same time as the line above)
- [ ] Every requirement has a passing test or shown result

## Strategic check

- None. No G line becomes fully true in this phase.

## UAT

UAT: none (runs in the last phase)

## Deviations

| Step | What differed | What you did | Intent still met? |
|---|---|---|---|
| 1 | This PC has Node 26.15. `AGENTS.md` asks for Node 24. | Used Node 26.15 for every check. | Yes |
| 2 | `cost` gets `ends`, but nothing gave the guard the windows. | Added the guard options `rootAt` and `appOf`, and set both in `app/main.js`. Without them, a drag asks. | Yes |
| 4 | If `validate` took a drag from anyone, the command line tool and `execute` would take one that they can't run. | `validate(steps, client)` refuses a drag unless `client.drag === true`. Phase 4 has to pass the client in `act` too. | Yes |
| 4 | `chat-completions.js` calls `repeats` only for steps that leave traces. | Added drag to those. | Yes |
| 5 | For a click, the picture is compared only after the question. R6 also wants it before. | A drag gets one more look right before the question. | Yes |
| 5 | Two windows can look the same. | The windows at both ends must also stay the same, after the question and in `recheck`. | Yes |
| 5 | After text was held back, the guard forgot failed clicks without a name. It would have forgotten a failed drag too. | Only clicks are forgotten now. | Yes |
| 5 | A place that never stands still, such as a video, has special rules for clicks. | A drag doesn't get them. It stops there. | Yes |

## Verification

| Item | Result (pass, fail, not checked, waiting for user) | Evidence |
|---|---|---|
| R1, G8 (part) | pass | `drag.test.js`: 26 wrong drags refused, each with a good click before it |
| R2, G11 (part), I1 | pass | `drag.test.js`: without `drag: true`, `modelTool` returns today's tool itself |
| R3 | pass | `drag.test.js` |
| R4, G7 (part) | pass | `drag.test.js` |
| R5, G8 (part) | pass | `zoom.test.js`: both points mapped, each of the 4 outside values refused |
| R6, G7 (part) | pass | `control-guard.test.js`: a change at either end stops it before the question, after it and in `recheck`. Phase 4 has to call `recheck` right before the press. |
| R7 | pass | `control-guard.test.js`: a drag from the middle of a button sends no press |
| R8, G3 (part) | pass | `approval.test.js`: 11 cases. `appOf` also named real windows that weren't in front: explorer.exe and Code.exe. |
| R9, G3 (part) | pass | `approval.test.js` |
| R10, G10 (part), I3 | pass | `control-guard.test.js`, also after text was held back |
| I1 | pass | `node --test`: 1,883 pass, 10 skipped, 0 fail. Baseline: 1,865 pass, 10 skipped, 0 fail. No existing check changed. |
| Done check: prettier | pass | All matched files use Prettier code style |
| `npm run smoke` | not checked | Not a done check of this phase. It failed on this PC before phase 1 too. |

## Progress

- 2026-12-26: Steps 1 to 6 done. Next: phase 3. An "unknown" drag still needs a hand in `needsHand`, and phase 3 R4 allows it by voice.
