import type pg from 'pg';
import {lessonResultSchema} from '../../packages/activity-schemas/src/lesson-result.js';

/** Read-only, one row per exercise. A retry never increases the number of scored items. */
export async function lessonResult(db:pg.PoolClient,userId:string,runId:string){
  const items=(await db.query(`SELECT i.item_id,i.revealed,i.needs_remediation AS unresolved,
      final.outcome,EXISTS(SELECT 1 FROM activity_attempts a
        WHERE a.lesson_run_id=i.lesson_run_id AND a.user_id=i.user_id
          AND a.item_id=i.item_id AND a.outcome='incorrect') AS had_error
    FROM lesson_run_items i JOIN activity_attempts final ON final.attempt_id=i.last_attempt_id
      AND final.user_id=i.user_id AND final.lesson_run_id=i.lesson_run_id AND final.item_id=i.item_id
    WHERE i.user_id=$1 AND i.lesson_run_id=$2 ORDER BY i.ordinal`,[userId,runId])).rows;
  // Reuse the assignment rule: one most recent, non-superseded run per unit.
  // The same module title may exist in other profiles or publications.
  const units=(await db.query(`WITH latest AS (
      SELECT DISTINCT ON (r.lesson_id) r.id,r.state,r.content_version_id,l.unit_kind,l.position
      FROM lesson_runs current_run JOIN lessons current_lesson ON current_lesson.id=current_run.lesson_id
      JOIN lesson_runs r ON r.user_id=current_run.user_id AND r.language_profile_id=current_run.language_profile_id
        AND r.publication_id=current_run.publication_id AND r.run_kind='lesson' AND r.superseded_at IS NULL
      JOIN lessons l ON l.id=r.lesson_id AND l.module_id=current_lesson.module_id
      WHERE current_run.user_id=$1 AND current_run.id=$2
      ORDER BY r.lesson_id,r.updated_at DESC,r.id
    ) SELECT r.id,r.state,r.unit_kind,v.payload->>'title' AS title,
      EXISTS(SELECT 1 FROM lesson_run_items i WHERE i.lesson_run_id=r.id AND i.needs_remediation) AS unresolved
    FROM latest r JOIN content_versions v ON v.id=r.content_version_id ORDER BY r.position,r.id`,[userId,runId])).rows;
  const active=units.findIndex(u=>u.id===runId);
  const pending=units.find(u=>u.state!=='completed'||u.unresolved);
  const next=pending&&!pending.unresolved&&pending.id!==runId
    ? {id:pending.id,title:pending.title,unit_kind:pending.unit_kind}:null;
  const module=active<0?null:{total:units.length,
    completed:units.filter(u=>u.state==='completed'&&!u.unresolved).length,next};
  return lessonResultSchema.parse({items,module});
}
