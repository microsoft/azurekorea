import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseFragment, serialize, defaultTreeAdapter as tree } from 'parse5';

const siteOrigin = 'https://microsoft.github.io';
const assetVersions = new Map();
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, character => escapes[character]);
export const listed = value => [...new Set((Array.isArray(value) ? value : value ? [value] : []).map(String))];
export const anchor = value => String(value).trim().replace(/\s+/g, '-');
export const absoluteImage = (blog, image) => !image ? '' : /^https?:\/\//i.test(image) ? image : `${blog.baseurl}/${String(image).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
export const canonical = (blog, url) => `${siteOrigin}${blog.baseurl}${url}`;

export function blogAsset(blog, name, production) {
  const url = `${blog.baseurl}/blog-assets/${name}`;
  if (!production) return url;
  if (!assetVersions.has(name)) {
    const content = readFileSync(new URL(`./static/${name}`, import.meta.url));
    assetVersions.set(name, createHash('sha256').update(content).digest('hex').slice(0, 12));
  }
  return `${url}?v=${assetVersions.get(name)}`;
}

function text(node) {
  return node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(text).join('');
}

function get(node, name) {
  return node.attrs?.find(attribute => attribute.name === name)?.value;
}

function set(node, name, value) {
  const existing = node.attrs.find(attribute => attribute.name === name);
  if (existing) existing.value = value;
  else node.attrs.push({ name, value });
}

