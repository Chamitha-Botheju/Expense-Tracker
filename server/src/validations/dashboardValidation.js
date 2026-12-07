import { z } from 'zod';

export const summaryQuerySchema = z.object({
  space_id: z.uuid({ error: 'Invalid space_id format' }).optional(),
});

export const trendsQuerySchema = z.object({
  space_id: z.uuid({ error: 'Invalid space_id format' }).optional(),
  period: z.coerce
    .number({ error: 'period must be an integer between 1 and 24' })
    .int()
    .min(1, 'period must be at least 1 month')
    .max(24, 'period must be 24 months or fewer')
    .default(6),
});
