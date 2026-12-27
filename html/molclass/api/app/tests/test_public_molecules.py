import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from app.public_molecules import directory, molecule_card, sitemap_entries, sitemap_index, stored_properties, same_scaffold, SCAFFOLD_GENERATION


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    with Session(engine) as session:
        tables = {
            "property_definition": "property_id INTEGER,original_name TEXT,physical_column_name TEXT,storage_mode TEXT,active INTEGER",
            "dataset_molecule_properties": "dataset_molecule_id INTEGER,compound_name TEXT",
            "property_value_overflow": "dataset_molecule_id INTEGER,property_id INTEGER,text_value TEXT",
            "descriptor_generation": "descriptor_generation_id INTEGER,vector_format TEXT,cdk_version TEXT",
            "descriptor_schema": "descriptor_generation_id INTEGER,descriptor_manifest_json TEXT,descriptor_count INTEGER",
            "molecule_descriptor_vector": "molecule_id INTEGER,descriptor_generation_id INTEGER,status TEXT,descriptor_values BLOB,missing_value_mask BLOB,calculated_at TEXT",
            "molecule": "molecule_id INTEGER PRIMARY KEY,primary_name TEXT,full_inchi_key TEXT,canonical_smiles TEXT,standard_inchi TEXT,normalization_status TEXT",
            "dataset": "dataset_id INTEGER PRIMARY KEY,name TEXT",
            "dataset_molecule": "dataset_molecule_id INTEGER,molecule_id INTEGER,dataset_id INTEGER,source_identifier TEXT",
            "molecule_scaffold": "molecule_id INTEGER,scaffold_id INTEGER,primary_scaffold INTEGER,created_at TEXT",
            "scaffold_definition": "scaffold_id INTEGER,scaffold_smiles TEXT,generation_version TEXT",
            "model_definition": "model_definition_id INTEGER,model_name TEXT,algorithm_code TEXT",
            "model_build": "model_build_id INTEGER,model_definition_id INTEGER",
            "prediction_job": "prediction_job_id INTEGER,model_build_id INTEGER",
            "prediction_result": "molecule_id INTEGER,prediction_job_id INTEGER,predicted_class TEXT,confidence_score REAL,applicability_score REAL,in_applicability_domain INTEGER,created_at TEXT",
        }
        for name, columns in tables.items():
            session.execute(text(f"CREATE TABLE {name} ({columns})"))
        session.execute(text("INSERT INTO molecule VALUES (1,'Caffeine','KEY','CN','InChI=1','NORMALIZED')"))
        yield session
    engine.dispose()


def test_sitemap_ranges_cover_sparse_ids_without_duplicates(db):
    db.execute(text("INSERT INTO molecule(molecule_id) VALUES (10000),(10001),(20001)"))
    assert sitemap_index(db) == {"shards": [0, 1, 2]}
    db.execute(text("DELETE FROM molecule WHERE molecule_id=10001"))
    assert sitemap_index(db) == {"shards": [0, 2]}
    db.execute(text("INSERT INTO molecule(molecule_id) VALUES (10001)"))
    assert sitemap_entries(0, db) == [1, 10000]
    assert sitemap_entries(1, db) == [10001]
    assert sitemap_entries(2, db) == [20001]
    assert sitemap_entries(3, db) == []
    with pytest.raises(HTTPException) as error:
        sitemap_entries(-1, db)
    assert error.value.status_code == 404


def test_directory_keyset_pagination_covers_all_rows(db):
    db.execute(text("INSERT INTO molecule(molecule_id) VALUES (:id)"), [{"id": i} for i in range(2, 103)])
    first = directory(0, db)
    assert len(first["molecules"]) == 100
    second = directory(first["nextAfter"], db)
    assert [m["moleculeId"] for m in second["molecules"]] == [101, 102]
    assert second["nextAfter"] is None


