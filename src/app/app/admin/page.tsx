"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { BorrowRequest, Tool, UserRecord } from "@/lib/types";


export default function Admin() {
  const me = useQuery(api.users.currentUser);
  const users = useQuery(api.users.listUsers, me?.role === "admin" ? {} : "skip");
  const loans = useQuery(api.tools.listAllLoansAdmin, me?.role === "admin" ? {} : "skip");
  const tools = useQuery(api.tools.listAll, me?.role === "admin" ? { category: "all" } : "skip");
  const setTrusted = useMutation(api.users.setTrustedLender);
  const remove = useMutation(api.tools.remove);

  if (me === undefined) return <p className="muted">Loading…</p>;
  if (me?.role !== "admin") return <p>Admins only.</p>;

  return (
    <>
      <h1 style={{ fontSize: 22, margin: "16px 0" }}>Admin</h1>

      <h2 style={{ fontSize: 16 }}>Lenders</h2>
      {users?.map((u: UserRecord) => (
        <div className="card row spread" key={u._id}>
          <div>
            <strong>{u.name}</strong> <span className="muted">{u.email}</span>
            {u.role === "admin" && <span className="tag" style={{ marginLeft: 6 }}>admin</span>}
          </div>
          <button
            className={u.trustedLender ? "" : "primary"}
            onClick={() => setTrusted({ userId: u._id, trusted: !u.trustedLender })}
          >
            {u.trustedLender ? "Remove Trusted Lender" : "Mark Trusted Lender"}
          </button>
        </div>
      ))}

      <h2 style={{ fontSize: 16 }}>All listings (admin can remove any)</h2>
      {tools?.map((t: Tool) => (
        <div className="card row spread" key={t._id}>
          <div><strong>{t.name}</strong> <span className="muted">· {t.ownerName}</span></div>
          <button className="danger" onClick={() => remove({ toolId: t._id })}>Remove</button>
        </div>
      ))}

      <h2 style={{ fontSize: 16 }}>All loans</h2>
      {loans?.length === 0 && <p className="muted">No loans yet.</p>}
      {loans?.map((l: BorrowRequest) => (
        <div className="card" key={l._id}>
          <span className="tag">{l.status}</span>{" "}
          <span className="muted">{l.startDate} → {l.endDate}</span>
        </div>
      ))}
    </>
  );
}
