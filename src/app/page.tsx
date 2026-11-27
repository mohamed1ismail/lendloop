import Link from "next/link";
import PublicToolList from "@/components/PublicToolList";

export const dynamic = "force-dynamic";

export default function Landing() {
  return (
    <main>
      <section className="hero">
        <h1>LendLoop</h1>
        <p className="muted" style={{ fontSize: 18 }}>
          Borrow what you need. Lend what you don&apos;t.
        </p>
        <Link href="/app">
          <button className="primary" style={{ marginTop: 16, fontSize: 16 }}>
            Sign in to lend or borrow
          </button>
        </Link>
      </section>
      <h2>Available in the neighborhood</h2>
      <p className="muted">
        Sign in to see who owns a tool and to request it.
      </p>
      <PublicToolList />
    </main>
  );
}
