import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { readFileSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Eleventy from '@11ty/eleventy';
import { load } from 'js-yaml';
import { facets, filterPosts, groupFacets, groupsFor, productFacets, productsFor, tagSuggestions } from '../blog/static/catalog.js';
import { feedUrl, parseFeed, restoreFeed, syncFeed, translateText } from '../scripts/update-feed.mjs';
import { updatesSection } from '../blog/views.mjs';

const article = '/github-enterprise-server-runner-copilot-cli-cloud-agent/';

test('article sharing uses canonical URLs and handles copy, cancellation and permission failures', async () => {
  const script = readFileSync('blog/static/share.js', 'utf8');
  const url = 'https://microsoft.github.io/azurekorea/example/';
  const handlers = {};
  const share = { addEventListener: (_, handler) => { handlers.share = handler; } };
  const copy = { addEventListener: (_, handler) => { handlers.copy = handler; } };
  const status = {};
  const fallback = { hidden: true, focus() { this.focused = true; }, select() { this.selected = true; } };
  const controls = { hidden: true, querySelector: selector => ({ '[data-share]': share, '[data-copy-link]': copy, '[role="status"]': status, input: fallback })[selector] };
  let copied;
  const navigator = { clipboard: { writeText: async value => { copied = value; } } };
  const document = { querySelector: selector => ({ '.article-share': controls, 'link[rel="canonical"]': { href: url }, '.article-header h1': { textContent: 'Article title' } })[selector] };
  runInNewContext(script, { document, navigator });
  assert.equal(controls.hidden, false);
  await handlers.share();
  assert.equal(copied, url);
  assert.equal(status.textContent, '링크를 복사했습니다.');
  let shared;
  navigator.share = async data => { shared = data; };
  await handlers.share();
  assert.equal(shared.url, url);
  assert.equal(shared.title, 'Article title');
  assert.equal(share.disabled, false);
  copied = undefined;
  navigator.share = async () => { throw { name: 'AbortError' }; };
  await handlers.share();
  assert.equal(copied, undefined);
  assert.equal(status.textContent, '');
  navigator.share = async () => { throw { name: 'NotAllowedError' }; };
  await handlers.share();
  assert.equal(copied, url);
  navigator.clipboard.writeText = async () => { throw new Error('Permission denied'); };
  await handlers.copy();
  assert.equal(fallback.hidden, false);
  assert.equal(fallback.value, url);
  assert.ok(fallback.focused && fallback.selected);
  assert.match(status.textContent, /직접 복사/);
  delete navigator.clipboard;
  await handlers.copy();
  assert.equal(fallback.hidden, false);
});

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
  }, { titleKo: 'Unsafe', translated: true, link: 'javascript:alert(1)', date: '2026-12-15' }] }, new Date('2026-12-16T21:00:00Z'));
  assert.match(html, /신규 기능 업데이트/);
  assert.match(html, /미리보기/);
  assert.match(html, /class="update-item"/);
  assert.match(html, /class="update-excerpt"/);
  assert.match(html, /class="update-meta"/);
  assert.match(html, /class="update-category">네트워크/);
  assert.match(html, /마지막 수집/);
  assert.match(html, /한국어 요약/);
  assert.doesNotMatch(html, /<details/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /class="update-source"/);
  assert.match(html, /&lt;script&gt;새 기능&lt;\/script&gt;/);
  assert.match(html, /href="https:\/\/azure.microsoft.com\/updates\?id=1"/);
  assert.doesNotMatch(html, /javascript:|<script>/i);
});

