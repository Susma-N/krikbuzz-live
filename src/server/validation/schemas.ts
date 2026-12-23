import { z } from 'zod';

export const signupSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address').max(160),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
  displayName: z
    .string()
    .trim()
    .min(2, 'Display name must be at least 2 characters')
    .max(40, 'Display name cannot exceed 40 characters'),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const predictionSchema = z
  .object({
    bucket: z.enum(['0-5', '6-10', '11+'], {
      errorMap: () => ({ message: 'Bucket must be one of: 0-5, 6-10, 11+' }),
    }),
    over: z.coerce.number().int().min(1).max(50).optional(),
    overNumber: z.coerce.number().int().min(1).max(50).optional(),
    innings: z.union([z.literal(1), z.literal(2)]).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.over !== undefined &&
      data.overNumber !== undefined &&
      data.over !== data.overNumber
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['over'],
        message: 'Conflicting values provided for "over" and "overNumber".',
      });
    }
  })
  .transform(({ over, overNumber, ...rest }) => ({
    ...rest,
    overNumber: overNumber ?? over,
  }));

export const chatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(400, 'Message cannot exceed 400 characters'),
});

export const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, 'Question must be at least 3 characters')
    .max(300, 'Question cannot exceed 300 characters'),
});

export const simulateSchema = z.object({
  action: z
    .enum(['step', 'start', 'pause', 'reset', 'burst', 'custom'])
    .optional()
    .default('step'),
  count: z.coerce.number().int().min(1).max(12).optional().default(1),
  delivery: z
    .object({
      runsOffBat: z.number().int().min(0).max(6).optional(),
      extraType: z.enum(['wide', 'noball', 'bye', 'legbye']).nullable().optional(),
      extraRuns: z.number().int().min(0).max(6).optional(),
      isWicket: z.boolean().optional(),
      wicketType: z.enum(['bowled', 'caught', 'lbw', 'run out', 'stumped']).nullable().optional(),
    })
    .optional(),
});
