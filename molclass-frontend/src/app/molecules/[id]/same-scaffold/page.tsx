import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cardName, publicMolecules, validId } from "@/lib/moleculeCards";
export const metadata: Metadata = { title: "Molecules sharing a scaffold | MolClass", robots: { index: false, follow: true } };
export default async function SameScaffold({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ after?: string }> }) {
  const { id } = await params;
  const { after = "0" } = await searchParams;
  if (!validId(id) || !/^(0|[1-9]\d*)$/.test(after) || !Number.isSafeInteger(Number(after))) notFound();
  const group = await publicMolecules<{ scaffold: { smiles: string } | null; molecules: { moleculeId: number; name: string | null; inchiKey: string | null }[]; nextAfter: number | null }>(`/${id}/same-scaffold?after=${after}`);
  if (!group) notFound();
  return <section className="mx-auto mt-10 max-w-6xl space-y-6">
    <Link href={`/molecules/${id}`} className="text-blue-600">Back to molecule #{id}</Link>
    <h1 className="text-3xl font-bold">Molecules with the same Murcko scaffold</h1>
    <p className="break-all font-mono text-sm">{group.scaffold?.smiles || "No current scaffold recorded"}</p>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{group.molecules.map(m => <li key={m.moleculeId} className="min-w-0 rounded-xl border border-border p-4">
      <Link prefetch={false} href={`/molecules/${m.moleculeId}`} className="break-all font-semibold text-blue-600">{cardName(m)}</Link><p className="mt-2 text-xs">MolClass #{m.moleculeId}</p>
    </li>)}</ul>
    {!group.molecules.length && <p>No other matching molecules on this page.</p>}
    <nav aria-label="Scaffold result pages" className="flex flex-wrap gap-6 text-blue-600">
      {after !== "0" && <Link href={`/molecules/${id}/same-scaffold`}>First page</Link>}
      {group.nextAfter !== null && <Link prefetch={false} href={`/molecules/${id}/same-scaffold?after=${group.nextAfter}`} rel="next">Next molecules →</Link>}
    </nav>
  </section>;
}