test('updates show all items from the past week without a count limit', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const item = (date, titleKo) => ({ date, titleKo, summaryKo: '한국어 요약', translated: true, link: 'https://azure.microsoft.com/updates?id=' + encodeURIComponent(titleKo) });
  const html = updatesSection({ items: [
    item('2026-12-16T09:00:00Z', '최신 항목'), item('2026-12-15T10:00:00Z', '둘째 항목'),
    item('2026-12-14T10:00:00Z', '셋째 항목'), item('2026-12-09T10:00:00Z', '7일 경계'),
    item('2026-12-09T09:59:59Z', '지난 항목'), item('2026-12-17T10:00:00Z', '미래 항목'),
    ...Array.from({ length: 4 }, (_, index) => item('2026-12-15T11:00:00Z', `추가 항목 ${index}`)),
  ] }, now);
  assert.match(html, /최신 항목/);
  assert.match(updatesSection({ items: [item('2026-12-09T10:00:00Z', '7일 경계')] }, now), /7일 경계/);
  assert.doesNotMatch(html, /지난 항목|미래 항목/);
  assert.equal((html.match(/class="update-item"/g) ?? []).length, 8);
  assert.doesNotMatch(html, /<details|<summary>|업데이트 더 보기/);
  assert.match(updatesSection({ items: [item('2026-12-01T10:00:00Z', '오래된 항목')] }, now), /최근 7일간 수집된 한국어 업데이트가 없습니다/);
});

