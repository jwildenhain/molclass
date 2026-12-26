"use client";
import Link from "next/link";
export default function MoleculeError({ reset }: { reset: () => void }) {
  return <section className="mx-auto mt-12 max-w-2xl space-y-4 rounded-2xl border border-border p-6">
    <h1 className="text-2xl font-bold">Molecule information is temporarily unavailable</h1>
    <p>The registry could not be reached. This does not mean the molecule is missing.</p>
    <button onClick={reset} className="rounded-lg bg-blue-600 px-4 py-2 text-white">Try again</button>
    <Link href="/search" className="ml-4 text-blue-600">Return to search</Link>
  </section>;
}