def test_card_returns_only_latest_result_per_model_build_and_preserves_unknowns(db):
    db.execute(text("INSERT INTO model_definition VALUES (2,'Activity','RF')"))
    db.execute(text("INSERT INTO model_build VALUES (3,2)"))
    db.execute(text("INSERT INTO prediction_job VALUES (4,3),(5,3)"))
    db.execute(text("INSERT INTO prediction_result VALUES (1,4,'old',0.8,NULL,NULL,'2026-01-01'),(1,5,'active',0.9,NULL,NULL,'2026-02-01')"))
    card = molecule_card(1, db)
    assert card["name"] == "Caffeine"
    assert card["scaffold"] is None
    assert len(card["predictions"]) == 1
    assert card["predictions"][0]["predictedClass"] == "active"
    assert card["predictions"][0]["inApplicabilityDomain"] is None
    assert not card["predictionsTruncated"]
    assert card["registrations"] == []


def test_unknown_molecule_is_a_real_not_found(db):
    with pytest.raises(HTTPException) as error:
        molecule_card(999, db)
    assert error.value.status_code == 404


def test_properties_respect_manifest_order_missing_mask_and_finite_values():
    import json
    import struct
    row = {"vector_format": "IEEE754_F64_BE", "descriptor_count": 4,
           "descriptor_manifest_json": json.dumps([{"name": n} for n in ["MW", "nHBDon", "TopoPSA", "XLogP"]]),
           "descriptor_values": struct.pack(">dddd", 194.19, 99, float("nan"), -0.1),
           "missing_value_mask": bytes([2]), "cdk_version": "2.12", "calculated_at": "2026-11-01"}
    assert [(p["code"], p["value"]) for p in stored_properties(row)] == [("MW", 194.19), ("XLogP", -0.1)]
    assert stored_properties({**row, "vector_format": "unknown"}) == []
    assert stored_properties({**row, "descriptor_values": b"bad"}) == []


def test_imported_names_do_not_replace_primary_name_and_include_provenance(db):
    db.execute(text("UPDATE molecule SET primary_name='LOPAC 00667' WHERE molecule_id=1"))
    db.execute(text("INSERT INTO property_definition VALUES (6,'compound_name','compound_name','WIDE',1),(7,'synonym','unused','OVERFLOW',1)"))
    db.execute(text("INSERT INTO dataset VALUES (8,'Imported library')"))
    db.execute(text("INSERT INTO dataset_molecule VALUES (39,1,8,'39')"))
    db.execute(text("INSERT INTO dataset_molecule_properties VALUES (39,'AL-8810')"))
    db.execute(text("INSERT INTO property_value_overflow VALUES (39,7,'Another source name')"))
    card=molecule_card(1,db)
    assert card['name']=='LOPAC 00667'
    assert card['compoundNames'][0]=={'name':'AL-8810','datasetId':8,'datasetName':'Imported library','sourceProperty':'compound_name'}
    assert card['compoundNames'][1]['name']=='Another source name'


def test_scaffold_neighbours_exclude_self_old_versions_and_paginate(db):
    db.execute(text("INSERT INTO scaffold_definition VALUES (10,'C1CCCCC1',:generation),(9,'old','old-version')"),{'generation':SCAFFOLD_GENERATION})
    db.execute(text("INSERT INTO molecule_scaffold VALUES (1,10,1,'2026-01-01'),(1,9,1,'2026-11-01')"))
    db.execute(text("INSERT INTO molecule(molecule_id,primary_name) VALUES (:id,'Related')"),[{'id':i} for i in range(2,104)])
    db.execute(text("INSERT INTO molecule_scaffold VALUES (:id,10,1,'2026-01-01')"),[{'id':i} for i in range(2,103)])
    db.execute(text("INSERT INTO molecule_scaffold VALUES (103,9,1,'2026-01-01')"))
    card=molecule_card(1,db)
    assert card['scaffold']=='C1CCCCC1'
    assert len(card['sameScaffoldMolecules'])==20
    assert card['sameScaffoldMore']
    page=same_scaffold(1,0,db)
    assert len(page['molecules'])==100
    last=same_scaffold(1,page['nextAfter'],db)
    assert [m['moleculeId'] for m in last['molecules']]==[102]
    assert last['nextAfter'] is None
