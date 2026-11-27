"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import NewToolForm from "@/components/NewToolForm";
import type { Tool } from "@/lib/types";


export default function MyListings() {
  const tools = useQuery(api.tools.listMine);
  const remove = useMutation(api.tools.remove);

  return (
    <>
      <div className="spread" style={{ margin: "16px 0" }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>My listings</h1>
        <NewToolForm />
      </div>
      {tools === undefined && <p className="muted">Loading…</p>}
      {tools?.length === 0 && <p className="muted">You have not listed any tools yet.</p>}
      {tools?.map((t: Tool) => (
        <div className="card" key={t._id}>
          <div className="spread">
            <strong>{t.name}</strong>
            <span className={`tag ${t.availability === "available" ? "ok" : "warn"}`}>{t.availability}</span>
          </div>
          <div className="muted">{t.category} · {t.condition}</div>
          <p>{t.description}</p>
          <button
            className="danger"
            onClick={() => {
              if (confirm(`Remove "${t.name}"?`)) remove({ toolId: t._id });
            }}
          >
            Remove
          </button>
        </div>
      ))}
    </>
  );
}
