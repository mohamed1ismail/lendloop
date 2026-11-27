import { mutation, query, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { requireUser } from "./lib/auth";
import { hasDateClash, validateDateRange } from "./lib/validate";
import type { QueryCtx } from "./_generated/server";

/** Borrower view: requests I made. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const reqs = await ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    return await enrich(ctx, reqs);
  },
});

/** Lender view: requests on my tools. */
export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const reqs = await ctx.db
      .query("borrowRequests")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();
    return await enrich(ctx, reqs);
  },
});

async function enrich(ctx: QueryCtx, reqs: any[]) {
  const out: any[] = [];
  for (const r of reqs) {
    const tool = await ctx.db.get(r.toolId);
    const borrower = await ctx.db.get(r.borrowerId);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_request", (q) => q.eq("requestId", r._id))
      .collect();
    events.sort((a: any, b: any) => b.at - a.at);
    out.push({
      ...r,
      toolName: tool?.name ?? "(removed tool)",
      toolCategory: tool?.category ?? "",
      borrowerName: borrower?.name ?? "Unknown",
      lastAutomation: events[0] ?? null,
    });
  }
  out.sort((a, b) => b.createdAt - a.createdAt);
  return out;
}

export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const today = new Date().toISOString().slice(0, 10);
    validateDateRange(args.startDate, args.endDate, today);

    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.removedAt !== undefined) throw new Error("Tool not found");
    if (tool.ownerId === user._id) throw new Error("You cannot borrow your own tool");

    // No overlapping approved loan for the same tool.
    const existing = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .collect();
    if (
      hasDateClash(existing, args.startDate, args.endDate, {
        statuses: ["approved", "pending"],
      })
    ) {
      throw new Error("Tool is already booked for those dates");
    }

    const id = await ctx.db.insert("borrowRequests", {
      toolId: tool._id,
      borrowerId: user._id,
      lenderId: tool.ownerId,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      note: args.note?.slice(0, 280),
      createdAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestEvent, {
      requestId: id,
      event: "created",
    });
    return id;
  },
});

/** Lender approves or declines a request on their own tool. */
export const decide = mutation({
  args: { requestId: v.id("borrowRequests"), approve: v.boolean() },
  handler: async (ctx, { requestId, approve }) => {
    const user = await requireUser(ctx);
    const req = await ctx.db.get(requestId);
    if (!req) throw new Error("Request not found");
    if (req.lenderId !== user._id && user.role !== "admin") {
      throw new Error("Only the tool owner can decide on this request");
    }
    if (req.status !== "pending") throw new Error("Request already decided");

    if (approve) {
      // Re-check for an overlapping approved loan before approving.
      const others = await ctx.db
        .query("borrowRequests")
        .withIndex("by_tool", (q) => q.eq("toolId", req.toolId))
        .collect();
      if (
        hasDateClash(others, req.startDate, req.endDate, {
          statuses: ["approved"],
          excludeId: req._id,
        })
      ) {
        throw new Error("Dates clash with an approved loan");
      }
    }

    await ctx.db.patch(requestId, {
      status: approve ? "approved" : "declined",
      decidedAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestEvent, {
      requestId,
      event: approve ? "approved" : "declined",
    });
  },
});

/** Borrower cancels their own pending request. */
export const cancel = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const user = await requireUser(ctx);
    const req = await ctx.db.get(requestId);
    if (!req) throw new Error("Request not found");
    if (req.borrowerId !== user._id) throw new Error("Not your request");
    if (req.status !== "pending") throw new Error("Only pending requests can be cancelled");
    await ctx.db.patch(requestId, { status: "cancelled", decidedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestEvent, {
      requestId,
      event: "cancelled",
    });
  },
});

/** Lender marks an approved loan as returned. */
export const markReturned = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const user = await requireUser(ctx);
    const req = await ctx.db.get(requestId);
    if (!req) throw new Error("Request not found");
    if (req.lenderId !== user._id && user.role !== "admin") {
      throw new Error("Only the tool owner can mark a loan returned");
    }
    if (req.status !== "approved") throw new Error("Loan is not active");
    await ctx.db.patch(requestId, { status: "returned", returnedAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.automation.notifyRequestEvent, {
      requestId,
      event: "returned",
    });
  },
});

/** Internal: record an automation event (called from automation + http). */
export const logAutomationEvent = internalMutation({
  args: {
    requestId: v.optional(v.id("borrowRequests")),
    toolId: v.optional(v.id("tools")),
    kind: v.string(),
    detail: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("automationEvents", { ...args, at: Date.now() });
  },
});
