import {z} from 'zod';
import type {ActivityContract} from './lesson.js';
import {UUID_PATTERN} from '../../domain/src/identity.js';

const id=z.string().regex(UUID_PATTERN);
const count=z.number().int().min(1).max(20);

// Authored references only. The learner never supplies a filter, item or cap.
export const warmupPlanSchema=z.object({
  version:z.literal('prior-practice-1'),count,item_ids:z.array(id).min(1).max(100),
}).strict().refine(plan=>plan.item_ids.length>=plan.count&&new Set(plan.item_ids).size===plan.item_ids.length,
  'Warm-up requires a distinct pool covering its requested size');

// Both authoring and delivery exclude fragments of a longer exchange.
export function isWarmupTarget(a:ActivityContract){
  return !a.presentation.media_refs.length&&['single','text'].includes(a.response.kind)
    &&a.learning.evidence_map.length>0&&a.learning.knowledge_refs.length>0
    &&!['role_play','dialogue_chain'].includes(a.type);
}

// No future prompts, source attempts, facet estimates or answers in the projection.
export const warmupViewSchema=z.discriminatedUnion('state',[
  z.object({state:z.literal('off')}).strict(),
  z.object({state:z.literal('ready'),count}).strict(),
  z.object({state:z.literal('active'),count,position:z.number().int().nonnegative(),
    session_id:id,run_id:id,reason:z.enum(['due','unresolved_mistake','weak_or_uncertain','selected','limited_recycle'])}).strict(),
  z.object({state:z.literal('completed'),count,skipped:z.number().int().nonnegative()}).strict(),
]);
export type WarmupView=z.infer<typeof warmupViewSchema>;
