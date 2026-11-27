import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const TOOL_CATEGORIES = [
  "power tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;

export default defineSchema({
  users: defineTable({
    // tokenIdentifier from the Clerk JWT; stable identity key.
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_clerk_id", ["clerkId"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
    // Soft delete so loan history stays intact and admin removals are auditable.
    removedAt: v.optional(v.number()),
    removedBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_category", ["category"]),

  borrowRequests: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    lenderId: v.id("users"), // denormalized for fast inbox queries + ownership checks
    startDate: v.string(), // ISO date (yyyy-mm-dd)
    endDate: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
      v.literal("cancelled"),
    ),
    note: v.optional(v.string()),
    lastReminderAt: v.optional(v.number()),
    createdAt: v.number(),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_status", ["status"]),

  // Idempotent record of reminders sent by n8n. The uniqueness of
  // idempotencyKey is what makes retries safe.
  reminders: defineTable({
    requestId: v.id("borrowRequests"),
    idempotencyKey: v.string(),
    sentAt: v.number(),
  })
    .index("by_request", ["requestId"])
    .index("by_idempotency_key", ["idempotencyKey"]),

  // Audit/activity feed of automation events, shown on loans in the UI.
  automationEvents: defineTable({
    requestId: v.optional(v.id("borrowRequests")),
    toolId: v.optional(v.id("tools")),
    kind: v.string(), // e.g. "request_notification", "overdue_reminder", "status_change"
    detail: v.string(),
    at: v.number(),
  }).index("by_request", ["requestId"]),
});
