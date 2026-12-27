# MolClass handover

Updated: 2026-10-25

Repository: `/mnt/wdc_store/gitlab/molclass`

Primary branch: `master`

Production site: `https://molclass.chemgrid.org/`

## Scope and safety boundary

The current work is a local production-readiness batch. Production was not
deployed to or mutated. Previous public ChemGrid checks were read-only. Source
synchronization, local runtime changes, and production deployment are separate
operations and require separate decisions.

At the start of documentation consolidation, local `master` and `origin/master`
were at `f764e1b`. The working tree contains the uncommitted implementation batch
described below. Do not discard individual files as unrelated without first
checking the complete diff.

## Pending implementation batch

- V14 seals append-only feature-profile revisions and captures exact build-time
  feature contracts, raw widths, hashes, and provenance.
- V14 is compatible with MariaDB 10.11: it avoids unsupported JSON casts, stages
  hashes before satisfying the seal constraint, and uses trigger forms accepted
  by MariaDB.
- `tools/apply-v14-local.sh` rehearses V14 in a disposable database, creates a
  scoped backup, validates the result, and refuses partial or repeated migration.
- Feature generation creates new profile revisions instead of mutating sealed
  contracts and recognizes the persisted descriptor success states correctly.
- Model workers own renewable database leases and enforce lease ownership at each
  lifecycle stage.
- Production auditing accepts both coherent historical and explicit supersession
  histories while rejecting mixed states.
- Murcko scaffold generation is aligned between model building and Spring Boot
  prediction.
- Anonymous prediction quota updates use `INSERT IGNORE` followed by a
  column-scoped `UPDATE`, matching the least-privilege API grant.
- API account setup preflights every required table before changing grants, and
  upload storage resolves from the repository root unless explicitly configured.
- User-systemd definitions cover the SDF and molecule workers, with explicit
  credentials and upload paths.
- Robust CFS discretization is now the nominal-class default, preventing Weka's
  duplicate display-bin collision. Definition 19 retains its frozen stock-Weka
  parallel CFS contract.

## Local database and migration state

- Schema: `molclass_v3` on MariaDB 10.11.14.
- V14 was rehearsed and applied successfully on 2026-10-24.
- V14 pre-apply backup:
  `/tmp/molclass-v14-preapply-20261024T112110Z.sql.gz`.
- V14 backup SHA-256:
  `aeff92511761ecb4b8236882a9671cac3b99eae9a554136f06e910aeef01a8a7`.
- V12 atomic molecule-submission quota tables are applied.
- `molclass_api` and `molclass_feature_worker` were provisioned through their
  repository scripts. Credentials remain untracked under
  `~/.config/molclass/` with mode `0600`.
- The API account has no delete or model-lifecycle update privilege. Its only
  update grant is for the quota counter and timestamp columns.

The V14 backup is under `/tmp` and is not a durable disaster-recovery backup.
Create a durable database backup before any future production migration.

## Import cleanup and benchmark datasets

The failed three-record upload rehearsal was removed after backing up its rows and
files. Cleanup verification found zero remaining rows for datasets 99/100,
uploads 16-19, jobs 4263-4268, import runs 12/13, molecules 150986-150988,
property 139, and their descriptor, fingerprint, and scaffold rows. Shared
property 93 (`Identifier`) remains intact.

The supported queued SDF workflow then imported two benchmark datasets:

| Dataset | ID | Upload / import | Records | Target balance |
| --- | ---: | --- | ---: | --- |
| hERG Karim benchmark | 101 | 20 / 14 | 13,445 | 6,718 active, 6,727 inactive |
| Ames mutagenicity benchmark | 102 | 21 / 15 | 7,278 | 3,974 positive, 3,304 negative |

Both imports completed with zero failed or unprocessed records. Ames maps to
7,248 distinct registered structures because molecule identity is deduplicated
independently of the 7,278 unique source identifiers.

Feature job 4277 completed successfully after the Ames import. Six known legacy
molecules remain explicit global exclusions; there are no silently missing
records. `docs/V3_FEATURE_COVERAGE_AUDIT.md` was regenerated during this
documentation consolidation.

## Current model state

This snapshot was queried on 2026-10-25. Query the database again before taking a
review or recovery action.

| Definition | Build | Model | State |
| ---: | ---: | --- | --- |
| 201 | 312 | FDA DICTrank Ensemble ReliefF CDK | `AWAITING_APPROVAL` |
| 202 | 311 | FDA DICTrank Ensemble None CDK | `AWAITING_APPROVAL` |
| 215 | 315 | hERG Karim RandomForest ALL | `AWAITING_APPROVAL` |
| 216 | 314 | hERG Karim Stacked Ensemble ALL | `RUNNING / TRAIN` |
| 217 | 316 | Ames RandomForest ALL | `RUNNING / TRAIN` |
| 218 | none | Ames Stacked Ensemble ALL | `PENDING_REBUILD` |

Build 315 completed after the robust CFS correction. Its aggregate 5-fold
cross-validation weighted AUC is `0.9263` and weighted F1 is `0.8492`; holdout
weighted AUC is `0.9286` and weighted F1 is `0.8511`. It requires human review and
must not be auto-approved.

Definitions 215-218 were launched with two bounded lanes, 16 worker threads and
44 GiB heap per lane, capped at 32 threads and 96 GiB aggregate heap. The launcher
log directory is:

`logs/v3-model-rebuild-20261024T223241Z-3780395`

The launcher should start definition 218 when a lane becomes free. Confirm both
the process and database job lease before assuming that handoff occurred.

## Model review rule

Use the `/model-review` interface for evidence review and the immutable human
decision. Before approval or rejection, confirm that the build is still the
latest build, is `AWAITING_APPROVAL`, has no prior decision, and has complete
metric, exclusion, manifest, and artifact evidence. Never mutate approval state
with ad-hoc SQL and never approve a build merely to unblock automation.

## Production invariants

- Preserve the externally managed `/chemgrid-analytics.js` asset.
- MolClass Google Analytics property: `G-0S0YE5CENT`.
- Central ChemGrid Google Analytics property: `G-LMCPLNFJPV`.
- Preserve the public MCP gateway and its protected local MolClass API routing.
- Preserve Spring Boot prediction/search compatibility and approved model
  artifacts.
- Never print or commit database passwords, API keys, review tokens, or SSH keys.
- Never infer production revision from Git under `/home/tyerschem2/molclass`;
  production is a copied deployment rather than a normal checkout.
- Do not restart unrelated production services during a frontend or API change.

## Validation and next sequence

Earlier in this implementation stream, the FastAPI suite passed 41 tests, the
focused model-lease test passed, and the frontend production build passed. The
later robust-CFS default change updated its focused tests but those tests have not
yet been rerun. Do not describe the complete pending batch as validated until the
current tree is tested.

1. Allow builds 314 and 316 to reach terminal state and confirm definition 218
   starts exactly once.
2. Inspect completed hERG and Ames metrics, artifacts, exclusions, and manifests
   through the model-review interface; do not auto-publish.
3. Run the focused Java tests, FastAPI tests, Spring Boot tests, frontend build,
   and production audit against the final tree.
4. Confirm the job queue is quiescent or document intentional active work before
   creating the release commit.
5. Commit and push only the consolidated batch after review.
6. Deploy through the rollback-capable ChemGrid process only after explicit
   deployment approval, preserving analytics, MCP, credentials, and predictor
   routing.
