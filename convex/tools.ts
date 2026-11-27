import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { assertOwns, requireAdmin, requireUser } from "./lib/auth";
import { validateToolInput } from "./lib/validate";
import type { QueryCtx } from "./_generated/server";

/**
 * PUBLIC, unauthenticated: the landing page shows name + category only.
 * Owner identity and descriptions are deliberately not selected here
 * (data minimization for anonymous visitors).
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .filter((q) => q.eq(q.field("removedAt"), undefined))
      .collect();
    return tools.map((t) => ({ _id: t._id, name: t.name, category: t.category }));
  },
});

async function withAvailability(ctx: QueryCtx, tools: any[]) {
  const requests = await ctx.db.query("borrowRequests").collect();
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  return tools.map((t: any) => {
    const active = requests.find(
      (r: any) =>
        r.toolId === t._id &&
        r.status === "approved" &&
        r.startDate <= today &&
        r.endDate >= today,
    );
    const pending = requests.some(
      (r: any) => r.toolId === t._id && r.status === "pending",
    );
    return {
      ...t,
      availability: active ? "on loan" : pending ? "requested" : "available",
    };
  });
}

/** Authenticated browse: all tools with availability, optional category filter. */
export const listAll = query({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, { category }) => {
    await requireUser(ctx);
    let tools;
    if (category && category !== "all") {
      tools = await ctx.db
        .query("tools")
        .withIndex("by_category", (q) => q.eq("category", category))
        .collect();
    } else {
      tools = await ctx.db.query("tools").collect();
    }
    tools = tools.filter((t) => t.removedAt === undefined);
    // Attach owner display info for signed-in users only.
    const out: any[] = [];
    for (const t of tools) {
      const owner = await ctx.db.get(t.ownerId);
      out.push({
        ...t,
        ownerName: owner?.name ?? "Unknown",
        ownerTrusted: owner?.trustedLender ?? false,
      });
    }
    return await withAvailability(ctx, out);
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    return await withAvailability(
      ctx,
      tools.filter((t) => t.removedAt === undefined),
    );
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const fields = validateToolInput(args);
    const now = Date.now();
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      ...fields,
      category: args.category,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
  },
  handler: async (ctx, { toolId, ...fields }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new Error("Tool not found");
    assertOwns(user, tool.ownerId); // users edit only their own listings
    await ctx.db.patch(toolId, {
      ...validateToolInput(fields),
      category: fields.category,
      updatedAt: Date.now(),
    });
  },
});

/** Owner can delete their own listing; admin can remove any listing. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new Error("Tool not found");
    if (user.role !== "admin" && tool.ownerId !== user._id) {
      throw new Error("Not allowed: you can only remove your own listings");
    }
    await ctx.db.patch(toolId, {
      removedAt: Date.now(),
      removedBy: user._id,
      updatedAt: Date.now(),
    });
  },
});

/** Admin only: every loan in the system. */
export const listAllLoansAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("borrowRequests").collect();
  },
});
