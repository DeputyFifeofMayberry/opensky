# Plan: Windows drag, phase 4: connect and prove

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
- This phase serves: G1 to G11.
- Must not break: I1, I2, I3.

## Definition of done

G1, G2, G3, G4, G5, G6, G7, G8, G9, G10 and G11. The wording is in `README.md`.

## Goal

- Build: run the drag from the AI, offer it, document it and prove it.
- Branch: `feat/windows-drag`

## Context

Feature:
- Current behavior: The gesture, checks and question exist, but the AI can't use them.
- Expected behavior: On Windows, a person can ask for a drag, and G1 to G11 are true.

## Requirements

- R1: `client.drag` is true only on Windows, outside "One window only", and never for `LocalVision` or `MiniCPM`. Serves: G11. Check: `test/drag.test.js`.
- R2: A drag that arrives when it isn't offered is refused before step 1. Serves: G8, G11. Check: `test/drag.test.js`.
- R3: The order is: validate, check, ask, check again, drag, look at the result. Serves: G3, G7, G10. Check: `test/drag.test.js`.
- R4: Opensky's own bar never covers either point during a drag. Serves: G2. Check: UAT.
- R5: Both points must be on the shared screen, and a display change stops the drag. Serves: G4, G8. Check: `test/drag.test.js`.
- R6: The bar says "Dragging" in every language of the app (`DESIGN.md`). Serves: project rule. Check: `test/i18n.test.js`.
- R7: `PRODUCT.md`, `SECURITY.md` and `docs/commands.md` describe drag, "14 actions" becomes 15, and the three rules below are added (`AGENTS.md`). Serves: project rule. Check: shown diff.
- R8: The corners of the Paint rectangle are within 5 screen pixels of the requested points. Serves: G1. Check: measured screenshot.
- R9: Existing tests pass unchanged, and a failed or stopped drag is never sent again. Serves: I1, I2, I3. Check: `node --test`.
- R10: If the item's name is known but the app at either end isn't, the question says "Opensky will drag “{name}”. Check the picture first." Without a name, today's text stays. In all four languages. Serves: G3. Check: `test/approval.test.js` and `test/i18n.test.js`.
- R11: After an uncertain drag, "Did that work?" says "Opensky couldn’t confirm the result. It stopped to avoid a second drag." Other steps keep their text. In all four languages. Serves: G10. Check: a test of `unsure` in `app/trouble.js`, and `test/i18n.test.js`.

The user approved the texts in R10 and R11 on 2026-12-26.

New rules for `PRODUCT.md`, word for word:

- ACT-21: "A drag is sent at most once. Only letting go of the button is tried again."
- ASK-13: "On the default setting, a drag asks if it starts or ends in File Explorer or on the desktop, goes to another window, starts on a button that would ask, or isn’t declared harmless."
- STOP-8: "If Stop comes during a drag, Opensky goes back to where the drag began and lets go. It sends nothing else."

## Examples

- Do: run `guard.before`, then the drag. Not: `continue` before `guard.before`, as #791 does. That skips the question.

## Interface

| File | Name | Kind | Change | Contract (inputs, outputs, or shape) | Purpose |
|---|---|---|---|---|---|
| `app/main.js` | `connect` | function | modify | Sets `client.drag` | Offer it |
| `app/main.js` | `execute` | function | modify | Runs a drag step through the guard and `Pointer.drag` | Run it |
| `app/main.js` | `doing` | function | modify | Returns "Dragging" | Status |

Affected call sites, in order:
1. `app/main.js:connect`
2. `app/main.js:execute`

## Decisions made

- D15 (T): Check `client.drag` again in `execute`, because an AI can send a step that it wasn't offered.

## Left by phases 2 and 3

- `act` in `app/main.js` calls `validate(steps)`, which refuses every drag. Pass it the client.
- Call `guard.recheck(before, step)` right before the press. It compares both ends and their windows.
- `Guard.after` sets `reason` to "click" for a drag. R11 needs "drag" there.
- ASK-4 in `PRODUCT.md` says that a drag question points to the picture if it can't read a name. Update it for R10.
- Remove "the AI can’t do this yet" in `PRODUCT.md` and "the AI can’t drag yet" in `design/FLOWS.md`.
- `npm run design:screens` cuts off pictures on this PC and doesn't exit. That is a separate fix, not part of this phase.

## Out of scope

- Mac, Linux, local models, publishing, and a pull request.

## Riskiest assumption

- An AI gives end points accurate to 5 pixels. Tested by step 2.

## Steps

1. Baseline: confirm the branch and a clean working tree, then run every done check. Check: output shown.
2. Tracer: write failing tests for R1 to R3, then connect the drag. With consent, ask the real app for one rectangle in blank Paint. Check: those tests pass, the corners are measured, and all other tests give the Step 1 result.
3. Write failing tests for R5 and R6, then build R4 to R6. Check: all tests pass.
4. Update the docs for R7. Check: shown diff, and every link in it works.
5. Validate: run the verification loop in rule 11 until it ends, with the review of all phases, UAT, and the whole-effort Strategic check in `README.md`. Check: the Verification table is full, with evidence in every row.

## Done checks

