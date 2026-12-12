# English M01 • development practice • 2026-12-12

**IMP-P6-001 IN PROGRESS / NOT READY.** Both [policy decisions](shared-policy-approval-20261128.json) are accepted. That does not accept a curriculum or production release. Earlier reports refer to earlier immutable versions. PR #6 carries the exact run and job links for its current head.

| Unit | Executable activities | Unique pinned media within unit | Focus and limits |
|---|---:|---:|---|
| L01 | 29 | 35 | Four protected greetings. Version p6-l01-3 retains the same 35 asset pins. |
| L02 | 20 | 19 | be, contraction matching and typing, pronouns, a/an, names, dialogue and reading aloud. Two introductory cards, not four. |
| L03 | 24 | 48 | Countries, questions, short answers, country listening, cities, British/American Z note, spelling and typed origin. Separate original B/E/N clips; recognition is not productive spelling. |
| L04 | 20 | 8 | Retrieval, six-turn audio with speaker timing, meeting, sample profile and written exchange. Fixed scaffolds, bounded accepted sentences. |
| R01 | 22 | 13 | Retrieval, dialogue details, greeting register, form repair, role play as Eva with Ben, two optional speech items. Existing audio is an earlier pair, not the new pair. |

The union is **115 activities, 204 published versions, 107 distinct assets (92 original WAVs and 15 SVGs)**. The publication uses one course, level and module; unit-only ancestor versions are retained for separate replay. The three parent UUIDs depend on the ordered unit hashes. An import transaction validates each unit, checks stable identities and all bindings, and rejects a change under an existing version. No generation or approval in the importer. Disposable test reviewer records never imply human acceptance.

The home page lists only the signed-in learner's assigned runs, using immutable lesson and module titles. The API returns progress without the manifest. No public test catalog or public registration. Authenticated lessons, retry/reveal, recovery, Review and neutral speech paths reuse the shared engine.

## Reproduction and boundaries

- Run `pnpm check` and `pnpm validate:baseline`. With the isolated local DB and built app: `P6_TEXT_BROWSER=true node --env-file=.local/runtime.env --import tsx --test tests/integration/p6-module.test.ts`. Optional `P6_LOCAL_CHROMIUM` is ignored in CI. A separate publication selects 54 intact non-media activities, 117 versions and no speech. On 2026-12-12, PostgreSQL 18.6 imported, replayed, rejected a mutation, published and completed all five text subsets. Chromium 158.0.8127.0 passed both 390×844 and 1280×800 including login, saved completion after reload and logout. This is not audio or S3 evidence.
- The authorized, single-parent push described in [L01](l01.md) additionally verifies the 420 original final WAVs, all 450 M01 files with PostgreSQL/MinIO and HTTP, then L01 and the five-unit practice publication. The latter records `module-practice.json` plus per-viewport Playwright results. An unmarked run does not prove these gates. Check the exact SHA before relying on any outcome. If interrupted, inspect the current jobs and stored reports before retrying anything. Never reuse expired artifacts as proof.
- Listening uses 15 protected prompts. A submitted answer, assisted reveal or logged, explicitly allowed accessibility request can unlock text for this user/run/item only. The code tests concurrent override, rejected early access, rollback, response replay and byte pins. Four contraction objectives use recognized-non-target feedback. No change to weights or usable speech policy.

## Remaining source work

1. L02.1 needs four complete recurring profiles with matching voices (including the outstanding fourth avatar and exact role introductions). L02.5 needs original student, teacher and engineer illustrations. L02.11 lacks an exact model for “I'm a student.” Do not relabel the noun phrase or splice it into a sentence.
2. L03.2 needs a verified two-voice pairing; L03.5 needs a matching Spain profile scene and recording. L03.6 currently uses one introduction and two existing origin turns, not three complete introductions. Check spelling support and the typed/optional spoken route. All current recordings remain labelled en-GB.
3. L04 and recap require adaptive selection, persistent prior dialogue turns, multi-turn production rubrics and a new, coherent arrival scenario with two new characters. Existing recap gist tests purpose, not who is new. Include matching voices, avatars, register thumbnails and repair. No unsupported speech credit.
4. Verify profile variety behavior, Review seeds, independent objective, accessibility and editorial acceptance against the 97 assigned clauses. OD-004 production delivery and OD-006 usable scoring remain open. No merge or P7.
