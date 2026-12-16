import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
import { layout, updateArchivePages, updatesSection } from '../blog/views.mjs';

const article = '/github-enterprise-server-runner-copilot-cli-cloud-agent/';

test('blog CSS tokens match the documented Cloud Blue palette', () => {
  const guide = readFileSync('docs/design/azure-korea-color-guide.md', 'utf8');
  const css = readFileSync('blog/static/site.css', 'utf8');
  const tokensByUsage = [
    ['페이지 기본 배경', 'canvas'], ['헤더·검색창·제품별 글 카드 배경', 'paper'],
    ['옅은 블루 배경', 'live'], ['푸터 배경', 'band'], ['제목·본문', 'ink'], ['요약·작성자·날짜', 'muted'],
    ['주요 버튼·링크', 'blue'], ['테두리·구분선', 'border'],
  ];
  for (const [usage, token] of tokensByUsage) {
    const documented = guide.split('\n').find(row => row.startsWith(`| ${usage} |`))?.match(/`(#[\da-f]{6})`/i)?.[1];
    const actual = css.match(new RegExp(`--${token}:\\s*(#[\\da-f]{6})(?=[;}]|\\s)`, 'i'))?.[1];
    assert.ok(documented, `Missing documented color for ${usage}`);
    assert.equal(actual?.toLowerCase(), documented.toLowerCase(), `Palette token --${token}`);
  }
  assert.doesNotMatch(css, /\.article-header\{[^}]*background:/);
  assert.match(css, /\.article-cover\{aspect-ratio:16\/9/);
});

test('site branding uses the Korean name and Microsoft symbol', () => {
  const blog = load(readFileSync('blog/site.yml', 'utf8'));
  assert.equal(blog.name, 'Azure 기술 블로그');
  const html = layout({ blog, url: '/' }, '');
  assert.match(html, /<title>Azure 기술 블로그<\/title>/);
  assert.doesNotMatch(html, /type="importmap"/);
  assert.match(html, /rel="icon" type="image\/png" href="\/azurekorea\/blog-assets\/favicon\.png" sizes="32x32">\s*<link rel="icon" type="image\/svg\+xml" href="\/azurekorea\/blog-assets\/favicon\.svg" sizes="any">/);
  assert.equal((html.match(/src="\/azurekorea\/blog-assets\/microsoft.svg"/g) ?? []).length, 2);
  assert.equal((html.match(/<span>Azure 기술 블로그<\/span>/g) ?? []).length, 2);
  const icon = readFileSync('blog/static/microsoft.svg', 'utf8');
  const favicon = readFileSync('blog/static/favicon.svg', 'utf8');
  const faviconPng = readFileSync('blog/static/favicon.png');
  assert.equal(faviconPng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.deepEqual([faviconPng.readUInt32BE(16), faviconPng.readUInt32BE(20)], [32, 32]);
  assert.match(favicon, /viewBox="-4\.5 -4\.5 32 32"/);
  for (const color of ['#f25022', '#7fba00', '#00a4ef', '#ffb900']) assert.ok(icon.includes(color));
});

test('footer groups blog navigation and official Microsoft resources', () => {
  const html = layout({ blog: { name: 'Azure Tech Blog KR', description: '한국 Azure 기술 블로그', baseurl: '/azurekorea' }, url: '/' }, '');
  const footer = html.split('<footer class="site-footer">')[1].split('</footer>')[0];
  assert.match(footer, /aria-labelledby="footer-blog"/);
  assert.match(footer, /aria-labelledby="footer-resources"/);
  assert.match(footer, /href="\/azurekorea\/about"/);
  assert.match(footer, /href="\/azurekorea\/feed.xml"/);
  for (const url of ['https://microsoft.github.io/azure-solution-hub/', 'https://learn.microsoft.com/ko-kr/', 'https://github.com/microsoft/azurekorea']) {
    assert.ok(footer.includes(`href="${url}" target="_blank" rel="noopener noreferrer"`), `Missing safe external footer link ${url}`);
  }
});

test('article toc highlights the selected heading and adapts to mobile', () => {
  const positions = [24, 94];
  const handlers = {};
  const links = ['overview', 'details'].map(id => ({
    hash: `#${id}`, attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
    getBoundingClientRect() { return { top: 0, bottom: 20 }; },
  }));
  const headings = positions.map((_, index) => ({ getBoundingClientRect: () => ({ top: positions[index] }) }));
  const toc = {
    open: true, querySelectorAll: () => links,
    querySelector: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 300 }) }),
    addEventListener(name, handler) { handlers[name] = handler; },
  };
  const compact = { matches: false, addEventListener: (_, handler) => { handlers.mode = handler; } };
  runInNewContext(readFileSync('blog/static/article.js', 'utf8'), {
    document: { querySelector: () => toc, getElementById: id => headings[id === 'overview' ? 0 : 1] },
    matchMedia: () => compact, addEventListener: (name, handler) => { handlers[name] = handler; },
    requestAnimationFrame: callback => callback(),
  });
  assert.equal(links[0].attributes.get('aria-current'), 'location');
  assert.equal(links[1].attributes.has('aria-current'), false);
  positions[0] = -100;
  positions[1] = 24;
  handlers.scroll();
  assert.equal(links[1].attributes.get('aria-current'), 'location');
  compact.matches = true;
  handlers.mode();
  assert.equal(toc.open, false);
  toc.open = true;
  handlers.click({ target: { closest: () => links[0] } });
  assert.equal(toc.open, false);
});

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