test('weekly RSS collection and translation are not capped at six items', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'azurekorea-weekly-'));
  const entries = Array.from({ length: 9 }, (_, index) => `<item><title>Feature ${index}</title><link>https://azure.microsoft.com/updates?id=${index}</link><description>Summary ${index}</description><pubDate>${index === 8 ? 'Tue, 01 Dec 2026 10:00:00 GMT' : 'Tue, 15 Dec 2026 10:00:00 GMT'}</pubDate></item>`).join('');
  try {
    const result = await syncFeed({ directory, now: new Date('2026-12-16T10:00:00Z'),
      fetchImpl: async () => new Response(`<rss><channel>${entries}</channel></rss>`), translate: async text => `한국어 ${text}` });
    assert.equal(result.snapshot.items.length, 8);
    assert.equal(result.latest.items.length, 8);
    assert.equal(result.archive.length, 8);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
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

test('product aliases and combined tag filters preserve post order', () => {
  const posts = [
    { title: 'Cluster', tags: ['AKS', 'Security'], products: ['Azure Kubernetes Service'] },
    { title: 'Cluster update', tags: ['Azure Kubernetes Service', 'security'], products: ['Azure Kubernetes Service'] },
    { title: 'Copilot', tags: ['GitHub Copilot'], products: ['GitHub Copilot'] },
  ];
  assert.deepEqual(productsFor({ tags: ['AKS', 'Azure Kubernetes Service'] }), ['Azure Kubernetes Service']);
  assert.deepEqual(productsFor({ product: 'Custom product', tags: ['AKS'] }), ['Custom product']);
  assert.deepEqual(filterPosts(posts, { product: 'Azure Kubernetes Service', tag: 'SECURITY' }), posts.slice(0, 2));
  assert.deepEqual(filterPosts(posts, { product: 'GitHub Copilot', tag: 'Security' }), []);
  assert.equal(facets(posts, 'tags').find(group => group.value === 'Security').count, 2);
  assert.deepEqual(filterPosts(posts, { group: '컴퓨팅·컨테이너' }), posts.slice(0, 2));
  assert.deepEqual(filterPosts(posts, { group: '개발자 도구', product: 'GitHub Copilot' }), posts.slice(2));
  assert.deepEqual(filterPosts(posts, { group: '개발자 도구', product: 'Azure Kubernetes Service' }), []);
  assert.deepEqual(groupsFor({ products: [] }), ['기타']);
  assert.equal(groupFacets(posts).find(group => group.value === '컴퓨팅·컨테이너').count, 2);
  assert.equal(tagSuggestions(filterPosts(posts, { group: '컴퓨팅·컨테이너' }))[0].value, 'Security');
  const multiProduct = [{ products: ['GitHub Copilot', 'Azure Storage'], tags: ['Security'] }];
  assert.deepEqual(productFacets(multiProduct, '개발자 도구'), [{ value: 'GitHub Copilot', count: 1 }]);
  assert.deepEqual(productFacets(multiProduct, '데이터·분석'), [{ value: 'Azure Storage', count: 1 }]);
});

test('production preview preserves blog routes, Markdown and analytics', async () => {
  process.env.NODE_ENV = 'production';
  const build = new Eleventy(undefined, undefined, { quietMode: true });
  const output = await build.toJSON();
  const pages = new Map(output.map(page => [page.url, page.content]));
  const search = JSON.parse(pages.get('/search-index.json'));
  const sourceCount = readdirSync('_posts').filter(name => /^\d{4}-\d{2}-\d{2}-.+\.(?:md|markdown)$/i.test(name)).length;
  assert.equal(search.length, sourceCount);
  const catalog = JSON.parse(pages.get('/browse-index.json'));
  assert.equal(catalog.length, sourceCount);
  assert.ok(catalog.some(post => post.products.includes('Azure Kubernetes Service')));
  assert.ok(catalog.every(post => Array.isArray(post.tags) && post.card.includes('class="post-card"')));
  assert.match(pages.get('/'), /id="product-filter"/);
  assert.match(pages.get('/'), /id="group-filter"/);
  assert.match(pages.get('/'), /type="hidden" id="tag-filter"/);
  assert.match(pages.get('/'), /id="suggested-tags"/);
  assert.ok(pages.get('/').indexOf('id="featured"') < pages.get('/').indexOf('id="filters"'));
  assert.ok(pages.get('/').indexOf('id="filters"') < pages.get('/').indexOf('id="latest"'));
  assert.ok(pages.get('/').indexOf('id="latest"') < pages.get('/').indexOf('id="feature-updates"'));
  assert.match(pages.get('/'), /id="featured">추천 글/);
  const featuredHtml = pages.get('/').split('<section class="featured"')[1].split('</section>')[0];
  const featuredPosts = catalog.filter(post => post.featured);
  assert.equal((featuredHtml.match(/class="post-card"/g) ?? []).length, featuredPosts.length);
  assert.match(featuredHtml, /id="featured-track"/);
  assert.match(featuredHtml, /aria-label="다음 추천 글"/);
  assert.match(featuredHtml, /llm-pii-masking-and-azure-guardrails/);
  assert.doesNotMatch(featuredHtml, /github-copilot-usage-records-streaming/);
  assert.match(featuredPosts[0].card, /llm-pii-masking-and-azure-guardrails/);
  assert.match(pages.get('/'), /id="latest"[^>]*>최신 글/);
  assert.doesNotMatch(pages.get('/'), /class="category-nav"/);
  assert.match(pages.get(article), /\?product=GitHub%20Copilot/);
  for (const route of ['/', '/page/2/', '/category/solution/', '/tags.html', '/about.html', '/404.html', '/feed.xml', '/sitemap.xml', '/search.html']) {
    assert.ok(pages.has(route), `Missing route ${route}`);
  }
  const html = pages.get(article);
  assert.match(html, /aria-label="글 공유"/);
  assert.match(html, /data-share/);
  assert.match(html, /data-copy-link/);
  assert.match(html, /\/azurekorea\/blog-assets\/share\.js/);
  assert.doesNotMatch(pages.get('/'), /blog-assets\/share\.js/);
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
  const { google_analytics: measurementId } = load(readFileSync('blog/site.yml', 'utf8'));
  assert.deepEqual([...html.matchAll(/gtag\/js\?id=(G-[A-Z0-9]+)/g)].map(match => match[1]), [measurementId]);
  const sitemap = decodeURIComponent(pages.get('/sitemap.xml'));
  assert.match(sitemap, /\/AI-Search-LockedSPLResourceFound-error-when-deleting-AI-Search\//);
  const legacySlug = 'Mirroring-Azure-Database-for-PostgreSQL-flexible-server-behind-VNET-and-Private-Endpoin';
  assert.match(pages.get(`/${legacySlug}/`), /datetime="2025-08-27"/);
  assert.match(pages.get(`/${legacySlug}-2025-07-28/`), /datetime="2025-07-28"/);
});