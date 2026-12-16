import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { feedUrl, parseFeed, restoreFeed, syncFeed, translateText } from '../scripts/update-feed.mjs';
import { updatesSection } from '../blog/views.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import Eleventy from '@11ty/eleventy';
import { load } from 'js-yaml';

const article = '/github-enterprise-server-runner-copilot-cli-cloud-agent/';

const rss = `<rss version="2.0"><channel><title>Azure</title>
  <item><title><![CDATA[New &amp; improved Azure feature]]></title><link>https://azure.microsoft.com/updates?id=1</link><description><![CDATA[<p>A new feature.</p><script>hidden</script>]]></description><pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate><category>Launched</category><category>Networking</category></item>
  <item><title>Preview feature</title><link>https://azure.microsoft.com/updates?id=2</link><description>Preview summary.</description><pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate><category>In preview</category></item>
  <item><title>Unsafe link</title><link>javascript:alert(1)</link><pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate></item>
</channel></rss>`;

test('Azure RSS parsing validates XML, dates and links', () => {
  assert.match(execFileSync(process.execPath, ['scripts/update-feed.mjs', '--help'], { encoding: 'utf8' }), /Usage: npm run updates:sync/);
  const items = parseFeed(rss);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'New & improved Azure feature');
  assert.equal(items[0].summary, 'A new feature.');
  assert.equal(items[0].status, 'Launched');
  assert.equal(items[0].category, 'Networking');
  assert.throws(() => parseFeed('<html>unavailable</html>'), /no valid/);
  assert.throws(() => parseFeed('<!DOCTYPE rss><rss/>'), /Invalid RSS/);
});

test('daily Azure updates preserve history, cache Korean translations and survive failures', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'azurekorea-feed-'));
  let translated = 0;
  const fetchImpl = async () => new Response(rss);
  const translate = async value => { translated++; return `한국어 ${value}`; };
  try {
    const first = await syncFeed({ directory, fetchImpl, translate, now: new Date('2026-12-15T21:00:00Z') });
    assert.equal(translated, 4);
    assert.equal(first.latest.items.length, 2);
    assert.equal(first.snapshot.source, feedUrl);
    const second = await syncFeed({ directory, fetchImpl, translate, now: new Date('2026-12-16T21:00:00Z') });
    assert.equal(translated, 4);
    assert.equal(second.archive.length, 2);
    assert.deepEqual((await readdir(join(directory, 'daily'))).sort(), ['2026-12-16.json', '2026-12-17.json']);
    const before = await readFile(join(directory, 'latest.json'), 'utf8');
    await assert.rejects(syncFeed({ directory, fetchImpl: async () => new Response('unavailable', { status: 503 }) }), /RSS HTTP 503/);
    assert.equal(await readFile(join(directory, 'latest.json'), 'utf8'), before);
    const pending = await syncFeed({ directory, fetchImpl: async () => new Response(rss.replaceAll('New &amp; improved', 'Changed')), translate: async () => { throw new Error('quota'); }, now: new Date('2026-12-17T21:00:00Z') });
    assert.equal(pending.snapshot.items[0].translated, false);
    assert.equal(pending.latest.items[0].titleKo, first.latest.items[0].titleKo);
    await assert.rejects(translateText('New feature', async () => Response.json({ responseStatus: 429, responseData: { translatedText: 'QUOTA EXCEEDED' } })), /unavailable/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('update section displays escaped Korean text and official source links', () => {
  const html = updatesSection({ generatedAt: '2026-12-16T21:00:00Z', items: [{
    titleKo: '<script>새 기능</script>', summaryKo: '한국어 요약', translated: true,
    link: 'https://azure.microsoft.com/updates?id=1', date: '2026-12-15T10:00:00Z', status: 'In preview', category: 'Networking',
  }, { titleKo: 'Unsafe', translated: true, link: 'javascript:alert(1)', date: '2026-12-15' }] });
  assert.match(html, /신규 기능 업데이트/);
  assert.match(html, /미리보기/);
  assert.match(html, /class="update-body"/);
  assert.match(html, /네트워크/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /class="update-source"/);
  assert.match(html, /&lt;script&gt;새 기능&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/azure.microsoft.com\/updates\?id=1"/);
  assert.doesNotMatch(html, /javascript:|<script>/);
});

test('Pages restores the latest data branch snapshot without erasing its bundled fallback', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'azurekorea-restore-'));
  const snapshot = { source: feedUrl, items: [{ titleKo: '한국어 업데이트' }] };
  try {
    assert.equal(await restoreFeed({ directory, fetchImpl: async url => {
      assert.match(url, /repos\/microsoft\/azurekorea\/contents\/updates\/latest\.json\?ref=azure-updates/);
      return Response.json(snapshot);
    } }), true);
    assert.equal(await restoreFeed({ directory, fetchImpl: async () => new Response('', { status: 404 }) }), false);
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'latest.json'), 'utf8')), snapshot);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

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
  assert.ok(pages.get('/').includes('id="feature-updates"'));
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