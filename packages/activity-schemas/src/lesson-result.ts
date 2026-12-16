import {z} from 'zod';
import {UUID_PATTERN} from '../../domain/src/identity.js';
import {productionSummarySchema} from './production.js';

const id=z.string().regex(UUID_PATTERN);
const count=z.number().int().nonnegative();
export const lessonResultSchema=z.object({
  items:z.array(z.object({
    item_id:id,had_error:z.boolean(),revealed:z.boolean(),unresolved:z.boolean(),
    outcome:z.enum(['accepted','correct','assisted','incorrect','speech_correct','speech_incorrect','speech_unavailable']),
  }).strict()),
  module:z.object({
    total:count,completed:count,
    next:z.object({id,title:z.string().min(1),unit_kind:z.enum(['lesson','recap'])}).strict().nullable(),
  }).strict().nullable(),
}).strict();

export const lessonSummarySchema=z.looseObject({
  run_id:id,
  skills:z.array(z.looseObject({
    skill:z.string(),estimate:z.number(),uncertainty:z.number(),evidence_count:count,
  })),
  practice:lessonResultSchema.optional(),
  production:productionSummarySchema.optional(),
});
export type LessonSummary=z.infer<typeof lessonSummarySchema>;
