import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import Eleventy from '@11ty/eleventy';
import { load } from 'js-yaml';

const article = '/github-enterprise-server-runner-copilot-cli-cloud-agent/';

test('production preview preserves blog routes, Markdown and analytics', async () => {
  process.env.NODE_ENV = 'production';
  const build = new Eleventy(undefined, undefined, { quietMode: true });
  const output = await build.toJSON();
  const pages = new Map(output.map(page => [page.url, page.content]));
  const search = JSON.parse(pages.get('/search-index.json'));
  const sourceCount = readdirSync('_posts').filter(name => /^\d{4}-\d{2}-\d{2}-.+\.(?:md|markdown)$/i.test(name)).length;
  assert.equal(search.length, sourceCount);
  for (const route of ['/', '/page/2/', '/category/solution/', '/tags.html', '/about.html', '/404.html', '/feed.xml', '/sitemap.xml', '/search.html']) {
    assert.ok(pages.has(route), `Missing route ${route}`);
  }
  const html = pages.get(article);
  assert.match(html, /class="table-scroll"/);
  assert.equal((html.match(/<table>/g) ?? []).length, 2);
  assert.match(html, /language-mermaid/);
  assert.match(html, /language-yaml/);
  assert.match(html, /\$\{\{ secrets\.COPILOT_PROVIDER_BASE_URL \}\}/);
  assert.match(html, /\/azurekorea\/ai-development-environment-in-priave-network\//);
  assert.doesNotMatch(html, /\{% (?:raw|endraw) %\}/);
  assert.match(html, /blog-assets\/diagrams\.js/);
  assert.doesNotMatch(pages.get('/'), /diagrams\.js|jquery|bootstrap/i);
  const references = readFileSync('_posts/2026-08-31-copilot-ax-transformation.md', 'utf8').split('### 참고자료')[1];
  const referenceUrls = [...references.matchAll(/https:\/\/\S+/g)].map(match => match[0]);
  assert.equal(referenceUrls.length, 10);
  for (const url of referenceUrls) {
    assert.ok(pages.get('/copilot-ax-transformation/').includes(`href="${url}"`), `Missing reference link ${url}`);
  }
  const { google_analytics: measurementId } = load(readFileSync('_config.yml', 'utf8'));
  assert.deepEqual([...html.matchAll(/gtag\/js\?id=(G-[A-Z0-9]+)/g)].map(match => match[1]), [measurementId]);
  const sitemap = decodeURIComponent(pages.get('/sitemap.xml'));
  assert.match(sitemap, /\/AI-Search-LockedSPLResourceFound-error-when-deleting-AI-Search\//);
  const legacySlug = 'Mirroring-Azure-Database-for-PostgreSQL-flexible-server-behind-VNET-and-Private-Endpoin';
  assert.match(pages.get(`/${legacySlug}/`), /datetime="2025-08-27"/);
  assert.match(pages.get(`/${legacySlug}-2025-07-28/`), /datetime="2025-07-28"/);
});