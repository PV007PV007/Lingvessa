# English M01 practice • 2026-12-14

**IMP-P6-001 IN PROGRESS / NOT READY.** The [two policy decisions](shared-policy-approval-20261128.json) are accepted. Editorial and milestone acceptance remain open. [PR #6](https://github.com/PV007PV007/Lingvessa/pull/6) records the source SHA and hosted checks.

| Unit | Activities | Distinct media within unit | Focus |
|---|---:|---:|---|
| L01 | 29 | 35 | Four protected greetings, repair, retrieval and neutral speech practice. Same approved assets as the prior lesson. |
| L02 | 21 | 19 | Three voiced introductions, be, contractions, pronouns, a/an, name listening, dialogue and reading aloud. |
| L03 | 25 | 54 | Two-voice origin question and answer, short answers, cities and countries. BEN tests recognition. ALEX tests spelling by dictation with normal and slow letter clips. |
| L04 | 21 | 12 | Six-turn listening with timed speakers, profile and meeting practice, three voiced Maya turns and a city question. |
| R01 | 22 | 13 | Retrieval, listening, register, repair, role play as Eva with Ben and two optional speech items. The existing listening scene still uses an earlier pair. |

The publication has **118 activities, 209 content versions and 111 distinct assets (96 original WAVs and 15 SVGs)**. The course, level and module version IDs depend on the ordered unit hashes. L02–L04 use new version IDs. Import validates bindings, replays identical content and rejects mutation under an existing version. The importer has no generation or approval role. The reviewers in disposable test databases are fixtures.

## What the learner sees

- The home page lists only assigned lessons and their saved progress. The English preference defaults to British English. A change applies to new runs. Previously assigned lessons keep their pinned variety. American English runs identify British recordings. Cross-variety Review requires explicitly common lesson and activity versions, text without media and no speech response.
- In a multi-turn exchange, the learner sees their earlier successful replies after a reload. Revealed replies appear as examples. The optional `include=dialogue` projection reads earlier accepted or assisted turns in the current owned exchange. It excludes rejected text, future turns and individual Review runs.
- Sixteen listening prompts restrict access until an attempt, assisted reveal or eligible recorded accessibility request on that item. For listening detail, anonymous speaker labels and withheld avatar bytes protect names. A playback error offers retry without granting access to text. Four contraction objectives give targeted feedback and allow retry.
- An exercise with several recordings places its prompt first. The learner can play the sequence at normal or slow speed, stop it or open individual recordings. The player waits for each clip to end, follows the published order, and stops on a failed clip. Each speed uses its own original recording where available.
- Results count each exercise once and distinguish corrected errors, revealed answers and unavailable speech. Progress and the next assigned lesson come from the same profile, module and publication. No speech score is inferred from typing or from unavailable audio.

## Verification

Run `pnpm check` and `pnpm validate:baseline`. For the isolated test database and built web app, run `P6_TEXT_BROWSER=true node --env-file=.local/runtime.env --import tsx --test tests/integration/p6-module.test.ts`. The text-only publication has 52 whole activities, 113 versions and no media. Optional `P6_LOCAL_CHROMIUM` is ignored in CI.

Local PostgreSQL 18.6 and Chromium passed the text subset and the full five-unit journey at 390×844 and 1280×800. Full local playback used the approved files with a file-backed HTTP store. Separate L01 checks covered an HTTP 503, successful retry and accessible transcript access. The full module hash was `02679e8b54453a11b92f0f5f0c12b8826761b236d10ddc6382c63c860dc7b751`.

The marked, single-parent push described in [L01](l01.md) verifies 420 original WAVs and all 450 M01 assets using PostgreSQL, MinIO, restart and HTTP. It then checks L01 and the five-unit publication with per-viewport results and `module-practice.json`. A PR-only run covers separate test subsets. Check the exact SHA, input job, reports and independent P5 regression before claiming hosted success. The earlier 2369fe3 [P6 run](https://github.com/PV007PV007/Lingvessa/actions/runs/48957074035) passed, while its [P5 browser regression](https://github.com/PV007PV007/Lingvessa/actions/runs/48957078735/job/150577487745) failed on the playback fallback for English and Czech.

[Revision 9180611](evidence/verified-ci-9180611.json) passed all eight workflows, including the English and Czech fallback checks and the full five-unit playback journey. The sequential player and prompt placement were added subsequently. Consult the PR for their own verification.

## Remaining source work

1. L02.1 requires four complete recurring profiles, including a fourth avatar and matching introductions. L02.5 needs student, teacher and engineer illustrations. L02.11 lacks the exact model “I'm a student.” Keep the original recordings intact.
2. L03.5 requires a verified Spain scene and recording. L03.6 needs three complete introductions. Check the typed and optional spoken spelling paths and the variety-specific learning objectives.
3. L04 and recap need adaptive retrieval, multi-turn production rubrics and a coherent arrival scenario with two new characters, voices, avatars, register images and repair. The current gist question asks about purpose. The intended task asks who is new.
4. Complete independent objective, accessibility, variety, Review and editorial checks against the 97 source clauses. OD-004 production delivery and OD-006 usable speech scoring remain open. P6 merge and P7 require separate authorization.
