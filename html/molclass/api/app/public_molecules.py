"""Read-only public molecule cards and bounded crawl discovery; never compute features."""
import json
import math
import re
import struct
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.database import get_v3_db

router = APIRouter(prefix="/api/v1/public/molecules", tags=["Public molecule cards"])
SITEMAP_SIZE = 10000
MAX_ID = 9007199254740991
SCAFFOLD_GENERATION = "v3-cdk-2.12-murcko-v4"


PROPERTY_LABELS = {
    "MW": ("Molecular weight", "g/mol"), "XLogP": ("XLogP", ""),
    "TopoPSA": ("Topological polar surface area", "Å²"),
    "nHBAcc": ("Hydrogen bond acceptors", ""), "nHBDon": ("Hydrogen bond donors", ""),
    "nRotB": ("Rotatable bonds", ""),
}


def stored_properties(row):
    if not row or row["vector_format"] != "IEEE754_F64_BE":
        return []
    try:
        manifest = json.loads(row["descriptor_manifest_json"])
        values = bytes(row["descriptor_values"])
        if len(manifest) != row["descriptor_count"] or len(values) != len(manifest) * 8:
            return []
        mask = bytes(row["missing_value_mask"] or b"")
        result = []
        for index, item in enumerate(manifest):
            code = item["name"]
            if code not in PROPERTY_LABELS or (index // 8 < len(mask) and mask[index // 8] & (1 << (index % 8))):
                continue
            value = struct.unpack_from(">d", values, index * 8)[0]
            if math.isfinite(value):
                label, unit = PROPERTY_LABELS[code]
                result.append({"code": code, "label": label, "value": value, "unit": unit,
                               "method": "CDK " + row["cdk_version"], "calculatedAt": row["calculated_at"]})
        return result
    except (ValueError, TypeError, KeyError, struct.error):
        return []


@router.get("/sitemap-index")
def sitemap_index(db: Session = Depends(get_v3_db)):
    rows = db.execute(text(
        "SELECT FLOOR((molecule_id-1)/:size) AS shard FROM molecule GROUP BY shard ORDER BY shard"
    ), {"size": SITEMAP_SIZE})
    return {"shards": [int(row[0]) for row in rows]}


@router.get("/sitemap/{shard}")
def sitemap_entries(shard: int, db: Session = Depends(get_v3_db)):
    if shard < 0 or shard > MAX_ID // SITEMAP_SIZE:
        raise HTTPException(404, "Sitemap not found")
    return [int(row[0]) for row in db.execute(text(
        "SELECT molecule_id FROM molecule WHERE molecule_id>:start AND molecule_id<=:end ORDER BY molecule_id"
    ), {"start": shard * SITEMAP_SIZE, "end": (shard + 1) * SITEMAP_SIZE})]


@router.get("")
def directory(after: int = Query(0, ge=0, le=MAX_ID), db: Session = Depends(get_v3_db)):
    rows = [dict(row) for row in db.execute(text(
        "SELECT molecule_id AS moleculeId,primary_name AS name,full_inchi_key AS inchiKey "
        "FROM molecule WHERE molecule_id>:after ORDER BY molecule_id LIMIT 101"
    ), {"after": after}).mappings()]
    return {"molecules": rows[:100], "nextAfter": rows[99]["moleculeId"] if len(rows) > 100 else None}



def compound_names(db, molecule_id):
    definitions = db.execute(text(
        "SELECT property_id,original_name,physical_column_name,storage_mode FROM property_definition "
        "WHERE active=1 AND LOWER(original_name) IN "
        "('compound_name','compound name','chemical_name','chemical name','preferred_name','preferred name','synonym','synonyms') "
        "ORDER BY property_id"
    )).mappings()
    names = []
    seen = set()
    for definition in definitions:
        if definition["storage_mode"] == "WIDE":
            column = definition["physical_column_name"]
            if not re.fullmatch(r"[A-Za-z0-9_]+", column):
                continue
            value_sql = f"p.`{column}`"
            join = "JOIN dataset_molecule_properties p ON p.dataset_molecule_id=dm.dataset_molecule_id"
        else:
            value_sql = "p.text_value"
            join = "JOIN property_value_overflow p ON p.dataset_molecule_id=dm.dataset_molecule_id AND p.property_id=:property"
        rows = db.execute(text(
            f"SELECT {value_sql} AS value,d.dataset_id,d.name AS dataset_name FROM dataset_molecule dm "
            f"{join} JOIN dataset d ON d.dataset_id=dm.dataset_id "
            f"WHERE dm.molecule_id=:id AND {value_sql} IS NOT NULL ORDER BY dm.dataset_molecule_id LIMIT 201"
        ), {"id": molecule_id, "property": definition["property_id"]}).mappings()
        for row in rows:
            value = str(row["value"]).strip()
            key = (value, row["dataset_id"], definition["original_name"])
            if value and key not in seen:
                seen.add(key)
                names.append({"name": value, "datasetId": row["dataset_id"], "datasetName": row["dataset_name"], "sourceProperty": definition["original_name"]})
                if len(names) == 200:
                    return names
    return names


def stored_scaffold(db, molecule_id):
    row = db.execute(text(
        "SELECT sd.scaffold_id AS scaffoldId,sd.scaffold_smiles AS smiles,sd.generation_version AS generation "
        "FROM molecule_scaffold ms JOIN scaffold_definition sd ON sd.scaffold_id=ms.scaffold_id "
        "WHERE ms.molecule_id=:id AND ms.primary_scaffold=1 AND sd.generation_version=:generation "
        "ORDER BY ms.scaffold_id DESC LIMIT 1"
    ), {"id": molecule_id, "generation": SCAFFOLD_GENERATION}).mappings().first()
    return dict(row) if row else None


def scaffold_neighbors(db, molecule_id, scaffold_id, after, limit):
    rows = [dict(row) for row in db.execute(text(
        "SELECT m.molecule_id AS moleculeId,m.primary_name AS name,m.full_inchi_key AS inchiKey "
        "FROM molecule_scaffold ms JOIN molecule m ON m.molecule_id=ms.molecule_id "
        "WHERE ms.scaffold_id=:scaffold AND ms.primary_scaffold=1 AND m.molecule_id<>:id "
        "AND m.molecule_id>:after ORDER BY m.molecule_id LIMIT :limit"
    ), {"id": molecule_id, "scaffold": scaffold_id, "after": after, "limit": limit + 1}).mappings()]
    return {"molecules": rows[:limit], "nextAfter": rows[limit-1]["moleculeId"] if len(rows) > limit else None}


@router.get("/{molecule_id}/same-scaffold")
def same_scaffold(molecule_id: int, after: int = Query(0, ge=0, le=MAX_ID), db: Session = Depends(get_v3_db)):
    if molecule_id <= 0 or molecule_id > MAX_ID or not db.execute(text("SELECT 1 FROM molecule WHERE molecule_id=:id"), {"id": molecule_id}).scalar():
        raise HTTPException(404, "Molecule not found")
    scaffold = stored_scaffold(db, molecule_id)
    group = scaffold_neighbors(db, molecule_id, scaffold["scaffoldId"], after, 100) if scaffold else {"molecules": [], "nextAfter": None}
    return {**group, "scaffold": scaffold}


@router.get("/{molecule_id}")
def molecule_card(molecule_id: int, db: Session = Depends(get_v3_db)):
    if molecule_id <= 0 or molecule_id > MAX_ID:
        raise HTTPException(404, "Molecule not found")
    row = db.execute(text(
        "SELECT molecule_id AS moleculeId,primary_name AS name,full_inchi_key AS inchiKey,"
        "canonical_smiles AS canonicalSmiles,standard_inchi AS standardInchi,"
        "normalization_status AS normalizationStatus FROM molecule WHERE molecule_id=:id"
    ), {"id": molecule_id}).mappings().first()
    if row is None:
        raise HTTPException(404, "Molecule not found")
    card = dict(row)
    card["registrations"] = [dict(r) for r in db.execute(text(
        "SELECT DISTINCT d.dataset_id AS datasetId,d.name AS datasetName,dm.source_identifier AS sourceIdentifier "
        "FROM dataset_molecule dm JOIN dataset d ON d.dataset_id=dm.dataset_id "
        "WHERE dm.molecule_id=:id ORDER BY d.dataset_id,dm.source_identifier LIMIT 201"
    ), {"id": molecule_id}).mappings()]
    card["registrationsTruncated"] = len(card["registrations"]) > 200
    card["registrations"] = card["registrations"][:200]
    card["compoundNames"] = compound_names(db, molecule_id)
    scaffold = stored_scaffold(db, molecule_id)
    card["scaffold"] = scaffold["smiles"] if scaffold else None
    card["scaffoldGeneration"] = scaffold["generation"] if scaffold else None
    related = scaffold_neighbors(db, molecule_id, scaffold["scaffoldId"], 0, 20) if scaffold else {"molecules": [], "nextAfter": None}
    card["sameScaffoldMolecules"] = related["molecules"]
    card["sameScaffoldMore"] = related["nextAfter"] is not None
    card["predictions"] = [dict(r) for r in db.execute(text(
        "SELECT modelDefinitionId,modelBuildId,modelName,algorithm,predictedClass,confidenceScore,"
        "applicabilityScore,inApplicabilityDomain,createdAt FROM ("
        "SELECT md.model_definition_id AS modelDefinitionId,mb.model_build_id AS modelBuildId,"
        "md.model_name AS modelName,md.algorithm_code AS algorithm,pr.predicted_class AS predictedClass,"
        "pr.confidence_score AS confidenceScore,pr.applicability_score AS applicabilityScore,"
        "pr.in_applicability_domain AS inApplicabilityDomain,pr.created_at AS createdAt,"
        "ROW_NUMBER() OVER (PARTITION BY mb.model_build_id ORDER BY pr.created_at DESC,pr.prediction_job_id DESC) AS rn "
        "FROM prediction_result pr JOIN prediction_job pj ON pj.prediction_job_id=pr.prediction_job_id "
        "JOIN model_build mb ON mb.model_build_id=pj.model_build_id "
        "JOIN model_definition md ON md.model_definition_id=mb.model_definition_id "
        "WHERE pr.molecule_id=:id) ranked WHERE rn=1 ORDER BY createdAt DESC,modelBuildId LIMIT 201"
    ), {"id": molecule_id}).mappings()]
    card["predictionsTruncated"] = len(card["predictions"]) > 200
    card["predictions"] = card["predictions"][:200]
    property_row = db.execute(text(
        "SELECT dg.vector_format,dg.cdk_version,ds.descriptor_manifest_json,ds.descriptor_count,"
        "mv.descriptor_values,mv.missing_value_mask,mv.calculated_at FROM molecule_descriptor_vector mv "
        "JOIN descriptor_generation dg USING(descriptor_generation_id) "
        "JOIN descriptor_schema ds USING(descriptor_generation_id) WHERE mv.molecule_id=:id "
        "AND mv.status IN ('SUCCEEDED','SUCCEEDED_WITH_MISSING') "
        "ORDER BY mv.calculated_at DESC,mv.descriptor_generation_id DESC LIMIT 1"
    ), {"id": molecule_id}).mappings().first()
    card["properties"] = stored_properties(property_row)
    return card