test('update archive groups older entries by month and retains safe source links', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const [archive] = updateArchivePages({ items: [
    { date: '2026-11-20T10:00:00Z', titleKo: 'Previous month', translated: true, link: 'https://azure.microsoft.com/updates?id=1' },
    { date: '2026-12-01T10:00:00Z', titleKo: 'Earlier this month', translated: true, link: 'https://azure.microsoft.com/updates?id=2' },
    { date: '2026-11-21T10:00:00Z', titleKo: 'Untranslated item', translated: false, link: 'https://azure.microsoft.com/updates?id=3' },
  ] }, now);
  const html = updatesSection(archive, now, { archive: true, base: '/azurekorea' });
  assert.equal((html.match(/class="updates-month"/g) ?? []).length, 2);
  assert.ok(html.indexOf('Earlier this month') < html.indexOf('Previous month'));
  assert.match(html, /Previous month/);
  assert.match(html, /href="https:\/\/azure.microsoft.com\/updates\?id=1"/);
  assert.match(html, /href="\/azurekorea\/#feature-updates"/);
  assert.doesNotMatch(html, /Untranslated item/);
  assert.doesNotMatch(html, /class="pagination"/);
});

test('update archive paginates visible entries with next, previous, and current page links', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const items = Array.from({ length: 25 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 10, index + 1)).toISOString(), titleKo: `Update ${index}`,
    translated: true, link: `https://azure.microsoft.com/updates?id=${index}`,
  }));
  const pages = updateArchivePages({ items: [...items, { ...items.at(-1), translated: false }] }, now);
  assert.deepEqual(pages.map(page => [page.url, page.items.length, page.total]), [
    ['/updates/', 12, 25], ['/updates/page/2/', 12, 25], ['/updates/page/3/', 1, 25],
  ]);
  assert.deepEqual(pages.flatMap(page => page.items), items.reverse());
  const render = page => updatesSection(page, now, { archive: true, base: '/azurekorea' });
  assert.match(render(pages[0]), /href="\/azurekorea\/updates\/page\/2\/" aria-label="다음 페이지"/);
  const second = render(pages[1]);
  assert.match(second, /href="\/azurekorea\/updates\/" aria-label="이전 페이지"/);
  assert.match(second, /href="\/azurekorea\/updates\/page\/2\/" aria-current="page"/);
  assert.doesNotMatch(render(pages[2]), /aria-label="다음 페이지"/);
  assert.equal(updateArchivePages({ items: [] }, now)[0].url, '/updates/');
});

