import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MoleculeStructure } from "@/components/MoleculeStructure";
import { cardDescription, cardName, getCard, siteUrl, validId } from "@/lib/moleculeCards";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!validId(id)) notFound();
  const card = await getCard(id);
  if (!card) notFound();
  const name = cardName(card);
  const title = `${name.length > 100 ? name.slice(0, 97) + "…" : name} — structure and predictions | MolClass`;
  const description = cardDescription(card);
  return { title, description, alternates: { canonical: `${siteUrl}/molecules/${id}` },
    openGraph: { title, description, url: `${siteUrl}/molecules/${id}`, type: "website", siteName: "MolClass" },
    robots: { index: true, follow: true } };
}
const percent = (value: number | null) => value == null ? "Not recorded" : `${(value * 100).toFixed(1)}%`;
export default async function MoleculeCard({ params }: Props) {
  const { id } = await params;
  if (!validId(id)) notFound();
  const card = await getCard(id);
  if (!card) notFound();
  const name = cardName(card);
  const description = cardDescription(card);
  const identifiers = [
    ["MolClass ID", String(card.moleculeId)], ["InChIKey", card.inchiKey],
    ["Canonical SMILES", card.canonicalSmiles], ["Standard InChI", card.standardInchi],
    ["Stored Murcko scaffold", card.scaffold],
  ];
  const structured = { "@context": "https://schema.org", "@type": "MolecularEntity",
    "@id": `${siteUrl}/molecules/${id}#molecule`, name, description,
    alternateName: [...new Set(card.compoundNames.map(n => n.name))],
    url: `${siteUrl}/molecules/${id}`, identifier: `MolClass:${id}`,
    ...(card.inchiKey ? { inChIKey: card.inchiKey } : {}),
    ...(card.standardInchi ? { inChI: card.standardInchi } : {}),
    ...(card.canonicalSmiles ? { smiles: card.canonicalSmiles } : {}),
    image: `${siteUrl}/api/v3/molecules/${id}/structure.svg` };
  return <article className="mx-auto mt-10 max-w-6xl space-y-8 [overflow-wrap:anywhere]">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }} />
    <nav aria-label="Molecule navigation" className="flex flex-wrap gap-5 text-sm text-blue-600">
      <Link href="/molecules">Molecule directory</Link><Link href="/search">Search molecules</Link>
    </nav>
    <header className="flex flex-col gap-6 rounded-2xl border border-border bg-card/60 p-6 sm:flex-row">
      <MoleculeStructure moleculeId={card.moleculeId} size={180} />
      <div className="min-w-0 space-y-3">
        <p className="text-xs uppercase tracking-widest text-blue-600">Molecule card · MolClass #{id}</p>
        <h1 className="break-all text-3xl font-bold">{name}</h1>
        <p className="text-sm">{card.registrations.length}{card.registrationsTruncated ? "+" : ""} source {card.registrations.length === 1 ? "record" : "records"} · {card.predictions.length}{card.predictionsTruncated ? "+" : ""} saved {card.predictions.length === 1 ? "prediction" : "predictions"}</p>
        <Link href={`/search?tab=models&molecules=${id}`} className="inline-block rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white">Explore classification models</Link>
      </div>
    </header>
    <section aria-labelledby="identifiers" className="rounded-2xl border border-border bg-card/60 p-6">
      <h2 id="identifiers" className="text-xl font-bold">Structure and identifiers</h2>
      <dl className="mt-5 grid gap-5 sm:grid-cols-2">
        {card.compoundNames.length > 0 && <div className="min-w-0 sm:col-span-2"><dt className="text-sm text-muted-foreground">Imported compound names</dt>
          <dd className="mt-2 space-y-2">{card.compoundNames.map((entry, i) => <div key={i}>
            <span className="break-words font-semibold">{entry.name}</span>
            <span className="ml-2 text-xs text-muted-foreground">{entry.datasetName} · {entry.sourceProperty}</span>
          </div>)}</dd></div>}
        {identifiers.map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 break-all font-mono text-sm">{value || "Not recorded"}</dd>
      </div>)}</dl>
      <p className="mt-5 break-words text-xs text-muted-foreground">Registry normalization: {card.normalizationStatus}. A registry entry does not establish drug approval or clinical use.</p>
    </section>
    <section aria-labelledby="same-scaffold" className="rounded-2xl border border-border bg-card/60 p-6">
      <h2 id="same-scaffold" className="text-xl font-bold">Molecules with the same Murcko scaffold</h2>
      {card.scaffold ? <>
        <p className="mt-2 text-sm text-muted-foreground">Exact matches to the stored ring-and-linker framework. Sharing a scaffold does not by itself establish activity or applicability to a model.</p>
        {card.sameScaffoldMolecules.length ? <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{card.sameScaffoldMolecules.map(m => <li key={m.moleculeId} className="min-w-0">
          <Link prefetch={false} href={`/molecules/${m.moleculeId}`} className="break-all text-blue-600 hover:underline">{cardName(m)}</Link>
          <span className="ml-2 text-xs text-muted-foreground">#{m.moleculeId}</span>
        </li>)}</ul> : <p className="mt-4">No other molecules currently have this stored scaffold.</p>}
        {card.sameScaffoldMore && <Link prefetch={false} href={`/molecules/${id}/same-scaffold`} className="mt-4 inline-block text-blue-600">View all molecules with this scaffold →</Link>}
      </> : <p className="mt-3 text-sm text-muted-foreground">No scaffold is recorded for the current calculation version. This can mean an acyclic structure or an incomplete calculation; it does not mean outside the model domain.</p>}
    </section>
    <section aria-labelledby="properties" className="rounded-2xl border border-border bg-card/60 p-6">
      <h2 id="properties" className="text-xl font-bold">Calculated molecular properties</h2>
      <p className="mt-2 text-sm text-muted-foreground">Stored descriptor calculations, not measured experimental values.</p>
      {card.properties.length ? <dl className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{card.properties.map(p => <div key={p.code}>
        <dt className="text-sm text-muted-foreground">{p.label}</dt>
        <dd className="mt-1 text-lg font-semibold">{Number(p.value.toFixed(3))} {p.unit}</dd>
        <dd className="text-xs text-muted-foreground">{p.method}{p.calculatedAt ? ` · ${p.calculatedAt.slice(0, 10)}` : ""}</dd>
      </div>)}</dl> : <p className="mt-4">No supported property calculations recorded.</p>}
    </section>
    <section aria-labelledby="predictions">
      <h2 id="predictions" className="text-xl font-bold">Saved model predictions</h2>
      <p className="mt-2 text-sm text-muted-foreground">Computational predictions, not experimental measurements or clinical guidance. Results depend on the model build; applicability indicates similarity to its training chemistry.</p>
      {card.predictions.length === 0 ? <p className="mt-5 rounded-xl border border-dashed border-border p-6">No saved predictions yet. Explore classification models to choose a prediction.</p> :
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{card.predictions.map(p => <article key={p.modelBuildId} className="min-w-0 space-y-3 rounded-2xl border border-border bg-card/60 p-5">
          <h3 className="break-words font-semibold">{p.modelName || `Model ${p.modelDefinitionId}`}</h3>
          <p className="text-xs text-muted-foreground">{p.algorithm} · model #{p.modelDefinitionId} · build #{p.modelBuildId}</p>
          <p className="break-words text-xl font-bold">{p.predictedClass}</p>
          <dl className="space-y-2 text-sm"><div><dt>Model confidence</dt><dd>{percent(p.confidenceScore)}</dd></div>
            <div><dt>Applicability domain</dt><dd>{p.inApplicabilityDomain == null ? "Undetermined" : p.inApplicabilityDomain ? "In domain" : "Outside domain"}</dd></div>
            <div><dt>Scaffold similarity</dt><dd>{percent(p.applicabilityScore)}</dd></div></dl>
          <p className="text-xs text-muted-foreground">Recorded <time dateTime={p.createdAt}>{p.createdAt.slice(0, 10)}</time></p>
        </article>)}</div>}
      {card.predictionsTruncated && <p className="mt-3 text-sm">Showing the 200 most recent model builds with results.</p>}
    </section>
    <section aria-labelledby="sources" className="rounded-2xl border border-border bg-card/60 p-6">
      <h2 id="sources" className="text-xl font-bold">Source datasets</h2>
      <p className="mt-2 text-sm text-muted-foreground">Dataset registrations and identifiers stored in MolClass.</p>
      {card.registrations.length ? <ul className="mt-4 divide-y divide-border">{card.registrations.map((r, i) => <li key={`${r.datasetId}-${i}`} className="space-y-1 break-words py-3">
        <p className="font-medium">{r.datasetName}</p><p className="text-xs text-muted-foreground">Dataset #{r.datasetId} · {r.sourceIdentifier || "No source identifier recorded"}</p>
      </li>)}</ul> : <p className="mt-4">No dataset registrations recorded.</p>}
      {card.registrationsTruncated && <p className="mt-3 text-sm">Showing the first 200 source records.</p>}
    </section>
  </article>;
}
