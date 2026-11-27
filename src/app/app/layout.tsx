"use client";

import Link from "next/link";
import { useEffect } from "react";
import { UserButton, useUser } from "@clerk/nextjs";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";

export default function AuthedLayout({ children }: { children: React.ReactNode }) {
  const { isLoaded, isSignedIn } = useUser();
  const me = useQuery(api.users.currentUser, isSignedIn ? {} : "skip");
  const upsert = useMutation(api.users.upsertCurrentUser);

  useEffect(() => {
    if (isLoaded && isSignedIn && me === null) {
      upsert({}).catch(() => {});
    }
  }, [isLoaded, isSignedIn, me, upsert]);

  return (
    <>
      <nav className="top">
        <Link className="brand" href="/app">LendLoop</Link>
        <Link href="/app">Browse</Link>
        <Link href="/app/my-listings">My listings</Link>
        <Link href="/app/my-requests">My requests</Link>
        <Link href="/app/incoming">Incoming requests</Link>
        {me?.role === "admin" && <Link href="/app/admin">Admin</Link>}
        <span className="spacer" />
        <UserButton afterSignOutUrl="/" />
      </nav>
      <main>{children}</main>
    </>
  );
}
