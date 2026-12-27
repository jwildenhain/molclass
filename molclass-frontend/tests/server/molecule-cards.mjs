// Server-side fixtures: browser route mocks cannot intercept Server Component fetches.
import { createServer } from 'node:http';
const card = {
  moleculeId: 4711, name: 'Caffeine', inchiKey: 'RYYVLZVUVIJVGH-UHFFFAOYSA-N',
  canonicalSmiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O', standardInchi: 'InChI=1S/C8H10N4O2',
  properties: [{code:'MW',label:'Molecular weight',value:194.19,unit:'g/mol',method:'CDK 2.12',calculatedAt:'2026-11-01'}],
  compoundNames: [{name:'AL-8810',datasetId:7,datasetName:'Research collection',sourceProperty:'compound_name'}],
  scaffoldGeneration:'v3-cdk-2.12-murcko-v4',sameScaffoldMolecules:[{moleculeId:4712,name:'Related molecule',inchiKey:null}],sameScaffoldMore:true,
  normalizationStatus: 'NORMALIZED', scaffold: "C1CCCCC1",
  registrations: [{ datasetId: 7, datasetName: 'Research collection', sourceIdentifier: 'Caffeine' }],
  registrationsTruncated: false, predictionsTruncated: false,
  predictions: [{ modelDefinitionId: 39, modelBuildId: 512, modelName: 'Activity model', algorithm: 'RF', predictedClass: 'Active', confidenceScore: 0.92, applicabilityScore: null, inApplicabilityDomain: null, createdAt: '2026-11-01T12:00:00' }],
};
createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  let data;
  if (url.pathname === '/health') data = { ok: true };
  else if (url.pathname === '/api/v1/public/molecules/sitemap-index') data = { shards: [0, 1] };
  else if (url.pathname === '/api/v1/public/molecules/sitemap/0') data = [4711, 4712];
  else if (url.pathname === '/api/v1/public/molecules/sitemap/1') data = [10001];
  else if (url.pathname === '/api/v1/public/molecules/4711/same-scaffold') {
    const nextPage = url.searchParams.get('after') === '4712';
    data = {
      scaffold: { smiles: card.scaffold },
      molecules: nextPage ? [{ moleculeId: 4713, name: 'Long name example', inchiKey: null }] : card.sameScaffoldMolecules,
      nextAfter: nextPage ? null : 4712,
    };
  } else if (url.pathname === '/api/v1/public/molecules/4713') {
    data = { ...card, moleculeId: 4713, name: 'methoxy'.repeat(40) };
  }
  else if (url.pathname === '/api/v1/public/molecules/4711') data = card;
  else if (url.pathname === '/api/v1/public/molecules/4712') data = { ...card, moleculeId: 4712, name: '</script><script>alert(1)</script>', predictions: [] };
  else if (url.pathname === '/api/v1/public/molecules/503') { res.writeHead(503); res.end('{}'); return; }
  else if (url.pathname === '/api/v1/public/molecules') data = { molecules: [card], nextAfter: null };
  else { res.writeHead(404); res.end('{}'); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data));
}).listen(3102, '127.0.0.1');
