import { z } from 'zod';

const spaceNameSchema = z
  .string({ error: 'Space name is required' })
  .trim()
  .min(1, 'Space name cannot be empty')
  .max(80, 'Space name must be 80 characters or fewer');

const customSpaceTypeSchema = z.enum(
  ['project', 'savings', 'business', 'other'],
  {
    error: 'Space type must be one of: project, savings, business, or other',
  }
);

const spaceDescriptionSchema = z
  .string({ error: 'Description must be a string' })
  .trim()
  .max(500, 'Description must be 500 characters or fewer')
  .transform((val) => (val === '' ? null : val))
  .nullable()
  .optional();

export const spaceIdParamSchema = z.object({
  id: z.uuid({ error: 'Invalid space ID format' }),
});

export const listSpacesQuerySchema = z.object({
  status: z
    .enum(['active', 'archived'], {
      error: 'Status filter must be either active or archived',
    })
    .optional(),
});

export const createSpaceSchema = z.object({
  name: spaceNameSchema,
  space_type: customSpaceTypeSchema,
  description: spaceDescriptionSchema,
});

export const updateSpaceSchema = z
  .object({
    name: spaceNameSchema.optional(),
    space_type: customSpaceTypeSchema.optional(),
    description: spaceDescriptionSchema,
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.space_type !== undefined ||
      data.description !== undefined,
    {
      message:
        'At least one field (name, space_type, or description) must be provided',
    }
  );
