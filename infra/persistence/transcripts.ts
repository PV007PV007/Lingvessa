import type pg from 'pg';
import type { LessonManifest } from '../../packages/activity-schemas/src/lesson.js';
import { lockedTranscript, type TranscriptAccess } from '../../packages/activity-schemas/src/learner.js';

/** Scope grants to one owned run and item. Ignore all client-reported assistance. */
export async function transcriptAccess(db:pg.Pool | pg.PoolClient, userId:string, runId:string, manifest:LessonManifest) {
  const grants = new Map<string,TranscriptAccess>();
  for (const activity of manifest.activities) {
    const access = lockedTranscript(activity);
    if (access) grants.set(activity.id,access);
  }
  if (!grants.size) return grants;
  const attempts = await db.query(`SELECT item_id, bool_or(intent='submit') AS submitted, bool_or(intent='reveal') AS revealed
    FROM activity_attempts WHERE user_id=$1 AND lesson_run_id=$2 AND item_id=ANY($3::uuid[]) GROUP BY item_id`,
    [userId,runId,[...grants.keys()]]);
  for (const row of attempts.rows) {
    const access = grants.get(row.item_id);
    if (access && (row.submitted || row.revealed)) {
      access.state = 'available';
      access.reason = row.submitted ? 'answer_submitted' : 'answer_revealed';
    }
  }
  const overrides = await db.query(`SELECT payload->>'item_id' AS item_id FROM audit_events
    WHERE actor_id=$1 AND target_id=$2 AND action='media.transcript_accessibility_override'`,[userId,runId]);
  for (const row of overrides.rows) {
    const access = grants.get(row.item_id);
    if (access?.accessibility_override_allowed && access.state === 'locked') {
      access.state = 'available';
      access.reason = 'accessibility_override';
    }
  }
  return grants;
}
