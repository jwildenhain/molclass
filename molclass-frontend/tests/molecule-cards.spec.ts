import { test, expect } from './fixtures/ui';
import { stubBackend } from './fixtures/backend';

test('molecule cards provide readable HTML and metadata without JavaScript', async ({ request }) => {
  const response = await request.get('/molecules/4711', { headers: { 'User-Agent': 'Twitterbot' } });
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).toMatch(/<h1[^>]*>Caffeine<\/h1>/);
  expect(html).toContain('Research collection');
  expect(html).toContain('194.19');
  expect(html).toContain('1 saved model result in MolClass.');
  expect(html).toContain('Calculated molecular properties');
  expect(html).toContain('Activity model');
  expect(html).toContain('RYYVLZVUVIJVGH-UHFFFAOYSA-N');
  expect(html).toContain('rel="canonical" href="https://molclass.chemgrid.org/molecules/4711"');
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  expect(JSON.parse(json!)).toMatchObject({ '@type': 'MolecularEntity', name: 'Caffeine' });
});

test('card offers the existing model workflow and fits the viewport', async ({ page }) => {
  await stubBackend(page);
  await page.goto('/molecules/4711');
  await expect(page.getByRole('heading', { name: 'Caffeine', exact: true })).toBeVisible();
  await expect(page.getByText('1 source record · 1 saved prediction', { exact: true })).toBeVisible();
  await expect(page.getByText('Undetermined', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Explore classification models' }).click();
  await expect(page).toHaveURL(/tab=models&molecules=4711$/);
  await expect(page.getByRole('heading', { name: 'Classification models', exact: true })).toBeVisible();
});

test('robots, sitemap shards and directory expose real card URLs', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toContain('Sitemap: https://molclass.chemgrid.org/sitemap.xml');
  const index = await request.get('/sitemap.xml');
  expect(await index.text()).toContain('/molecules-1.xml');
  const shard = await request.get('/molecules-0.xml');
  expect(shard.headers()['content-type']).toContain('application/xml');
  expect(await shard.text()).toContain('<loc>https://molclass.chemgrid.org/molecules/4711</loc>');
  const directory = await request.get('/molecules');
  expect(await directory.text()).toContain('href="/molecules/4711"');
});

test('unknown cards are 404 and database outages are not false missing records', async ({ request }) => {
  for (const id of ['unknown', '999999']) {
    const response = await request.get(`/molecules/${id}`, { headers: { 'User-Agent': 'Twitterbot' } });
    expect(response.status()).toBe(404);
  }
  const unavailable = await request.get('/molecules/503', { headers: { 'User-Agent': 'Twitterbot' } });
  expect(unavailable.status()).toBe(500);
});

test('stored names cannot break out of structured data scripts', async ({ request }) => {
  const response = await request.get('/molecules/4712', { headers: { 'User-Agent': 'Twitterbot' } });
  const html = await response.text();
  expect(html).not.toContain('</script><script>alert(1)</script>');
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  expect(JSON.parse(json!).name).toBe('</script><script>alert(1)</script>');
});


test('imported names appear alongside the title and exact scaffold links are navigable', async ({ page }) => {
  await stubBackend(page);
  await page.goto('/molecules/4711');
  await expect(page.getByRole('heading', { name: 'Caffeine', exact: true })).toBeVisible();
  await expect(page.getByText('AL-8810', { exact: true })).toBeVisible();
  const section=page.getByRole('region', {name:'Molecules with the same Murcko scaffold'});
  await expect(section.getByRole('link', {name:'Related molecule',exact:true})).toHaveAttribute('href','/molecules/4712');
  await section.getByRole('link', {name:'View all molecules with this scaffold →'}).click();
  await expect(page).toHaveURL(/molecules\/4711\/same-scaffold$/);
  await expect(page.getByRole('link', {name:'Related molecule',exact:true})).toBeVisible();
});

test('scaffold pagination supports returning to the first page and opening long names', async ({ page }) => {
  await stubBackend(page);
  await page.route('**/api/v3/molecules/4713/structure.svg', route => route.fulfill({ status: 404 }));
  const start = '/molecules/4711/same-scaffold';
  await page.goto(start);
  const next = page.getByRole('link', { name: 'Next molecules' });
  await next.click();
  await expect(page.getByRole('link', { name: 'Long name example' })).toBeVisible();
  await expect(next).toHaveCount(0);
  await page.getByRole('link', { name: 'First page' }).click();
  await expect(page.getByRole('link', { name: 'Related molecule' })).toBeVisible();
  await next.click();
  await page.getByRole('link', { name: 'Long name example' }).click();
  await expect(page.getByRole('heading', { name: /^methoxy/ })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Structure unavailable for molecule 4713' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
