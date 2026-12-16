import { parseFragment, serialize, defaultTreeAdapter as tree } from 'parse5';

const siteOrigin = 'https://microsoft.github.io';
const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, character => escapes[character]);
export const listed = value => [...new Set((Array.isArray(value) ? value : value ? [value] : []).map(String))];
export const anchor = value => String(value).trim().replace(/\s+/g, '-');
export const absoluteImage = (blog, image) => !image ? '' : /^https?:\/\//i.test(image) ? image : `${blog.baseurl}/${String(image).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
export const canonical = (blog, url) => `${siteOrigin}${blog.baseurl}${url}`;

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
        if (node.tagName === 'h2' || node.tagName === 'h3') headings.push({ id, label });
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

export function layout({ blog, production, title, url, description, image, article, diagrams }, body) {
  const base = blog.baseurl;
  const name = escape(blog.name);
  const pageTitle = title && title !== blog.name ? `${escape(title)} | ${name}` : name;
  const measurement = /^G-[A-Z0-9]+$/.test(blog.google_analytics ?? '') ? blog.google_analytics : '';
  const tracking = production && measurement ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${measurement}"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(measurement)});</script>` : '';
  const shareImage = image ? (/^https?:\/\//i.test(image) ? image : `${siteOrigin}${image}`) : canonical(blog, '/assets/images/logo.png');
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
  <link rel="icon" type="image/png" href="${base}/assets/images/logo.png"><link rel="alternate" type="application/rss+xml" href="${base}/feed.xml" title="${name}">
  <link rel="stylesheet" href="${base}/blog-assets/site.css">
  ${tracking}
  ${diagrams ? `<script type="module" src="${base}/blog-assets/diagrams.js"></script>` : ''}
</head>
<body>
  <a class="skip-link" href="#main">본문으로 건너뛰기</a>
  <header class="site-header"><div class="shell header-inner">
    <a class="brand" href="${base}/"><img src="${base}/assets/images/logo.png" width="30" height="30" alt=""><span>${name}</span></a>
    <nav aria-label="주 메뉴"><a href="${base}/#featured">추천 글</a><a href="${base}/#latest">최신 글</a><a href="${base}/#filters">제품·태그</a><a href="${base}/search.html" aria-label="검색" title="검색"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></a></nav>
  </div></header>
  <main id="main" class="shell">${body}</main>
  <footer class="site-footer"><div class="shell"><span>${name}</span><nav aria-label="하단 메뉴"><a href="${base}/about">소개</a><a href="${base}/feed.xml">RSS</a><a href="https://github.com/microsoft/azurekorea">GitHub</a></nav></div></footer>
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

export function card(blog, post) {
  const image = absoluteImage(blog, post.image);
  return `<article class="post-card">
    ${image ? `<a class="post-image" href="${blog.baseurl}${post.url}" tabindex="-1" aria-hidden="true"><img src="${escape(image)}" alt="" loading="lazy" decoding="async" width="224" height="126"></a>` : ''}
    <div class="card-body"><div class="card-topics">${tagLinks(blog, (post.products ?? []).slice(0, 1), 'products')}${tagLinks(blog, post.tags.filter(tag => !(post.products ?? []).some(product => product.toLowerCase() === tag.toLowerCase())).slice(0, 2), 'tags')}</div><h3><a href="${blog.baseurl}${post.url}">${escape(post.title)}</a></h3>
    <p>${escape(post.summary)}</p>${postMeta(blog, post)}</div></article>`;
}

export function updatesSection(snapshot = { items: [] }, now = new Date()) {
  const statuses = { Launched: '정식 출시', 'In preview': '미리보기', 'In development': '개발 중', Retirements: '지원 종료' };
  const categories = { Databases: '데이터베이스', Compute: '컴퓨팅', Networking: '네트워크', 'AI + machine learning': 'AI·머신러닝', 'Regions & Datacenters': '리전·데이터센터', DevOps: '개발·운영', Storage: '스토리지' };
  const cutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const items = snapshot.items.filter(item => item.translated && /^https:\/\/(?:azure\.microsoft\.com|learn\.microsoft\.com|www\.microsoft\.com)\//.test(item.link) && Date.parse(item.date) >= cutoff && Date.parse(item.date) <= now.getTime())
    .sort((first, second) => Date.parse(second.date) - Date.parse(first.date));
  const checkedAt = snapshot.generatedAt && Number.isFinite(Date.parse(snapshot.generatedAt)) ? new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(snapshot.generatedAt)) : '';
  return `<section class="feature-updates" aria-labelledby="feature-updates"><div class="section-heading"><h2 id="feature-updates">신규 기능 업데이트</h2><a href="https://azure.microsoft.com/updates/" target="_blank" rel="noopener noreferrer" title="새 탭에서 열기">Azure 업데이트 &nearr;</a></div>
    <p class="updates-checked">최근 7일${checkedAt ? ` · 마지막 수집 <time datetime="${escape(snapshot.generatedAt)}">${escape(checkedAt)} KST</time>` : ''}</p>
    <div class="updates-list">${items.map(item => `<article class="update-item"><div class="update-meta"><time datetime="${escape(item.date)}">${escape(item.date.slice(0, 10).replaceAll('-', '.'))}</time>${item.status ? `<span class="update-status${item.status === 'In preview' ? ' preview' : ''}">${escape(statuses[item.status] ?? item.status)}</span>` : ''}</div>
      <div class="update-body"><span class="update-category">${escape(categories[item.category] ?? item.category ?? 'Azure')}</span><h3><a href="${escape(item.link)}" target="_blank" rel="noopener noreferrer" title="원문을 새 탭에서 열기">${escape(item.titleKo.replace(/^(?:일반 제공|정식 출시|공개 미리 보기|공개 미리보기|퍼블릭 프리뷰|공개 프리뷰)\s*[:：]\s*/, ''))}<span class="update-arrow" aria-hidden="true">&nearr;</span></a></h3>${item.summaryKo ? `<p class="update-excerpt">${escape(item.summaryKo)}</p>` : ''}</div></article>`).join('') || '<p class="empty-results">최근 7일간 수집된 한국어 업데이트가 없습니다.</p>'}</div>
    <p class="updates-note">자동 번역 · 정확한 내용은 원문을 확인하세요.</p></section>`;
}