# English M01 practice • 2026-12-16

**IMP-P6-001 IN PROGRESS / NOT READY.** The [two policy decisions](shared-policy-approval-20261128.json) are accepted. Editorial and milestone acceptance remain open. [PR #6](https://github.com/PV007PV007/Lingvessa/pull/6) records the source SHA and hosted checks.

| Unit | Activities | Distinct media within unit | Focus |
|---|---:|---:|---|
| L01 | 29 | 35 | Four protected greetings, repair, retrieval and neutral speech practice. Same approved assets as the prior lesson. |
| L02 | 21 | 19 | Three voiced introductions, be, contractions, pronouns, a/an, name listening, dialogue and reading aloud. |
| L03 | 25 | 54 | Two-voice origin question and answer, short answers, cities and countries. BEN tests recognition. ALEX tests spelling by dictation with normal and slow letter clips. |
| L04 | 21 | 12 | Six-turn listening with timed speakers, profile and meeting practice, three voiced Maya turns and a city question. |
| R01 | 22 | 13 | Retrieval, listening, register, repair, role play as Eva with Ben and two optional speech items. The existing listening scene still uses an earlier pair. |

The publication has **118 activities, 209 content versions and 111 distinct assets (96 original WAVs and 15 SVGs)**. The course, level and module version IDs depend on the ordered unit hashes. The revised warm-up plans, feedback and answer policies belong to new versions of L04 and R01. Earlier assigned lessons retain their original content. Import validates bindings, replays identical content and rejects mutation under an existing version. The importer has no generation or approval role. The reviewers in disposable test databases are fixtures.

## What the learner sees

- The home page lists only assigned lessons and their saved progress. The English preference defaults to British English. A change applies to new runs. Previously assigned lessons keep their pinned variety. American English runs identify British recordings. Cross-variety Review requires explicitly common lesson and activity versions, text without media and no speech response.
- In a multi-turn exchange, the learner sees their earlier successful replies after a reload. Revealed replies appear as examples. The optional `include=dialogue` projection reads earlier accepted or assisted turns in the current owned exchange. It excludes rejected text, future turns and individual Review runs.
- Sixteen listening prompts restrict access until an attempt, assisted reveal or eligible recorded accessibility request on that item. For listening detail, anonymous speaker labels and withheld avatar bytes protect names. A playback error offers retry without granting access to text. Four contraction objectives give targeted feedback and allow retry.
- An exercise with several recordings places its prompt first. The learner can play the sequence at normal or slow speed, stop it or open individual recordings. The player waits for each clip to end, follows the published order, and stops on a failed clip. Each speed uses its own original recording where available.
- Results count each exercise once and distinguish corrected errors, revealed answers and unavailable speech. Progress and the next assigned lesson come from the same profile, module and publication. No speech score is inferred from typing or from unavailable audio.

## Typed dialogue and writing

Four exchanges contain 14 typed turns. In lesson four, Maya greets Daniel, gives her country and asks about his. The learner then switches roles for three replies to Maya. The recap includes a four-turn exchange with a request for repetition and four final turns as Eva. Each turn has one authored communication goal and its own correct feedback, retry feedback, hint, example and list of accepted replies. The existing lesson contract still requires a complete answer or an assisted reveal.

The supported introduction accepts 16 forms of the three required sentences giving Maya's name, origin and role. Each form also accepts a fourth sentence, “Nice to meet you.” The evaluator first checks the complete submission using the existing text normalisation. On failure it compares the submitted sentences with the prefixes of accepted paragraphs to choose a cue. A fifth sentence, an unrelated addition or a partial match cannot earn credit. The evaluator does not assign points or evidence to individual sentences.

The server-only `typed-goal-1` policy works with schema 1.8. Legacy lessons retain their own evaluator. The activity validator checks the type, modality, retry policy and example. The paragraph policy also requires a model for every allowed length. The four exchanges and the introduction cover N-REF-P11-T02-R04/R05, N-REF-P12-T01-R03/R06, N-REF-P12-T02-R08 and N-REF-P13-T01-R02 in typed practice. The speech and remaining editorial requirements stay open.

On retry, the current form keeps the draft and returns keyboard focus to the text field with its cue. The draft is local to the form. A page reload restores the saved lesson position. Completed lessons show the goal of each turn and whether the learner answered independently, corrected an error, used a hint, saw a model or still needs practice. The summary uses the original lesson version and stored attempts. It exposes only item IDs, goal codes and states for the new section. It carries no learner text or solution list.

## Optional retrieval before the first answer

The warm-ups implement practice for N-REF-P11-T02-R02 and N-REF-P12-T02-R02. L04 draws four typed responses from eight earlier exercises. R01 draws six from a pool of five selection and five typing exercises. This guarantees both response modes with six distinct items. Each pool belongs to the published lesson metadata. The module compiler verifies the order and rejects duplicates, incomplete exchanges, media and foreign items.

Opening a lesson checks for an eligible warm-up. The learner can go straight to the main lesson. Starting the warm-up uses the existing Review scheduler and the current language profile. It gives priority to due items, unresolved errors and weak or uncertain material. Each item must have prior evidence for the same activity and facet in this publication, after any applicable reset. A short history or another active Review leaves the lesson available without an extra session.

The selection is held in ordinary Review rows. Reloading resumes the current exercise. A wrong answer keeps its place and gets normal feedback. Repeated submissions reuse the existing receipt. The server validates the owner, session, active publication, profile and lesson before a new selection. The learner cannot supply the pool or the item count. The read response identifies only the current exercise and its reason. The selection has the existing Review expiry and can be ended early.

The two rounds add up to ten opportunities for practice. They leave all 118 main activities, the fixed opening prompts, stored order, scoring policies and completion rules intact. They do not add ten unique activities or count twice in lesson results. All 70 candidate sets for lesson four and all 210 for the recap have distinct prompts with their stimuli. None shares an accepted answer with the corresponding first four or six fixed exercises after punctuation, apostrophe and case normalisation. This test concerns the opening exercises only.

## Verification

Run `pnpm check` and `pnpm validate:baseline`. For the isolated test database and built web app, run `P6_TEXT_BROWSER=true node --env-file=.local/runtime.env --import tsx --test tests/integration/p6-module.test.ts`. The text-only publication has 52 whole activities, 113 versions and no media. Optional `P6_LOCAL_CHROMIUM` is ignored in CI.

Local PostgreSQL 18.6 and Chromium exercised the text subset including correction, hints, keyboard focus and summary reload. The text subset covers four typed criteria in L04 and eight in R01. Full playback adds three voiced partner turns in L04. The current full module hash is `4b8e36af30575854bd34871c4846a20f2d1076eb0ccaf7ef8318791903e020f8`.

The marked, single-parent push described in [L01](l01.md) verifies 420 original WAVs and all 450 M01 assets using PostgreSQL, MinIO, restart and HTTP. It then checks L01 and the five-unit publication with per-viewport results and `module-practice.json`. A PR-only run covers separate test subsets. Check the exact SHA, input job, reports and independent P5 regression before claiming hosted success. The earlier 2369fe3 [P6 run](https://github.com/PV007PV007/Lingvessa/actions/runs/48957074035) passed, while its [P5 browser regression](https://github.com/PV007PV007/Lingvessa/actions/runs/48957078735/job/150577487745) failed on the playback fallback for English and Czech.

[Revision 9180611](evidence/verified-ci-9180611.json) passed all eight workflows, including the English and Czech fallback checks and the full five-unit playback journey. The subsequent [sequential player](https://github.com/PV007PV007/Lingvessa/actions/runs/49346419310) and [media regression](https://github.com/PV007PV007/Lingvessa/actions/runs/49346437059) passed on da87a80. [Revision 124e32c](evidence/verified-ci-124e32c.json) passed all eight workflows including both original warm-ups. Check the current revision separately for the typed criteria and revised selection pools.

The P6 database journey runs both rounds with concurrent starts, incorrect responses, replays, cross-owner and publication checks. The integration test adds an empty history, an unresolved error, cancellation, a concurrent ordinary Review and a mastery reset. The two browser sizes cover keyboard start, a reload within each round, completing each round and going straight to the main recap.

## Remaining source work

1. L02.1 requires four complete recurring profiles, including a fourth avatar and matching introductions. L02.5 needs student, teacher and engineer illustrations. L02.11 lacks the exact model “I'm a student.” Keep the original recordings intact.
2. L03.5 requires a verified Spain scene and recording. L03.6 needs three complete introductions. Check the typed and optional spoken spelling paths and the variety-specific learning objectives.
3. Review the revised retrieval pools and typed criteria. The recap needs a coherent arrival scenario with two new characters, voices, avatars, register images and repair. The current gist question asks about purpose. The intended task asks who is new.
4. Complete independent objective, accessibility, variety, Review and editorial checks against the 97 source clauses. OD-004 production delivery and OD-006 usable speech scoring remain open. P6 merge and P7 require separate authorization.
