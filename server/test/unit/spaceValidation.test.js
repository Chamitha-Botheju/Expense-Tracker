import { describe, expect, it } from 'vitest';
import {
  createSpaceSchema,
  listSpacesQuerySchema,
  spaceIdParamSchema,
  updateSpaceSchema,
} from '../../src/validations/spaceValidation.js';

const spaceId = '11111111-1111-4111-8111-111111111111';

describe('financial space schemas', () => {
  it('accepts custom space types and trims names/descriptions', () => {
    const result = createSpaceSchema.safeParse({
      name: '  Vacation Savings  ',
      space_type: 'savings',
      description: '  Travel fund  ',
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      name: 'Vacation Savings',
      space_type: 'savings',
      description: 'Travel fund',
    });
  });

  it('accepts name and description boundaries and normalizes blank descriptions', () => {
    expect(
      createSpaceSchema.safeParse({
        name: 'x'.repeat(80),
        space_type: 'other',
        description: 'x'.repeat(500),
      }).success
    ).toBe(true);
    expect(
      createSpaceSchema.parse({
        name: 'Space',
        space_type: 'project',
        description: '   ',
      }).description
    ).toBeNull();
  });

  it.each([
    [{ name: '   ', space_type: 'project' }],
    [{ name: 'x'.repeat(81), space_type: 'project' }],
    [{ name: 'Space', space_type: 'general' }],
    [{ name: 'Space', space_type: 'project', description: 'x'.repeat(501) }],
  ])('rejects invalid custom space input %#', (input) => {
    expect(createSpaceSchema.safeParse(input).success).toBe(false);
  });

  it('requires a field for updates and supports description-only updates', () => {
    expect(updateSpaceSchema.safeParse({}).success).toBe(false);
    expect(updateSpaceSchema.safeParse({ description: 'Updated description' }).success).toBe(true);
  });

  it('accepts supported list statuses and rejects other values', () => {
    expect(listSpacesQuerySchema.safeParse({ status: 'active' }).success).toBe(true);
    expect(listSpacesQuerySchema.safeParse({ status: 'archived' }).success).toBe(true);
    expect(listSpacesQuerySchema.safeParse({ status: 'deleted' }).success).toBe(false);
  });

  it('validates space ID UUID format', () => {
    expect(spaceIdParamSchema.safeParse({ id: spaceId }).success).toBe(true);
    expect(spaceIdParamSchema.safeParse({ id: 'bad-id' }).success).toBe(false);
  });
});
