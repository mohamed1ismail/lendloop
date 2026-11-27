"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { BorrowRequest } from "@/lib/types";


export default function Incoming() {
  const reqs = useQuery(api.requests.listIncoming);
  const decide = useMutation(api.requests.decide);
  const markReturned = useMutation(api.requests.markReturned);

  return (
    <>
      <h1 style={{ fontSize: 22, margin: "16px 0" }}>Incoming requests</h1>
      {reqs === undefined && <p className="muted">Loading…</p>}
      {reqs?.length === 0 && <p className="muted">Nobody has requested your tools yet.</p>}
      {reqs?.map((r: BorrowRequest) => (
        <div className="card" key={r._id}>
          <div className="spread">
            <strong>{r.toolName}</strong>
            <span className={`tag ${r.status === "approved" ? "ok" : r.status === "pending" ? "warn" : ""}`}>
              {r.status}
            </span>
          </div>
          <div className="muted">{r.borrowerName} · {r.startDate} → {r.endDate}</div>
          {r.note && <p>{r.note}</p>}
          {r.lastAutomation && (
            <div className="muted">{r.lastAutomation.detail} · {new Date(r.lastAutomation.at).toLocaleString()}</div>
          )}
          <div className="row" style={{ marginTop: 8 }}>
            {r.status === "pending" && (
              <>
                <button className="primary" onClick={() => decide({ requestId: r._id, approve: true })}>Approve</button>
                <button onClick={() => decide({ requestId: r._id, approve: false })}>Decline</button>
              </>
            )}
            {r.status === "approved" && (
              <button className="primary" onClick={() => markReturned({ requestId: r._id })}>
                Mark as returned
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
