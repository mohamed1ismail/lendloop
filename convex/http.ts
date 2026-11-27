import { httpRouter } from "convex/server";
import { httpAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { verifySignature } from "./lib/hmac";
import { Id } from "./_generated/dataModel";

/**
 * HTTP endpoints called BY n8n. Every request must carry a valid
 * x-lendloop-signature header (HMAC-SHA256 with N8N_INBOUND_SECRET).
 *  - GET  /n8n/overdue-loans?date=yyyy-mm-dd  -> loans that are overdue
 *  - POST /n8n/reminder                       -> idempotent reminder write-back
 *
 * Signature scheme:
 *  - GET:  sign "GET /n8n/overdue-loans?date=<value>"
 *  - POST: sign the exact raw request body
 */

const http = httpRouter();

function unauthorized() {
  return new Response(JSON.stringify({ error: "invalid signature" }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
}

export const getOverdueLoans = internalQuery({
  args: { date: v.string() },
  handler: async (ctx, { date }) => {
    const approved = await ctx.db
      .query("borrowRequests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();
    const overdue = approved.filter((r) => r.endDate < date);
    const out: any[] = [];
    for (const r of overdue) {
      const tool = await ctx.db.get(r.toolId);
      const borrower = await ctx.db.get(r.borrowerId);
      const lender = await ctx.db.get(r.lenderId);
      out.push({
        requestId: r._id,
        endDate: r.endDate,
        daysOverdue: Math.floor(
          (Date.parse(date) - Date.parse(r.endDate)) / 86_400_000,
        ),
        toolName: tool?.name ?? "",
        borrowerName: borrower?.name ?? "",
        borrowerEmail: borrower?.email ?? "",
        lenderEmail: lender?.email ?? "",
      });
    }
    return out;
  },
});

export const recordReminder = internalMutation({
  args: {
    requestId: v.id("borrowRequests"),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, { requestId, idempotencyKey }) => {
    // Idempotency: a retried write-back with the same key is a no-op.
    const existing = await ctx.db
      .query("reminders")
      .withIndex("by_idempotency_key", (q) => q.eq("idempotencyKey", idempotencyKey))
      .unique();
    if (existing) return { duplicate: true as const };

    const req = await ctx.db.get(requestId);
    if (!req) throw new Error("Request not found");
    const now = Date.now();
    await ctx.db.insert("reminders", { requestId, idempotencyKey, sentAt: now });
    await ctx.db.patch(requestId, { lastReminderAt: now });
    await ctx.db.insert("automationEvents", {
      requestId,
      kind: "overdue_reminder",
      detail: "Overdue reminder sent via n8n",
      at: now,
    });
    return { duplicate: false as const };
  },
});

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.N8N_INBOUND_SECRET;
    if (!secret) return unauthorized();
    const url = new URL(req.url);
    const date = url.searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
    const signed = `GET /n8n/overdue-loans?date=${date}`;
    const sig = req.headers.get("x-lendloop-signature") ?? "";
    if (!(await verifySignature(secret, signed, sig))) return unauthorized();
    const loans = await ctx.runQuery(internal.http.getOverdueLoans, { date });
    return new Response(JSON.stringify({ loans }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }),
});

http.route({
  path: "/n8n/reminder",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.N8N_INBOUND_SECRET;
    if (!secret) return unauthorized();
    const body = await req.text();
    const sig = req.headers.get("x-lendloop-signature") ?? "";
    if (!(await verifySignature(secret, body, sig))) return unauthorized();
    let parsed: { requestId?: string; idempotencyKey?: string };
    try {
      parsed = JSON.parse(body);
    } catch {
      return new Response(JSON.stringify({ error: "bad json" }), { status: 400 });
    }
    if (!parsed.requestId || !parsed.idempotencyKey) {
      return new Response(JSON.stringify({ error: "missing fields" }), { status: 400 });
    }
    const result = await ctx.runMutation(internal.http.recordReminder, {
      requestId: parsed.requestId as Id<"borrowRequests">,
      idempotencyKey: parsed.idempotencyKey,
    });
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }),
});

export default http;
