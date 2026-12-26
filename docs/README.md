# MolClass documentation

This index is the entry point for maintained MolClass documentation. Runtime and
database state changes independently of Git; confirm live job, build, and service
state before performing an operational action.

## Current state and delivery

- [Current handover](CLAUDE_HANDOVER.md): local repository, database, model queue,
  production safety boundary, and immediate next steps.
- [Production implementation plan](PRODUCTION_IMPLEMENTATION_PLAN.md): remaining
  production-readiness work and acceptance gates.
- [Installation](../INSTALL.md): supported setup and first start.
- [Operations runbook](V3_OPERATIONS_RUNBOOK.md): routine local operations.
- [Production runbook](V3_PRODUCTION_RUNBOOK.md): deployment and rollback controls.
- [MySQL production tuning](MYSQL_V3_PRODUCTION_TUNING.md): InnoDB and server
  configuration.
- [Index preflight](V3_INDEX_PREFLIGHT.md): database index checks before rollout.

## Database, import, and features

- [Database model](DATABASE_MODEL_V3.md): v3 entities and relationships.
- [SDF analyzer and importer](V3_SDF_ANALYZER.md): upload analysis and import
  contract.
- [Feature generation](V3_FEATURE_GENERATION.md): descriptor and fingerprint
  worker behavior.
- [Immutable feature contracts](V3_FEATURE_CONTRACTS.md): V14 profile sealing,
  revisioning, and build snapshots.
- [Feature coverage audit](V3_FEATURE_COVERAGE_AUDIT.md): generated local database
  snapshot; regenerate after feature or model-definition changes.
- [Legacy migration](V3_LEGACY_MIGRATION.md): retained one-time migration utility.
- [Legacy deprecation](V3_LEGACY_DEPRECATION.md): retired PHP/Perl behavior and
  compatibility boundary.

## Models and review

- [Model creation](V3_MODEL_CREATION.md): definition contract and supported
  algorithms.
- [Model rebuild](V3_MODEL_REBUILD.md): deterministic Java/Weka build worker.
- [Model queue](V3_MODEL_QUEUE.md): job leases, retries, and recovery.
- [Model review](V3_MODEL_REVIEW.md): browser evidence and decision workflow.
- [Model approval](V3_MODEL_APPROVAL.md): immutable publication transaction.
- [Model evaluation audit](V3_MODEL_EVALUATION_AUDIT.md): metric and fold evidence.
- [KNN tuning](V3_KNN_TUNING.md): bounded KNN parameter policy.

## APIs and user interface

- [Prediction API](V3_PREDICTION_API.md): approved-model prediction contract.
- [Ad-hoc prediction](V3_ADHOC_PREDICTION.md): register and predict from SMILES.
- [Search UI](V3_SEARCH_UI.md): exact, substructure, and activity workflows.
- [Analytics](V3_ANALYTICS.md): ChemGrid Google Analytics ownership and tags.
- [Static pages](V3_STATIC_PAGES.md): public help, news, and informational pages.
- [MCP server](../mcp-server/README.md): agent-facing search and prediction tools.

## Architecture and decisions

- [Implementation decisions](IMPLEMENTATION_DECISIONS.md): operator answers that
  constrain the production implementation.
- [Architecture decision records](adr/): durable architecture and lifecycle
  decisions.
- [Descriptor catalog incident](V3_DESCRIPTOR_CATALOG_INCIDENT_2026-08-23.md):
  retained historical incident record, not current operating state.

Dated handover files are intentionally not retained. Git history preserves old
snapshots without presenting obsolete jobs, migrations, or deployment assumptions
as current instructions.
