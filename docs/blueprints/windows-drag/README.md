# Plan index: Windows drag

Issue: [saadkamal/opensky#773](https://github.com/saadkamal/opensky/issues/773). Earlier work: closed PR [#791](https://github.com/saadkamal/opensky/pull/791), based on the prototype branch `matthex-nara/opensky:feat/windows-drag-action`.

## Intent

- Outcome: On Windows, a person can ask Opensky to drag something from one place to another.
- Why: Sliders, text ranges, window edges, file moves and drawing are blocked today.
- Strategic success: Opensky draws the house from issue 773 in Paint.
- Fails even if all checks pass if: a drag moves something the person didn't agree to.
- Invariants: I1: Existing actions behave as before. I2: Opensky always tries to release the button, and tells you if it can't. I3: No drag is repeated automatically.
- Non-goals: Mac, Linux, right-button drags, held keys, curved paths, and drags in "One window only" mode.
- When goals conflict: safety wins over speed and success rate.

## Definition of done

- G1: In Paint, one request draws a rectangle with corners within 5 screen pixels of the requested points.
- G2: A drag also moves a slider, selects a text range and resizes a window.
- G3: A drag asks first, on the default setting, when any of these is true: the start or end is in File Explorer or on the desktop; the start and end are in different windows; the drag starts on a control that would need a question if clicked, such as "Send" or "Delete"; the AI says the drag has a costly effect, or doesn't say it is harmless. "Every click and keystroke" always asks, and "Never" doesn't ask, as today. "No" or no answer moves nothing.
- G4: After Stop, an error or a change of window, Opensky returns to the start and releases within 0.2 seconds.
- G5: If you click during a drag, Opensky stops, sends no more movement and leaves the button released.
- G6: If Windows refuses the release, Opensky tries again. If it still fails, it tells you to click once to let go.
- G7: If the start or end point changed since the AI's last picture, nothing is pressed.
- G8: A missing or off-screen point is refused before any step in that batch runs.
- G9: A drag holds your mouse for at most 1 second, and moving your mouse doesn't change its path.
- G10: If nothing visibly changed, Opensky says it isn't sure and doesn't repeat the drag.
- G11: Drag works with swapped mouse buttons. Mac, Linux and "One window only" don't offer it.

## Phases, in build order

| Order | Plan | Serves | Completes | Depends on | Migration |
|---|---|---|---|---|---|
| 1 | [phase-1-gesture.md](phase-1-gesture.md) | G2, G4, G5, G6, G9, G11, I1, I2, I3 | none | none | none |
| 2 | [phase-2-checks.md](phase-2-checks.md) | G3, G7, G8, G10, G11, I1, I3 | none | 1 | none |
| 3 | [phase-3-question.md](phase-3-question.md) | G3 | none | 2 | none |
| 4 | [phase-4-connect.md](phase-4-connect.md) | G1 to G11, I1, I2, I3 | G1 to G11 | 3 | none |

The AI can't use drag until phase 4, after every safety check exists.

## Shared rules

- Branch: `feat/windows-drag`, cut from `dev`. One commit per phase at least. Do not push.
- Read `AGENTS.md` and `Y:/CodingProjects/fife-home/docs/coding-standards.md` before any code.
- Real mouse input: ask the user right before each run. Use only the test's own window, a blank Paint window, or a new temporary folder.
- Run independent checks at the same time. New scripts finish in about a minute. Run anything that opens windows or sends input alone.
- Credit @matthex-nara and @Echolonius in the messages of commits that reuse their work.
- Each phase file's implementation rules apply. Each phase runs the rule 11 verification loop on its own lines.
- The independent review in the loop runs once, in the last phase, on the full diff of all phases. Earlier phases skip it.
- Autonomous UAT runs once, in the last phase's Validate step, on the full flows. Earlier phases say "UAT: none (runs in the last phase)".
- Each phase's Strategic check covers only the G lines that first become fully true in that phase. The last phase's loop also covers every G line and invariant, using the whole-effort Strategic check below.
- Manual UAT starts only after the last phase's report says "Ready for manual UAT."

## Decisions made (S)

- D1 (S): Reuse #791's fields, checks, close-up positions and unit tests, and rewrite its mouse code, because that code runs before approval and releases halfway. Rejected: merging #791, because of those faults and its merge conflicts.
- D2 (S): On Stop, return to the start, then release. Rejected: releasing in place, because a file can land in the wrong folder. Rejected: sending Esc, because it breaks STOP-1 and can close a dialog.
- D3 (S): Add rules STOP-8 and ACT-21 for drags. STOP-1 and `AGENTS.md` stay unchanged. Rejected: a strict STOP-1 with no move back, because it changes G4.
- D4 (S): If Opensky can't tell which app is under a point, it asks, because a mistake can move a file.
- D5 (S): Offer drag through a client flag, as close-ups and button references are today. Rejected: adding it to the shared action list, because Mac and Linux would see it.
- D6 (S): Connections that use `LocalVision` or `MiniCPM` don't get drag, because small models get worse with more choices. This covers the private AI, Ollama and LM Studio.
- D7 (S): The approval picture shows the start, the end and an arrow. Rejected: the start only, because the destination folder would be unclear.
- D8 (S): Real-input tests run on the user's PC, with consent each time. Rejected: Windows Sandbox and user-run scripts.

## Strategic check (whole effort)

- G1: Ask the real app for a rectangle in blank Paint. Evidence: screenshot and measured corners.
- G2: Run `node scripts/run-window.js windows-drag`. Evidence: printed slider value, selected text and window size.
- G3: Run the approval tests, then drag a sample file between two temporary folders and choose Cancel. Evidence: test output and unchanged folder lists.
- G4: Run the same script. Evidence: printed release time, and items back at their start.
- G5: Run the same script, which sends a second button release during a drag. Evidence: printed last position and button state.
- G6: Run `node --test test/pointer.test.js`. Evidence: output of the refused-release test.
- G7: Run `node --test test/control-guard.test.js`. Evidence: output of the changed-start and changed-end tests.
- G8: Run `node --test test/drag.test.js`. Evidence: output of the refused-batch tests.
- G9: Run the real script. Evidence: longest printed hold time, and an unchanged path while the pointer is pushed.
- G10: Run `node --test test/control-guard.test.js`. Evidence: output of the no-change and repeated-drag tests.
- G11: Run `node --test test/input-guard.test.js test/drag.test.js`. Evidence: output of the swapped-button and not-offered tests.
- Strategic success: Ask for the house in Paint. Evidence: screenshot.

## Phase reports

After each phase, the builder adds one line: date, phase, result, and any deviation that touched an Intent or G line.

- 2026-12-26, phase 1: built, and every requirement passes. `npm run smoke` still fails on this PC, also without the change. No deviation touched an Intent or G line.
- 2026-12-26, phase 2: built, and every requirement passes. The AI still can't use drag. `npm run smoke` wasn't run. No deviation touched an Intent or G line.
- 2026-12-26, phase 3: built, and every requirement passes. `npm run smoke` passes on this PC now. The AI still can't use drag. No deviation touched an Intent or G line.
