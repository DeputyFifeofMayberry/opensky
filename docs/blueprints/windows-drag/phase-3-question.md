# Plan: Windows drag, phase 3: the question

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
- This phase serves: G3.
- Must not break: I1.

## Definition of done

None. This phase is proven by its requirements.

## Goal

- Build: the words and the picture for a drag question.
- Branch: `feat/windows-drag`

## Context

Feature:
- Current behavior: A question's picture shows the one spot that will be clicked.
- Expected behavior: A drag question names what moves and where, and shows start, end and an arrow.

## Requirements

- R1: The title is "Drag this?". A drag that pays, deletes, sends or runs something keeps today's title for that. Serves: G3. Check: `test/approval.test.js`.
- R2: The detail is "Opensky will drag “{name}” in {app}.", "Opensky will drag “{name}” from {from} to {to}." or "Opensky can’t read what it will drag. Check the picture first." Serves: G3. Check: `test/approval.test.js`.
- R3: The picture includes both ends and an arrow from start to end, also when they are far apart. Serves: G3. Check: `test/approval.test.js` and a screenshot.
- R4: Voice can allow a drag, but not one that pays, deletes or runs something (ASK-6 in `PRODUCT.md`). Serves: project rule. Check: `test/approval.test.js`.
- R5: The drawing is made in `design/prototype.html`, and the user says yes before the app code is written (`AGENTS.md`). Serves: project rule. Check: the user's yes.
- R6: Every new text has Korean, Simplified Chinese and Traditional Chinese versions, including the phase 1 message (`DESIGN.md`). Serves: project rule. Check: `test/i18n.test.js`.
- R7: Questions for clicks, keys and text look and read as before. Serves: I1. Check: existing `test/approval.test.js` cases, unchanged.

## Examples

- Do: show the destination in the picture. Not: crop to the start only.
- Input: “Budget.xlsx” dragged from File Explorer to Chrome. Output: "Drag this?" and "Opensky will drag “Budget.xlsx” from explorer to chrome."

## Interface

| File | Name | Kind | Change | Contract (inputs, outputs, or shape) | Purpose |
|---|---|---|---|---|---|
| `app/controls/question.js` | `question` | function | modify | Adds the drag wording | Words |
| `app/controls/review.js` | `pictureOf` | function | modify | Returns a picture with both points | Picture |
| `app/controls/review.html`, `app/controls/review.css` | arrow | markup, style | modify | Uses names from `app/tokens.css` | Arrow |
| `app/i18n.js` | new texts | strings | modify | Three languages | Translation |
| `design/prototype.html`, `design/FLOWS.md` | `ask-drag` | screen | new | A short and a long drag | Drawing |

Affected call sites, in order:
1. `app/controls/review.js:approve`

## Decisions made

- D14 (T): App names appear as Windows gives them today, such as "explorer". Friendlier names would change every question.

## Out of scope

- Other questions, and any new setting.

## Riskiest assumption

- A long drag is still readable in a small picture. Tested by step 2.

## Steps

1. Baseline: confirm the branch and a clean working tree, then run every done check. Check: output shown.
2. Draw `ask-drag` with a short and a long drag. Run `npm run design`, then `npm run design:screens -- ask-drag`. Show the picture to the user and wait for a yes. Check: the user's yes.
3. Write failing tests for R1 to R4 and R6. Check: new tests fail for the expected reason. All other tests give the Step 1 result.
4. Build R1 to R4 and R6. Check: all tests pass, and a screenshot of the app's question matches the drawing.
5. Validate: run the verification loop in rule 11 until it ends. Check: the Verification table is full, with evidence in every row.

## Done checks

- [ ] `npx prettier --check app scripts test "design/*.html" "design/*.json" package.json` passes
- [ ] `node --test` passes (run at the same time as the line above)
- [ ] `npm run smoke` passes, run alone
- [ ] Every requirement has a passing test or shown result

## Strategic check

- None. No G line becomes fully true in this phase.

## UAT

UAT: none (runs in the last phase)

## Deviations

| Step | What differed | What you did | Intent still met? |
|---|---|---|---|
| 2 | One screen name can hold one picture. | Drew two screens: `ask-drag` (short) and `ask-drag-far` (long). | Yes |
| 2 | `test/design.test.js` wants every screen in `PRODUCT.md`. | Added both pictures there, marked "not built yet". Step 4 removes that mark there and in `design/FLOWS.md`. | Yes |
| 2 | `npm run design:screens` cut off the bottom of the pictures on this PC and didn’t exit. | Took the pictures with a temporary copy of the script that sets the window height again and ignores the failed cleanup of its profile folder. The script in the repo is unchanged. | Yes |
| 4 | R2 has no text for a drag with a name but without a known app at one end. | It says "Opensky can’t read what it will drag. Check the picture first." No new text was added. | Yes |
| 4 | The picture needs the screen's real width, and both parts of a long drag need their own image. | `dragView` in `review.js` works out the places, and `review-preload.js` draws them. | Yes |
| 4 | Ends less than 60 pixels apart leave no space for an arrow. | The picture is enlarged, up to three times. | Yes |
| 4 | An end at the edge of the screen would have its ring cut off. | The end stays in the middle, and the part past the edge is dark. | Yes |
| 4 | Earlier typed words replaced the detail of a "run" question. | A drag always names what it drags. | Yes |
| 4 | `npm run smoke` had no drag question. | Added one to `scripts/smoke-controls.js`. | Yes |

## Verification

| Item | Result (pass, fail, not checked, waiting for user) | Evidence |
|---|---|---|
| R1 | pass | `approval.test.js`: "Drag this?", and today's title for pay, delete, send and run |
| R2 | pass | `approval.test.js`: all three texts, also without a name or app, and with hidden characters in the name |
| R3 | pass | `approval.test.js`: 13 drags, near, far, in other directions and at the edges. Pictures of the app's own question, made from a sample screen, match the drawing. |
| R4 | pass | `approval.test.js`: a hand only for pay, delete and run |
| R5 | pass | The user's yes: "yes, approve the drawing and build phase 3" |
| R6 | pass | `i18n.test.js`: five texts in three languages |
| R7, I1 | pass | No existing check was changed or removed, and all pass. The `review` helper in `preload.test.js` got an optional parameter. |
| Done check: prettier | pass | All matched files use Prettier code style |
| Done check: `node --test` | pass | 1,891 pass, 10 skipped, 0 fail. Baseline: 1,883 pass, 10 skipped, 0 fail. |
| Done check: `npm run smoke` | pass | Exit 0, with a long drag question |
| Independent review, UAT | not checked | Both run in phase 4 |

## Progress

- 2026-12-26: Step 1 done. Prettier passes, `node --test` gives 1,883 pass, 10 skipped, 0 fail, and `npm run smoke` passes. Step 2 drawn. The user said yes to the drawing.
- 2026-12-26: Steps 3 to 5 done. The 8 new tests failed first, because the words, picture and translations were missing. Next: phase 4.
