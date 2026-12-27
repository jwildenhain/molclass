import { cache } from "react";

export const siteUrl = "https://molclass.chemgrid.org";
export type Card = {
  moleculeId: number; name: string | null; inchiKey: string | null;
  canonicalSmiles: string | null; standardInchi: string | null; normalizationStatus: string;
  properties: { code: string; label: string; value: number; unit: string; method: string; calculatedAt: string | null }[];
  compoundNames: { name: string; datasetId: number; datasetName: string; sourceProperty: string }[];
  sameScaffoldMolecules: { moleculeId: number; name: string | null; inchiKey: string | null }[];
  sameScaffoldMore: boolean; scaffoldGeneration: string | null;
  scaffold: string | null; registrationsTruncated: boolean; predictionsTruncated: boolean;
  registrations: { datasetId: number; datasetName: string; sourceIdentifier: string | null }[];
  predictions: { modelDefinitionId: number; modelBuildId: number; modelName: string | null;
    algorithm: string; predictedClass: string; confidenceScore: number | null;
    applicabilityScore: number | null; inApplicabilityDomain: boolean | number | null; createdAt: string }[];
};
export async function publicMolecules<T>(path: string): Promise<T | null> {
  const response = await fetch(`${process.env.MOLECULE_CARD_API_URL || process.env.API_URL || "http://localhost:8000"}/api/v1/public/molecules${path}`, {
    next: { revalidate: 3600 }, signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Molecule registry is temporarily unavailable");
  return response.json() as Promise<T>;
}
export const getCard = cache((id: string) => publicMolecules<Card>(`/${id}`));
export const cardName = (card: { name: string | null; moleculeId: number; inchiKey: string | null }) =>
  card.name?.trim() || card.inchiKey || `Molecule ${card.moleculeId}`;
export function cardDescription(card: Card) {
  const name = cardName(card);
  return `${name.length > 80 ? name.slice(0, 77) + "…" : name}: molecular structure, identifiers, source datasets and ${card.predictions.length}${card.predictionsTruncated ? "+" : ""} saved model ${card.predictions.length === 1 ? "result" : "results"} in MolClass.`;
}
export const validId = (id: string) => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id));
