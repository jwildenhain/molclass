import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cardName, publicMolecules, siteUrl } from "@/lib/moleculeCards";

type Props = { searchParams: Promise<{ after?: string }> };
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { after } = await searchParams;
  return { title: "Molecule directory — structures and predictions | MolClass",
    description: "Browse MolClass molecule cards with chemical identifiers, source datasets and saved classification results.",
    alternates: { canonical: `${siteUrl}/molecules${after && after !== "0" ? `?after=${after}` : ""}` },
    robots: { index: !after || after === "0", follow: true } };
}
export default async function Molecules({ searchParams }: Props) {
  const { after = "0" } = await searchParams;
  if (!/^(0|[1-9]\d*)$/.test(after) || !Number.isSafeInteger(Number(after))) notFound();
  const data = await publicMolecules<{ molecules: { moleculeId: number; name: string | null; inchiKey: string | null }[]; nextAfter: number | null }>(`?after=${after}`);
  if (!data) throw new Error("Molecule directory unavailable");
  return <div className="mx-auto mt-10 max-w-6xl space-y-6">
    <header><h1 className="text-3xl font-bold">Molecule directory</h1><p className="mt-3 text-muted-foreground">Explore structures, source datasets and saved model predictions for molecules registered in MolClass.</p>
      <Link href="/search" className="mt-4 inline-block text-blue-600">Search by molecule name, identifier or structure →</Link></header>
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{data.molecules.map(m => <li key={m.moleculeId} className="min-w-0 rounded-xl border border-border bg-card/60 p-5">
      <Link prefetch={false} href={`/molecules/${m.moleculeId}`} className="break-all font-semibold text-blue-600 hover:underline">{cardName(m)}</Link>
      <p className="mt-2 text-xs text-muted-foreground">MolClass #{m.moleculeId}</p><p className="mt-2 break-all font-mono text-xs">{m.inchiKey}</p>
    </li>)}</ul>
    {!data.molecules.length && <p>No molecules on this page.</p>}
    <nav aria-label="Directory pages" className="flex gap-6 text-blue-600">
      {after !== "0" && <Link href="/molecules">First page</Link>}
      {data.nextAfter !== null && <Link prefetch={false} href={`/molecules?after=${data.nextAfter}`} rel="next">Next molecules →</Link>}
    </nav>
  </div>;
}
