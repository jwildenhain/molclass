# Scaffold coverage audit — 2026-11-02

Audited the production registry using the **exact running predictor JAR**, including
its `MurckoScaffoldCore` and CDK dependencies. Calculation ran on-server in an
isolated read-only container capped at 0.5 CPU and 256 MB (128 MB Java heap), with
10 ms pauses between records. Molecular structures were not exported off-server.
The helper is `tools/scaffold-audit/ScaffoldAudit.java`; no chemistry algorithm or
model artifact was changed.

## Findings

At the audit snapshot, 60,975 molecules existed and 2,630 had no scaffold mapping.

| Classification | Molecules | With saved predictions | In published model training sets |
| --- | ---: | ---: | ---: |
| Acyclic: no Murcko framework | 1,903 | 288 | 1,477 across 21 builds |
| Recoverable calculation gap | 10 | 0 | 0 |
| Existing calculation fails | 717 | 0 | 568 across 7 builds |

All 5,674 saved predictions belonging to molecules with missing scaffolds were
for the acyclic group. Their applicability score/domain flag were null, not false
(outside domain). This is consistent with the predictor's scaffold-domain method.

The 717 failures comprise 715 `CDKException` failures during framework construction
and two `IllegalStateException` failures while reading/configuring the structure.
They must not be treated as acyclic or out of domain. The existing predictor skips
failed training scaffolds, so seven published builds have incomplete scaffold
reference coverage. This audit does **not** establish that those builds' saved
scores are wrong, or that the failed structures are chemically invalid. Resolving
those failures requires a separate, versioned chemistry investigation and checking
its effect on model-domain reference sets.

## Repair performed

The ten recoverable records were checked for both framework generation and
framework fingerprinting, then filled using the deployed v4 `ensureScaffold`
implementation. Repair was restricted to IDs classified RECOVERABLE by the saved
read-only audit; it inserts missing derived scaffold records and does not overwrite
historical prediction results. All ten repairs succeeded. None had saved predictions
or belonged to published training sets at the snapshot.

Molecule 38 (`LOPAC 00667`) was one of the repaired records. Its imported
`compound_name` is `AL-8810`. Cards preserve the primary LOPAC label and show this
imported name separately with dataset provenance.

## Reproduction and retained evidence

Compile the helper off-host against `BOOT-INF/lib` from the running predictor JAR.
Run it inside an isolated container using the same image/dependencies/database
configuration. Credentials must remain on-server and must never be logged.
Default execution is read-only; it emits IDs, statuses, and whether saved predictions
exist, not molecular structures. `--diagnose-failures` rechecks only failed IDs from
`/audit/audit.tsv`. `--repair` requires that report and selects only its RECOVERABLE
IDs that still have no mapping. Preserve the report before running either mode.

Production reports are retained under
`/home/tyerschem2/molclass/backups/scaffold-audit-20261102/`.
Scaffold versions v1–v3 also exist historically; every molecule with a stored mapping
at this snapshot had a v4 mapping. Card relations now explicitly use v4 and exact
scaffold IDs, avoiding accidental matches across calculation versions.

### Published training-reference sets with calculation failures

Counts below are distinct training molecules per currently published build; a
molecule may occur in several builds, so rows should not be summed as unique IDs.

| Build | Model | Failed scaffolds | Training molecules |
| ---: | --- | ---: | ---: |
| 21 | Cell Cycle Activation/Inhibition | 23 | 351 |
| 23 | Actin polymerization | 92 | 1,088 |
| 29 | Anti-fungal drug pump selectivity | 3 | 8,341 |
| 137 | Mitochondrial Fusion | 5 | 15,894 |
| 151 | Blood Brain Barrier | 20 | 322 |
| 152 | Molecule Autofluorescence | 398 | 3,930 |
| 157 | Beta-cell transdifferentiation | 34 | 727 |