- [ ] `npx prettier --check app scripts test "design/*.html" "design/*.json" package.json` passes
- [ ] `node --test` passes (run at the same time as the line above)
- [ ] `npm run smoke` passes, run alone
- [ ] `node scripts/run-window.js windows-drag` passes with `OPENSKY_REAL_INPUT=1`, run alone and with consent
- [ ] Every requirement has a passing test or shown result

## Strategic check

- G1 to G11: run each line of "Strategic check (whole effort)" in `README.md`. Evidence: what that line names.

## UAT

Autonomous (builder, final Validate step only):
- Launch: `npm start` with sample files only, after the user's consent. The user picks the AI connection.
- Tool: the Windows desktop tools.
- Flows: rectangle (R8), slider, text range and window edge (R4), file between two temporary folders with Cancel and then Allow (R3), and Stop during a drag (R9).
- Broken means: a wrong end point, a missing question, a held button, or an item moved after Cancel or Stop.

Manual (user, only after the build is fully complete):
- Ask for the house in Paint: the parts line up.
- Drag a sample file: the question is clear.
- Press Esc during a drag: the item stays in place.
- Click during a drag: your mouse feels normal afterwards.

## Deviations

| Step | What differed | What you did | Intent still met? |
|---|---|---|---|
| 2 | R1 to R3 and R5 name `test/drag.test.js`, but only `test/windows-handover.test.js` can run `main.js` on a simulated Windows desktop. | Put the 11 tests that run a drag there. `drag.test.js` keeps the tool and validation tests. | Yes |
| 2 | An item can light up as soon as the pointer reaches it, so a comparison right before the press would refuse most drags in File Explorer. | As for a click, the pictures are compared right before the pointer moves. `Pointer.drag` got `look` for that. The windows are checked again right before the press. | Yes |
| 2 | If Windows refused the release after Stop, nobody would have shown the message (G6). | `execute` shows it then too. | Yes |
| 3 | The bar could cover an end when the guard looks which windows are there. | It hides before that, not only before the press. | Yes |
| 3 | A phase 3 test expected the old text for a known name with an unknown app. | Changed it for R10. | Yes |

## Verification

| Item | Result (pass, fail, not checked, waiting for user) | Evidence |
|---|---|---|

## Progress

- 2026-12-26: Step 1 done: 1,891 pass, 10 skipped, 0 fail. The parts of steps 2 to 4 without real input are built: 1,902 pass, 10 skipped, 0 fail, and `npm run smoke` passes. Next: the review, then the real drags with consent.
- 2026-12-26: Review of all phases done, before any real input. Fixed: the press could bring the dragged window over the drop point; the same item dragged from another spot on it wasn't a repeat; a window coming forward let the mouse go for a moment; a failing click counter could have left the button down. Open: a 1-pixel line in Paint may count as no visible change, which the Paint test has to show. Not changed: stalls of more than about 0.5 seconds in total can hold the button for over 1 second, and the hint for a wrong step in a close-up doesn't name drag. 1,906 pass, 10 skipped, 0 fail.
- 2026-12-26: `windows-drag` passes with the real mouse: longest hold 516 ms, slowest release 49 ms, 5 of 5 items in place after Stop. Paint isn't installed on this PC, so the user chose a browser copy, jspaint.app, with DeepSeek. First request: DeepSeek clicked the Polygon tool beside Rectangle and drew lines; stopped by hand. Second request, with the tool already chosen: one drag, one rectangle, at most 1 pixel off the points that the AI asked for, then done. Lines 1 pixel wide counted as a change for a rectangle. Next: the house, a window edge, slider and text with the AI, and the file drag with Cancel and Allow.
- 2026-12-26: House in jspaint.app at double size, with DeepSeek: not finished. The body and the door are at most 2 pixels off and touch, with the right tool chosen by the AI. For the roof it chose the Airbrush above Line three times, undid that each time, and Opensky paused at 20 rounds. All 5 drags went where the AI asked. A second request with Line already chosen drew nothing, because another window was in front. Roof lines, and with them slanted thin lines as a visible change, are still to be tested. G1 and the strategic success are open.
- 2026-12-26: The same house request with ChatGPT (GPT-6.1 Terra), on "Only when it matters": finished with one request, 4 drags, the right tools and no question. Measured edges are at most 2 pixels off, and the roof, body and door touch. The strategic success is shown in jspaint.app at double size, not in Microsoft Paint, which isn't installed. Slanted 1-pixel lines (2 screen pixels here) counted as a change. Next: the file drag with Cancel and Allow, then a slider, text and a window edge with the AI.
- 2026-12-26: File drag between two temporary folders, with DeepSeek on "Only when it matters". The builder clicked Cancel and Allow, with the user's consent. Cancel: "Drag this?" named "sample.txt", the file stayed in place, and a trace showed no drag input. Allow: one drag, held for 523 ms, moved the file once with its contents unchanged. No answer for 24 seconds also moved nothing. In Details view DeepSeek aimed about 43 pixels above the middle of the file's row, so the question couldn't name it, and after Allow nothing moved and Opensky said it couldn't confirm the result. The passing drags used large icons. The picture in the question wasn't checked by eye, because it's kept out of screenshots. After the good drag, DeepSeek wrongly said that the file went the wrong way. Next: a slider, text and a window edge with the AI.
