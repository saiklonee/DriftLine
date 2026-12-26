import { z } from 'zod';

/** The roles that every workspace has. */
export const roleSchema = z.enum(['owner', 'admin', 'member']);
export type Role = z.infer<typeof roleSchema>;

/** What an owner can switch on in a role of their own. The words are actions of `can`. */
export const powerSchema = z.enum([
  'tasks.assign',
  'projects.manage',
  'invites.manage',
  'discussion.moderate',
  'audit.read',
]);
export type Power = z.infer<typeof powerSchema>;

/** A role that an owner made, such as "Team lead". */
export const customRoleSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  powers: z.array(powerSchema),
});
export type CustomRole = z.infer<typeof customRoleSchema>;

export const customRoleListSchema = z.array(customRoleSchema);

export const MAX_ROLE_NAME = 30;

// The body for both "create" and "change".
export const customRoleInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(MAX_ROLE_NAME, `Use ${MAX_ROLE_NAME} characters or fewer.`),
  // Always in the same order and without repeats, so two lists are easy to compare.
  powers: z
    .array(powerSchema)
    .transform((chosen) => powerSchema.options.filter((power) => chosen.includes(power))),
});
export type CustomRoleInput = z.infer<typeof customRoleInputSchema>;

/**
 * Everything that decides what someone may do in a workspace. People with a custom
 * role are members, and may also do what that role adds.
 */
export const accessSchema = z.object({
  role: roleSchema,
  customRole: customRoleSchema.nullable(),
});
export type Access = z.infer<typeof accessSchema>;

/** The role to give to someone. */
export const roleChoiceSchema = z
  .object({ role: roleSchema, customRoleId: z.uuid().nullable().default(null) })
  .refine(isPossible, 'Only a member can have a custom role.');
export type RoleChoice = z.infer<typeof roleChoiceSchema>;

export function isPossible({ role, customRoleId }: { role: Role; customRoleId: string | null }) {
  return customRoleId === null || role === 'member';
}