test('Pages restores current and archived updates without erasing bundled fallbacks', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'azurekorea-restore-'));
  const snapshot = { source: feedUrl, items: [{ titleKo: '한국어 업데이트' }] };
  const archive = { source: feedUrl, items: [...snapshot.items, { titleKo: 'Older update' }] };
  try {
    assert.equal(await restoreFeed({ directory, fetchImpl: async url => {
      assert.match(url, /repos\/microsoft\/azurekorea\/contents\/updates\/(latest|all)\.json\?ref=azure-updates/);
      return Response.json(url.includes('/all.json?') ? archive : snapshot);
    } }), true);
    assert.equal(await restoreFeed({ directory, fetchImpl: async () => new Response('', { status: 404 }) }), false);
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'latest.json'), 'utf8')), snapshot);
    assert.deepEqual(JSON.parse(await readFile(join(directory, 'all.json'), 'utf8')), archive);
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
  assert.ok(search.some(post => post.products.includes('GitHub Copilot') && post.tags.length));
  assert.match(pages.get('/'), /data-search-open aria-haspopup="dialog"/);
  assert.match(pages.get('/'), /class="header-search"/);
  assert.doesNotMatch(pages.get('/'), /<kbd class="search-shortcut"/);
  assert.match(pages.get('/'), /<dialog class="search-dialog"/);
  assert.match(pages.get('/'), /<select name="group" disabled><option value="">전체 카테고리/);
  assert.match(pages.get('/'), /data-search-tags/);
  assert.match(pages.get('/search.html'), /<select name="product"/);
  assert.doesNotMatch(pages.get('/search.html'), /<dialog class="search-dialog"/);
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
  for (const asset of ['site.css', 'browse.js', 'header.js', 'search.js']) {
    const version = createHash('sha256').update(readFileSync(`blog/static/${asset}`)).digest('hex').slice(0, 12);
    assert.ok(pages.get('/').includes(`"/azurekorea/blog-assets/${asset}?v=${version}"`), `Production homepage must version ${asset}`);
  }
  const catalogVersion = createHash('sha256').update(readFileSync('blog/static/catalog.js')).digest('hex').slice(0, 12);
  for (const page of [pages.get('/'), pages.get('/search.html')]) {
    const importMap = JSON.parse(page.match(/<script type="importmap">([^<]+)<\/script>/)[1]);
    assert.ok(page.indexOf('type="importmap"') < page.indexOf('type="module"'));
    for (const asset of ['browse.js', 'search.js']) {
      assert.match(readFileSync(`blog/static/${asset}`, 'utf8'), /from '\.\/catalog\.js'/);
      const dependency = new URL('./catalog.js', `https://example.com/azurekorea/blog-assets/${asset}?v=entry`).pathname;
      assert.equal(importMap.imports[dependency], `/azurekorea/blog-assets/catalog.js?v=${catalogVersion}`);
    }
  }
  const featuredHtml = pages.get('/').split('<section class="featured"')[1].split('</section>')[0];
  const featuredPosts = catalog.filter(post => post.featured);
  assert.equal((featuredHtml.match(/class="featured-lead"/g) ?? []).length, 1);
  assert.equal((featuredHtml.match(/class="featured-item-title"/g) ?? []).length, featuredPosts.length - 1);
  assert.equal((featuredHtml.match(/class="featured-item-thumb"/g) ?? []).length, featuredPosts.slice(1).filter(post => post.card.includes('class="post-image"')).length);
  if (featuredPosts.length > 1) assert.match(featuredHtml, /<ul class="featured-list" tabindex="0" aria-labelledby="featured-related-title">/);
  assert.match(featuredHtml, /loading="eager"/);
  assert.doesNotMatch(featuredHtml, /featured-track|featured-controls|featured-more/);
  assert.match(pages.get('/'), /<\/section>\s*<form id="filters"/);
  assert.match(pages.get('/'), /href="\/azurekorea\/updates\/"/);
  assert.match(pages.get('/updates/'), /<h1 id="feature-updates">신규 기능 업데이트 아카이브<\/h1>/);
  const contributors = pages.get('/').split('<section class="contributors"')[1]?.split('</section>')[0];
  assert.match(contributors, /id="contributors">블로그 작성자/);
  assert.match(contributors, /aria-controls="contributors-list" aria-expanded="false" hidden>작성자 더 보기/);
  assert.ok(contributors.indexOf('Changju Ahn') >= 0 && contributors.indexOf('Changju Ahn') < contributors.indexOf('Boram Jeong'));
  assert.match(contributors, /Boram Jeong/);
  assert.match(contributors, /\/azurekorea\/assets\/images\/profiles\/annajeong\.jpg/);
  assert.doesNotMatch(contributors, /mailto:|@microsoft\.com/i);
  assert.ok(pages.get('/').indexOf('id="feature-updates"') < pages.get('/').indexOf('id="contributors"'));
  assert.doesNotMatch(pages.get('/page/2/'), /id="contributors"/);
  assert.doesNotMatch(pages.get('/page/2/'), /id="featured"/);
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
  const readingPage = pages.get('/llm-pii-masking-and-azure-guardrails/');
  assert.match(readingPage, /aria-label="이 글의 목차"/);
  assert.match(readingPage, /data-level="2"/);
  assert.doesNotMatch(readingPage.split('aria-label="이 글의 목차"')[1].split('</nav>')[0], /data-level="3"/);
  assert.ok(readingPage.includes(`href="#${encodeURIComponent('요약')}"`));
  assert.match(readingPage, /<h2 id="요약">/);
  assert.match(readingPage, /class="article-main"/);
  assert.match(readingPage, /aria-label="글 링크 복사"/);
  assert.match(readingPage, /class="article-cover"/);
  assert.match(readingPage, /class="article-sidebar"/);
  assert.match(readingPage, /data-article-toc open/);
  assert.match(readingPage, /blog-assets\/article\.js/);
  assert.doesNotMatch(pages.get('/'), /blog-assets\/article\.js/);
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