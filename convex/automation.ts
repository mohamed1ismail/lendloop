import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { signPayload } from "./lib/hmac";
import { Id } from "./_generated/dataModel";

/**
 * Convex -> n8n: when a borrow request is created or changes status, an
 * internal action signs a minimal payload and posts it to the n8n webhook.
 * Only the fields the workflow needs are sent (data minimization).
 */

export const getRequestForNotification = internalQuery({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, { requestId }) => {
    const req = await ctx.db.get(requestId);
    if (!req) return null;
    const tool = await ctx.db.get(req.toolId);
    const borrower = await ctx.db.get(req.borrowerId);
    const lender = await ctx.db.get(req.lenderId);
    return {
      requestId: req._id,
      status: req.status,
      startDate: req.startDate,
      endDate: req.endDate,
      toolName: tool?.name ?? "",
      borrowerName: borrower?.name ?? "",
      borrowerEmail: borrower?.email ?? "",
      lenderName: lender?.name ?? "",
      lenderEmail: lender?.email ?? "",
    };
  },
});

export const recordNotified = internalMutation({
  args: { requestId: v.id("borrowRequests"), event: v.string() },
  handler: async (ctx, { requestId, event }) => {
    await ctx.db.insert("automationEvents", {
      requestId,
      kind: "request_notification",
      detail: `Notification sent to n8n (${event})`,
      at: Date.now(),
    });
  },
});

export const notifyRequestEvent = internalAction({
  args: { requestId: v.id("borrowRequests"), event: v.string() },
  handler: async (ctx, { requestId, event }) => {
    const webhookUrl = process.env.N8N_WEBHOOK_URL;
    const secret = process.env.N8N_SIGNING_SECRET;
    if (!webhookUrl || !secret) {
      // Automation is optional in local dev; record and move on.
      await ctx.runMutation(internal.automation.recordNotified, {
        requestId,
        event: `${event} (skipped: n8n not configured)`,
      });
      return;
    }
    const data = await ctx.runQuery(internal.automation.getRequestForNotification, {
      requestId,
    });
    if (!data) return;
    const payload = { ...data, event };
    const body = JSON.stringify(payload);
    const signature = await signPayload(secret, body);
    // Bounded retry with backoff so a transient n8n outage does not lose
    // the notification, and a persistent failure is recorded (never silent).
    let lastStatus = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-lendloop-signature": signature,
          },
          body,
        });
        if (res.ok) {
          await ctx.runMutation(internal.automation.recordNotified, { requestId, event });
          return;
        }
        lastStatus = res.status;
      } catch {
        lastStatus = -1; // network error
      }
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
    await ctx.runMutation(internal.requests.logAutomationEvent, {
      requestId,
      kind: "notification_failed",
      detail: `n8n webhook failed after 3 attempts (status ${lastStatus})`,
    });
  },
});
