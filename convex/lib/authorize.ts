/**
 * Pure authorization rule, unit-tested in tests/authorize.test.ts.
 * Owners may manage their own records; admins may manage any record.
 */

export function assertOwns(
  user: { _id: unknown; role: string },
  ownerId: unknown,
): void {
  if (user.role !== "admin" && user._id !== ownerId) {
    throw new Error("Not allowed: you can only manage your own records");
  }
}
