import { z } from 'zod';
import { daySchema, planSchema } from '@driftline/shared';

/** What is saved in `suggestions.proposal` and `suggestions.approved`, for each kind. */
export const proposalSchemas = {
  delay: z.object({ expectedOn: daySchema }),
  blocker: z.object({ waitsFor: z.uuid() }),
  plan: planSchema,
};
