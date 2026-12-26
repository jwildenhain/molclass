# Public molecule cards and search discovery

Each registry molecule has a canonical public card at
`https://molclass.chemgrid.org/molecules/{moleculeId}`. The existing detail URL is
preserved. Core content is server-rendered: names, structure identifiers, supported
stored properties, source dataset registrations, and saved predictions appear in
the initial HTML without requiring JavaScript. The prediction action links to the
existing model-selection workflow, which reuses saved results and offers missing
models. Reading a card does not submit a prediction or calculate features/scaffolds.

`/molecules` is a crawlable directory with keyset pagination (100 cards per page).
The site footer and registry search results link to the directory/cards. All
registry molecules are eligible, including records without predictions. Missing
names fall back to InChIKey or MolClass ID. These are molecule cards: registry
membership does not imply drug approval, clinical use, or experimentally validated
activity. No DrugBank descriptions or clinical claims are imported.

## Card content and caching

The read-only FastAPI routes under `/api/v1/public/molecules` provide:

- `GET /{id}`: identity, stored scaffold, source records, supported calculated
  properties, and the newest saved prediction per model build (up to 200 builds).
  Source registrations are capped at 200; responses and cards flag truncation.
- `GET ?after={id}`: the next 100 identities with a `nextAfter` cursor.
- `GET /sitemap-index`: nonempty 10,000-ID ranges covering the registry.
- `GET /sitemap/{shard}`: existing IDs in one bounded range, sorted by ID. Gaps
  produce no invented URLs. No database migration is needed.

Properties come from the newest successful descriptor vector and its own manifest:
MW, XLogP, TopoPSA, nHBAcc, nHBDon, and nRotB. Only the documented IEEE754_F64_BE
format with matching manifest/vector lengths is decoded. Missing-mask entries and
non-finite values are omitted. The card reports CDK version and calculation date;
these are calculated descriptors, not experimental measurements. Unknown scaffold,
confidence, or applicability values are labelled unknown rather than inferred.

Server fetches revalidate hourly to limit crawler load. New results may take up to
an hour to appear on public cards; interactive model selection still loads current
history. `API_URL` selects the internal FastAPI service. The optional server-only
`MOLECULE_CARD_API_URL` override is used by the test harness; do not set it to a test
fixture in production. Canonical URLs always use `https://molclass.chemgrid.org`.

## Search-engine discovery

Cards supply individual titles/descriptions, canonical URLs, Open Graph metadata,
and escaped `MolecularEntity` JSON-LD. Imported text is escaped both in HTML and
inside structured-data script elements. Missing/invalid IDs return 404; backend
failures remain server errors, never empty successful cards or false 404s.

`/robots.txt` advertises `/sitemap.xml`. The sitemap index links to root-level
`/molecules-{shard}.xml` files, each containing at most 10,000 existing molecule
URLs. Root placement keeps all listed URLs within sitemap scope. Sitemaps return
503 with Retry-After on backend failure. No invented last-modified timestamps are
emitted. Paginated directory pages remain followable but are marked noindex;
individual molecule cards remain indexable.

Submit `https://molclass.chemgrid.org/sitemap.xml` in Google Search Console and Bing
Webmaster Tools using an account that owns the site. Robots discovery works without
that step, but it does not grant access to their indexing reports. Search engines
choose whether and when to index or rank pages; structured data does not guarantee
a special search-result appearance. See Google's [sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).

## Verification and deployment

Run the API tests in `app/tests/test_public_molecules.py` and `npm run test:ui`
from `molclass-frontend`. The UI gate launches a local, read-only fixture server on
port 3102 because browser interception cannot mock Server Component fetches. It
checks crawler HTML, metadata, structured-data escaping, directory/sitemap URLs,
missing records versus outages, responsive layout, and the model-selection link,
alongside the existing search/registration/prediction regressions.

Compile off-host: the production machine has 8 GB RAM and concurrent full builds
previously disrupted service. Apply only scoped changes to the deployed source,
build/test against its locked dependencies, exclude test-time fetch/route caches
from the shipped artifact, and retain exact running-image/source
backups. Only API and frontend images need replacement; predictor, molecule worker,
SDF worker, and database require no restart for this feature.

### Deployment verification — 2026-11-02

Deployed API and frontend using backups/images labelled
`molecule-cards-20261102`. The exact production Next.js 16.2.9 build passed all
160 UI checks across five browser profiles. Nine API tests passed, including the
existing registration-progress contract. The delayed-search test now waits for the
client-only linked preview before clicking, avoiding a pre-hydration test race.

Live verification parsed every sitemap: 11 nonempty shards exposed 60,974 unique
molecule URLs with no duplicates. The Carmofur structure from the supplied DrugBank
example is registry molecule 3463 (stored name `61422-45-5`), with six calculated
properties, thirteen saved model-build results, and two dataset registrations.
Verified its rendered card, initial HTML, canonical URL, MolecularEntity JSON-LD,
robots sitemap declaration, and a real 404 for an unknown molecule. The browser
reported no errors. No prediction jobs were submitted for verification.

Names remain those stored in the registry. Some molecules have catalogue codes or
CAS identifiers instead of common drug names; common-name/synonym enrichment is
separate from making these pages crawlable. Search Console/Bing submission and
indexing reports require the site's owner account and were not performed here.

## Imported names and scaffold neighbours

The card title continues to use the primary registry name, including LOPAC codes.
`compoundNames` adds names from supported imported compound-name/synonym fields,
with dataset/property provenance, under Structure and identifiers. Both WIDE and
OVERFLOW property storage are supported; physical column names are validated before
use. Names are capped at 200 entries and added as escaped JSON-LD alternate names.

Cards show up to 20 other molecules with the exact same current-generation Murcko
scaffold. `GET /api/v1/public/molecules/{id}/same-scaffold?after={id}` provides
keyset pagination (100 per page), used by `/molecules/{id}/same-scaffold`. Relations
exclude the molecule itself and require primary mappings to the same scaffold ID.
The current generation is `v3-cdk-2.12-murcko-v4`; update the API constant alongside
any future predictor scaffold-generation change. Historical versions are not mixed.

No recorded scaffold means unknown coverage, not necessarily an acyclic structure
and never automatically outside domain. See the [2026-11-02 scaffold audit](SCAFFOLD_AUDIT_2026-11-02.md)
for the repaired gaps and remaining failures affecting training-reference coverage.

### Imported names/scaffold deployment verification — 2026-11-02

Deployed the scoped API and frontend changes with exact-image/source backups under
`backups/card-names-scaffolds-20261102` on production. The production-compatible
Next.js build passed all **165 UI checks** across five browser profiles; **11 API
checks** passed, including registration progress. The long-queue regression now
uses a real 31-second wait before refresh because simulated clock advancement
caused WebKit to abort navigation prefetches during reload. It still checks queue
persistence, descriptor/fingerprint progress, completion and no duplicate submission.

Live initial HTML and the browser-rendered card for molecule 38 retain `LOPAC 00667`,
show `AL-8810` with provenance, include its repaired scaffold and link to molecule
153880. JSON-LD includes the imported name. The neighbour card links back to 38.
Molecule 3463 displays the bounded preview and View all link; its group page renders
all 24 matching molecules and excludes itself. API pagination is covered by tests.
Verification did not submit prediction jobs. The deployed artifact excludes all
fetch caches generated by local fixtures.
