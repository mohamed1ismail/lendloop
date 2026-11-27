import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getCurrentUser, isAdminEmail, requireAdmin, requireUser } from "./lib/auth";

/**
 * Called once from the client after first sign-in. Creates the user record
 * if needed and returns it. Role is assigned here (admin emails come from
 * the ADMIN_EMAILS env var) and never accepted from the client.
 */
export const upsertCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    if (existing) return existing;

    const email = identity.email ?? "";
    const now = Date.now();
    const id = await ctx.db.insert("users", {
      clerkId: identity.tokenIdentifier,
      email,
      name: identity.name ?? email.split("@")[0] ?? "Neighbor",
      role: isAdminEmail(email) ? "admin" : "user",
      trustedLender: false,
      createdAt: now,
    });
    return await ctx.db.get(id);
  },
});

export const currentUser = query({
  args: {},
  handler: async (ctx) => await getCurrentUser(ctx),
});

/** Admin only: flag a lender as a Trusted Lender. */
export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/** Admin only: list all users for the admin panel. */
export const listUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("users").collect();
  },
});
