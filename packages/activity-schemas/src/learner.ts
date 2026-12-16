import { z } from 'zod';
import { activityContractSchema, lessonManifestSchema } from './lesson.js';
import type { ActivityContract, LessonManifest } from './lesson.js';
import { UUID_PATTERN } from '../../domain/src/identity.js';
const uuid = z.string().regex(UUID_PATTERN);
export const englishVarietySchema = z.object({
  language_profile_id: uuid, variety: z.enum(['en-GB','en-US']),
}).strict();

/** Public presentation contract never exposes accepted answers or reveal feedback. */
const source = activityContractSchema.shape.presentation;
const ref = source.shape.media_refs.unwrap().element;
const learnerPresentationSchema = source.extend({
  instruction_key: source.shape.instruction_key.optional(),
  media_refs: z.array(ref.extend({asset_stable_code:ref.shape.asset_stable_code.optional()})).default([]),
});
export const transcriptAccessSchema = z.object({
  policy_version: z.literal('after-attempt-1'),
  state: z.enum(['locked','available']),
  reason: z.enum(['attempt_required','answer_submitted','answer_revealed','accessibility_override']),
  accessibility_override_allowed: z.boolean(),
}).strict();
export type TranscriptAccess = z.infer<typeof transcriptAccessSchema>;
export function lockedTranscript(activity: ActivityContract): TranscriptAccess | undefined {
  const policy = activity.runtime.transcript_policy;
  if (policy) return {policy_version:policy.version, state:'locked', reason:'attempt_required',
    accessibility_override_allowed:policy.allow_accessibility_override};
}
export const learnerActivitySchema = z.object({
  schema_version: activityContractSchema.shape.schema_version,
  id: uuid, stable_code: activityContractSchema.shape.stable_code.optional(),
  type: activityContractSchema.shape.type, language: activityContractSchema.shape.language,
  variety: activityContractSchema.shape.variety, content_version_id: uuid,
  presentation: learnerPresentationSchema, transcript_access: transcriptAccessSchema.optional(),
  response_kind: activityContractSchema.shape.response.shape.kind,
  runtime: activityContractSchema.shape.runtime,
}).strict();
export type LearnerActivity = z.infer<typeof learnerActivitySchema>;
export function learnerActivity(activity: ActivityContract, access = lockedTranscript(activity)): LearnerActivity {
  const presentation: z.infer<typeof learnerPresentationSchema> = structuredClone(activity.presentation);
  const runtime = structuredClone(activity.runtime);
  const locked = access?.state === 'locked';
  if (locked) {
    delete presentation.accessibility.transcript;
    delete presentation.instruction_key;
    delete presentation.stimulus;
    delete presentation.segments;
    delete presentation.steps;
    delete runtime.optional_ai;
    if(activity.type==='listening_detail')presentation.media_refs=presentation.media_refs.filter(r=>!r.role.startsWith('avatar_'));
    for (const media of presentation.media_refs) delete media.asset_stable_code;
  }
  return learnerActivitySchema.parse({ schema_version: activity.schema_version, id: activity.id, ...(locked ? {} : {stable_code:activity.stable_code}),
    ...(access ? {transcript_access:access} : {}),
    type: activity.type, language: activity.language, variety: activity.variety, content_version_id: activity.content_version_id,
    presentation, response_kind: activity.response.kind, runtime });
}
export const learnerManifestSchema = z.object({ ...lessonManifestSchema.shape, activities: z.array(learnerActivitySchema).min(1) }).strict();
export type LearnerManifest = z.infer<typeof learnerManifestSchema>;
export function learnerManifest(manifest: LessonManifest, access: ReadonlyMap<string,TranscriptAccess> = new Map()): LearnerManifest {
  return learnerManifestSchema.parse({ ...manifest, activities: manifest.activities.map(a => learnerActivity(a, access.get(a.id))) });
}
export const runPositionSchema = z.object({ id: uuid, state: z.enum(['active','remediation','completed']), position: z.number().int().min(0),
  revision: z.number().int().positive(), current_activity_id: uuid.nullable(), unresolved_count: z.number().int().min(0), retry_available: z.boolean() }).strict();
// Optional read projection. No answer policy, unsuccessful input or future response.
export const dialogueSchema=z.object({
  turn:z.number().int().positive(),total:z.number().int().min(2),
  previous:z.array(z.object({
    item_id:uuid,reply:z.string().min(1).max(4000),source:z.enum(['learner','example']),
  }).strict()),
}).strict();
export type Dialogue=z.infer<typeof dialogueSchema>;
export const learnerRunSchema = runPositionSchema.extend({ language_profile_id: uuid, language_id: uuid, publication_id: uuid, lesson_id: uuid,
  content_version_id: uuid, client_sequence: z.number().int().min(0), manifest: learnerManifestSchema,dialogue:dialogueSchema.optional() }).strict();
export type LearnerRun = z.infer<typeof learnerRunSchema>;
export const attemptResultSchema = z.object({ attempt_id: uuid, outcome: z.enum(['correct','incorrect','assisted','accepted']),
  feedback: z.string(), feedback_code:z.literal('target_form_needed').optional(), evaluator_version: z.string(), answer_policy_version: z.string(), run: runPositionSchema, replayed: z.boolean() }).strict();
export const problemSchema = z.object({ type:z.string(),title:z.string(),status:z.number().int(),code:z.string(),detail_safe:z.string(),
  instance:z.string().optional(),correlation_id:uuid,field_errors:z.array(z.object({path:z.string(),code:z.string()})).optional() });

/** Minimal navigation over assigned runs; no manifest, answers or internal media names. */
export const assignedLessonsSchema=z.array(z.object({
  id:uuid,language_profile_id:uuid,publication_id:uuid,
  variety:z.enum(['en-GB','en-US','cs-CZ']),title:z.string().min(1),module_title:z.string().min(1),
  state:runPositionSchema.shape.state,position:z.number().int().nonnegative(),total:z.number().int().positive(),
  unresolved:z.number().int().nonnegative(),unit_kind:z.enum(['lesson','recap']),
}).strict());
export type AssignedLesson=z.infer<typeof assignedLessonsSchema>[number];
