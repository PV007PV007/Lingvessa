import {z} from 'zod';
import {UUID_PATTERN} from '../../domain/src/identity.js';

// These are communicative goals, never new mastery facets. The author decides
// which goal each typed turn practises and supplies the allowed whole replies.
const turnGoal=z.enum(['greet','greet_and_name','give_name','give_origin','ask_origin',
  'ask_to_repeat','return_close']);
export const productionPolicySchema=z.discriminatedUnion('kind',[
  z.object({version:z.literal('typed-goal-1'),kind:z.literal('turn'),goal:turnGoal}).strict(),
  z.object({
    version:z.literal('typed-goal-1'),kind:z.literal('paragraph'),goal:z.literal('introduce_self'),
    // One cue per sentence position. Only a prefix of the positions may be required.
    minimum:z.number().int().min(2).max(8),
    cues:z.array(z.string().trim().min(1).max(500)).min(2).max(8),
  }).strict(),
]);

// The summary contains no submitted text, feedback, model replies, or answer policy.
export const productionSummarySchema=z.array(z.object({
  item_id:z.string().regex(UUID_PATTERN),
  goal:z.union([turnGoal,z.literal('introduce_self')]),
  status:z.enum(['independent','corrected','hinted','revealed','unresolved']),
}).strict()).min(1);
export type ProductionSummary=z.infer<typeof productionSummarySchema>;
