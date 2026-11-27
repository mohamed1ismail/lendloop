"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { BorrowRequest } from "@/lib/types";


export default function MyRequests() {
  const reqs = useQuery(api.requests.listMine);
  const cancel = useMutation(api.requests.cancel);

  return (
    <>
      <h1 style={{ fontSize: 22, margin: "16px 0" }}>My requests</h1>
      {reqs === undefined && <p className="muted">Loading…</p>}
      {reqs?.length === 0 && <p className="muted">No requests yet. Browse tools to borrow something.</p>}
      {reqs?.map((r: BorrowRequest) => (
        <div className="card" key={r._id}>
          <div className="spread">
            <strong>{r.toolName}</strong>
            <span className={`tag ${r.status === "approved" ? "ok" : r.status === "pending" ? "warn" : ""}`}>
              {r.status}
            </span>
          </div>
          <div className="muted">{r.startDate} → {r.endDate}</div>
          {r.note && <p>{r.note}</p>}
          {r.lastAutomation && (
            <div className="muted">{r.lastAutomation.detail} · {new Date(r.lastAutomation.at).toLocaleString()}</div>
          )}
          {r.status === "pending" && (
            <button className="danger" style={{ marginTop: 8 }} onClick={() => cancel({ requestId: r._id })}>
              Cancel request
            </button>
          )}
        </div>
      ))}
    </>
  );
}