export function prepareArticle(html, base) {
  const document = parseFragment(html);
  const headings = [];
  const seen = new Set();
  let summary = '';
  let diagrams = false;
  function visit(parent) {
    for (const node of [...(parent.childNodes ?? [])]) {
      if (node.tagName === 'p' && !summary) summary = text(node).replace(/\s+/g, ' ').trim();
      if (/^h[1-6]$/.test(node.tagName)) {
        const label = text(node).trim();
        const stem = get(node, 'id') ?? (label.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-') || 'section');
        let id = stem;
        for (let index = 1; seen.has(id); index++) id = `${stem}-${index}`;
        seen.add(id);
        set(node, 'id', id);
        if (node.tagName === 'h2' || node.tagName === 'h3') headings.push({ id, label, level: Number(node.tagName.slice(1)) });
      }
      if (node.tagName === 'code' && get(node, 'class')?.split(/\s+/).includes('language-mermaid')) diagrams = true;
      if (node.tagName === 'img') {
        const source = get(node, 'src');
        if (source && /^(?:(?:\.\.\/|\.\/)+|\/)?assets\//.test(source)) {
          set(node, 'src', `${base}/${source.slice(source.indexOf('assets/'))}`);
        }
        if (!get(node, 'loading')) set(node, 'loading', 'lazy');
      }
      if (node.tagName === 'a') {
        const href = get(node, 'href');
        if (href?.startsWith('/') && !href.startsWith('//') && !href.startsWith(`${base}/`) && href !== base) set(node, 'href', `${base}${href}`);
      }
      if (node.tagName === 'table') {
        const wrapper = tree.createElement('div', node.namespaceURI, [
          { name: 'class', value: 'table-scroll' }, { name: 'tabindex', value: '0' },
          { name: 'role', value: 'region' }, { name: 'aria-label', value: '표' },
        ]);
        tree.insertBefore(parent, wrapper, node);
        tree.detachNode(node);
        tree.appendChild(wrapper, node);
      }
      visit(node);
    }
  }
  visit(document);
  return { html: serialize(document), summary, headings, diagrams, searchText: text(document).replace(/\s+/g, ' ').trim() };
}

export function searchPanel(base, modal = false) {
  return `<div class="search-panel" data-search-panel>
    <form class="search-form" role="search" action="${base}/search.html">
      <div class="search-query"><input name="q" type="search" aria-label="검색어" placeholder="제목, 제품명, 태그 검색" autocomplete="off"><button type="submit">검색</button></div>
      <div class="search-facets${modal ? ' search-facets-modal' : ''}">
        ${modal ? `<label>제품 카테고리<select name="group" disabled><option value="">전체 카테고리</option></select></label><input name="tag" type="hidden">` : `<label>제품<select name="product" disabled><option value="">전체 제품</option></select></label>
        <label>태그<select name="tag" disabled><option value="">전체 태그</option></select></label>
        `}
        <button class="search-reset" type="reset">초기화</button>
      </div>
    </form>
    <div class="search-output">${modal ? `<section class="search-tags" aria-labelledby="search-tags-title" hidden>
      <h3 id="search-tags-title">추천 태그</h3><div class="search-tag-list" data-search-tags></div>
      <details class="search-tags-more" hidden><summary>태그 더 보기</summary><div class="search-tag-list" data-search-tags-more></div></details>
    </section>` : ''}<p class="search-status" role="status"></p><ul class="search-results"></ul>
      <button type="button" class="search-more" hidden>결과 더 보기</button></div>
    <noscript><p><a href="${base}/categories.html">제품별 글</a> · <a href="${base}/tags">태그별 글</a></p></noscript>
  </div>`;
}

export function layout({ blog, production, title, url, description, image, article, diagrams }, body) {
  const base = blog.baseurl;
  const name = escape(blog.name);
  const pageTitle = title && title !== blog.name ? `${escape(title)} | ${name}` : name;
  const measurement = /^G-[A-Z0-9]+$/.test(blog.google_analytics ?? '') ? blog.google_analytics : '';
  const tracking = production && measurement ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${measurement}"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(measurement)});</script>` : '';
  const shareImage = image ? (/^https?:\/\//i.test(image) ? image : `${siteOrigin}${image}`) : canonical(blog, '/assets/images/logo.png');
  const modalSearch = url !== '/search.html';
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pageTitle}</title>
  <meta name="description" content="${escape((description || blog.description).slice(0, 170))}">
  <link rel="canonical" href="${escape(canonical(blog, url))}">
  <meta property="og:title" content="${pageTitle}"><meta property="og:type" content="${article ? 'article' : 'website'}">
  <meta property="og:url" content="${escape(canonical(blog, url))}"><meta property="og:image" content="${escape(shareImage)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/png" href="${base}/blog-assets/favicon.png" sizes="32x32">
  <link rel="icon" type="image/svg+xml" href="${base}/blog-assets/favicon.svg" sizes="any"><link rel="alternate" type="application/rss+xml" href="${base}/feed.xml" title="${name}">
  <link rel="stylesheet" href="${blogAsset(blog, 'site.css', production)}">
  ${production ? `<script type="importmap">${JSON.stringify({ imports: { [`${base}/blog-assets/catalog.js`]: blogAsset(blog, 'catalog.js', true) } })}</script>` : ''}
  <script type="module" src="${blogAsset(blog, 'header.js', production)}"></script>
  ${tracking}
  ${diagrams ? `<script type="module" src="${blogAsset(blog, 'diagrams.js', production)}"></script>` : ''}
</head>
<body>
  <a class="skip-link" href="#main">본문으로 건너뛰기</a>
  <header class="site-header"><div class="shell header-inner">
    <a class="brand" href="${base}/"><img src="${base}/blog-assets/microsoft.svg" width="30" height="30" alt="Microsoft"><span>${name}</span></a>
    <nav aria-label="주 메뉴"><a href="${base}/#featured">추천 글</a><a href="${base}/#latest">최신 글</a><a href="${base}/#filters">제품·태그</a><a class="header-search" href="${base}/search.html"${modalSearch ? ' data-search-open aria-haspopup="dialog"' : ''} aria-label="검색" title="검색"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></a></nav>
  </div></header>
  <main id="main" class="${article ? 'article-main' : 'shell'}">${body}</main>
  <footer class="site-footer"><div class="shell footer-inner">
    <div class="footer-about"><a class="brand footer-brand" href="${base}/"><img src="${base}/blog-assets/microsoft.svg" width="36" height="36" alt="Microsoft"><span>${name}</span></a><p>${escape(blog.description)}</p></div>
    <nav class="footer-links" aria-labelledby="footer-blog"><h2 id="footer-blog">블로그</h2><ul><li><a href="${base}/about">소개</a></li><li><a href="${base}/feed.xml">RSS 구독</a></li><li><a href="https://github.com/microsoft/azurekorea" target="_blank" rel="noopener noreferrer" title="새 탭에서 열기">GitHub <span aria-hidden="true">&nearr;</span></a></li></ul></nav>
    <nav class="footer-links footer-resources" aria-labelledby="footer-resources"><h2 id="footer-resources">Microsoft 리소스</h2><ul><li><a href="https://microsoft.github.io/azure-solution-hub/" target="_blank" rel="noopener noreferrer" title="새 탭에서 열기">Azure Solution Hub <span aria-hidden="true">&nearr;</span></a></li><li><a href="https://learn.microsoft.com/ko-kr/" target="_blank" rel="noopener noreferrer" title="새 탭에서 열기">Microsoft Learn <span aria-hidden="true">&nearr;</span></a></li></ul></nav>
  </div></footer>
  ${modalSearch ? `<dialog class="search-dialog" aria-labelledby="search-dialog-title"><div class="search-dialog-inner">
    <header class="search-dialog-header"><h2 id="search-dialog-title">블로그 검색</h2><form method="dialog"><button type="submit" class="search-close" aria-label="검색 닫기" title="검색 닫기">&times;</button></form></header>
    ${searchPanel(base, true)}
  </div></dialog>` : ''}
  <script type="module" src="${blogAsset(blog, 'search.js', production)}"></script>
</body>
</html>`;
}

export function postMeta(blog, post, avatar = false) {
  const author = blog.authors?.[post.author];
  return `<div class="post-meta">${avatar && author?.avatar ? `<img src="${escape(absoluteImage(blog, author.avatar))}" width="36" height="36" alt="">` : ''}
    ${author || post.author ? `<span>${escape(author?.display_name || post.author)}</span><span aria-hidden="true">·</span>` : ''}
    <time datetime="${escape(post.date)}">${escape(post.date.replaceAll('-', '.'))}</time></div>`;
}

export function tagLinks(blog, values, family) {
  return values.length ? `<ul class="tags">${values.map(value => `<li><a href="${blog.baseurl}/?${family === 'products' ? 'product' : 'tag'}=${encodeURIComponent(value)}#filters">${escape(value)}</a></li>`).join('')}</ul>` : '';
}

export function card(blog, post, { eager = false } = {}) {
  const image = absoluteImage(blog, post.image);
  return `<article class="post-card">
    ${image ? `<a class="post-image" href="${blog.baseurl}${post.url}" tabindex="-1" aria-hidden="true"><img src="${escape(image)}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async" width="224" height="126"></a>` : ''}
    <div class="card-body"><div class="card-topics">${tagLinks(blog, (post.products ?? []).slice(0, 1), 'products')}${tagLinks(blog, post.tags.filter(tag => !(post.products ?? []).some(product => product.toLowerCase() === tag.toLowerCase())).slice(0, 2), 'tags')}</div><h3><a href="${blog.baseurl}${post.url}">${escape(post.title)}</a></h3>
    <p>${escape(post.summary)}</p>${postMeta(blog, post)}</div></article>`;
}

function visibleUpdates(snapshot, until, cutoff = -Infinity) {
  return snapshot.items.filter(item => item.translated && /^https:\/\/(?:azure\.microsoft\.com|learn\.microsoft\.com|www\.microsoft\.com)\//.test(item.link) && Date.parse(item.date) >= cutoff && Date.parse(item.date) <= until)
    .sort((first, second) => Date.parse(second.date) - Date.parse(first.date));
}

const archiveUrl = number => number === 1 ? '/updates/' : `/updates/page/${number}/`;

export function updateArchivePages(snapshot, now = new Date()) {
  const items = visibleUpdates(snapshot, now.getTime());
  const pageSize = 12;
  const count = Math.max(1, Math.ceil(items.length / pageSize));
  return Array.from({ length: count }, (_, index) => ({
    generatedAt: snapshot.generatedAt, items: items.slice(index * pageSize, (index + 1) * pageSize),
    number: index + 1, count, total: items.length, url: archiveUrl(index + 1),
  }));
}

function archiveNavigation(base, { number, count }) {
  if (count <= 1) return '';
  const pages = [...new Set([1, number - 1, number, number + 1, count])].filter(page => page >= 1 && page <= count);
  const adjacent = (page, label, arrow) => `<a href="${base}${archiveUrl(page)}" aria-label="${label}">${arrow}</a>`;
  return `<nav class="pagination" aria-label="업데이트 아카이브 페이지 이동">
    ${number > 1 ? adjacent(number - 1, '이전 페이지', '&larr;') : ''}
    ${pages.map((page, index) => `${index && page - pages[index - 1] > 1 ? '<span aria-hidden="true">&hellip;</span>' : ''}<a href="${base}${archiveUrl(page)}"${page === number ? ' aria-current="page"' : ''}>${page}</a>`).join('')}
    ${number < count ? adjacent(number + 1, '다음 페이지', '&rarr;') : ''}
  </nav>`;
}

export function updatesSection(snapshot = { items: [] }, now = new Date(), { archive = false, base = '' } = {}) {
  const statuses = { Launched: '정식 출시', 'In preview': '미리보기', 'In development': '개발 중', Retirements: '지원 종료' };
  const categories = { Databases: '데이터베이스', Compute: '컴퓨팅', Networking: '네트워크', 'AI + machine learning': 'AI·머신러닝', 'Regions & Datacenters': '리전·데이터센터', DevOps: '개발·운영', Storage: '스토리지' };
  const until = now.getTime();
  const items = archive ? snapshot.items : visibleUpdates(snapshot, until, until - 7 * 24 * 60 * 60 * 1000);
  const checkedAt = snapshot.generatedAt && Number.isFinite(Date.parse(snapshot.generatedAt)) ? new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(snapshot.generatedAt)) : '';
  const renderList = entries => `<div class="updates-list">${entries.map(item => `<article class="update-item"><div class="update-meta"><time datetime="${escape(item.date)}">${escape(item.date.slice(0, 10).replaceAll('-', '.'))}</time>${item.status ? `<span class="update-status${item.status === 'In preview' ? ' preview' : ''}">${escape(statuses[item.status] ?? item.status)}</span>` : ''}</div>
      <div class="update-body"><span class="update-category">${escape(categories[item.category] ?? item.category ?? 'Azure')}</span><h3><a href="${escape(item.link)}" target="_blank" rel="noopener noreferrer" title="원문을 새 탭에서 열기">${escape(item.titleKo.replace(/^(?:일반 제공|정식 출시|공개 미리 보기|공개 미리보기|퍼블릭 프리뷰|공개 프리뷰)\s*[:：]\s*/, ''))}<span class="update-arrow" aria-hidden="true">&nearr;</span></a></h3>${item.summaryKo ? `<p class="update-excerpt">${escape(item.summaryKo)}</p>` : ''}</div></article>`).join('')}</div>`;
  let content = items.length ? renderList(items) : '<p class="empty-results">최근 7일간 수집된 한국어 업데이트가 없습니다.</p>';
  if (archive) {
    const formatMonth = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long' });
    const months = Map.groupBy(items, item => formatMonth.format(new Date(item.date)));
    content = [...months].map(([month, entries]) => `<section class="updates-month"><h2>${escape(month)}</h2>${renderList(entries)}</section>`).join('') || '<p class="empty-results">아직 보관된 한국어 업데이트가 없습니다.</p>';
  }
  const officialLink = '<a href="https://azure.microsoft.com/updates/" target="_blank" rel="noopener noreferrer" title="새 탭에서 열기">Azure 원문 &nearr;</a>';
  return `<section class="feature-updates${archive ? ' updates-archive' : ''}" aria-labelledby="feature-updates">
    ${archive ? `<a class="back" href="${base}/#feature-updates">&larr; 최근 업데이트</a><h1 id="feature-updates">신규 기능 업데이트 아카이브</h1>` : `<div class="section-heading"><h2 id="feature-updates">신규 기능 업데이트</h2><div class="updates-links"><a href="${base}/updates/">아카이브 보기 &rarr;</a>${officialLink}</div></div>`}
    <p class="updates-checked">${archive ? `전체 ${snapshot.total}건${snapshot.count > 1 ? ` · ${snapshot.number} / ${snapshot.count} 페이지` : ''}` : '최근 7일'}${checkedAt ? ` · 마지막 수집 <time datetime="${escape(snapshot.generatedAt)}">${escape(checkedAt)} KST</time>` : ''}</p>
    ${content}
    ${archive ? archiveNavigation(base, snapshot) : ''}
    <p class="updates-note">자동 번역 · 정확한 내용은 원문을 확인하세요.</p></section>`;
}