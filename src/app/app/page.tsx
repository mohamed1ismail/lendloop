"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { CATEGORIES } from "@/lib/categories";
import RequestForm from "@/components/RequestForm";
import { Id } from "../../../convex/_generated/dataModel";
import type { Tool } from "@/lib/types";

export default function Browse() {
  const [category, setCategory] = useState("all");
  const [requesting, setRequesting] = useState<Id<"tools"> | null>(null);
  const tools = useQuery(api.tools.listAll, { category });
  const me = useQuery(api.users.currentUser);

  return (
    <>
      <div className="spread" style={{ margin: "16px 0" }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Browse tools</h1>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{ width: "auto" }}
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      {tools === undefined && <p className="muted">Loading…</p>}
      {tools?.length === 0 && <p className="muted">No tools in this category yet.</p>}
      <div className="grid">
        {tools?.map((t: Tool) => (
          <div className="card" key={t._id}>
            <div className="spread">
              <strong>{t.name}</strong>
              <span className={`tag ${t.availability === "available" ? "ok" : "warn"}`}>
                {t.availability}
              </span>
            </div>
            <div className="muted" style={{ margin: "6px 0" }}>
              {t.category} · {t.condition}
            </div>
            <p style={{ margin: "6px 0" }}>{t.description}</p>
            <div className="muted">
              from {t.ownerName}
              {t.ownerTrusted && <span className="tag ok" style={{ marginLeft: 6 }}>Trusted Lender</span>}
            </div>
            {me && t.ownerId !== me._id && t.availability === "available" && (
              <button
                className="primary"
                style={{ marginTop: 10 }}
                onClick={() => setRequesting(t._id)}
              >
                Request to borrow
              </button>
            )}
            {requesting === t._id && (
              <RequestForm toolId={t._id} onClose={() => setRequesting(null)} />
            )}
          </div>
        ))}
      </div>
    </>
  );
}
