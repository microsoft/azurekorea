import { anchor, canonical, card, escape, layout } from './views.mjs';

const routes = ['/categories.html', '/tags', '/tags.html', '/about', '/about.html', '/404.html', '/search.html', '/feed.xml', '/sitemap.xml', '/robots.txt', '/search-index.json', '/browse-index.json', '/SECURITY/', '/page2/'];

function grouped(blog, posts, field) {
  const groups = new Map();
  for (const post of posts) {
    for (const value of post[field]) {
      if (!groups.has(value)) groups.set(value, []);
      groups.get(value).push(post);
    }
  }
  const entries = [...groups].sort(([first], [second]) => first.localeCompare(second, 'ko'));
  return `<ul class="tags">${entries.map(([value, items]) => `<li><a href="#${encodeURIComponent(anchor(value))}">${escape(value)} (${items.length})</a></li>`).join('')}</ul>` +
    entries.map(([value, items]) => `<section id="${escape(anchor(value))}"><h2>${escape(value)}</h2><ul class="entry-list">${items.map(post =>
      `<li><a href="${blog.baseurl}${post.url}">${escape(post.title)}</a></li>`).join('')}</ul></section>`).join('');
}

export default class {
  data() {
    return { routes, pagination: { data: 'routes', size: 1, alias: 'route' },
      permalink: ({ route }) => route.endsWith('/') ? `${route.slice(1)}index.html` :
        `${route.slice(1)}${route.includes('.') ? '' : '/index.html'}` };
  }

  render({ blog, blogContent: { posts, listings }, production, route }) {
    const base = blog.baseurl;
    const xml = '<?xml version="1.0" encoding="UTF-8"?>';
    const link = url => escape(canonical(blog, url));
    const latest = posts.slice(0, 20);
    switch (route) {
      case '/browse-index.json':
        return JSON.stringify(posts.map(post => ({ products: post.products, tags: post.tags, featured: Boolean(post.featured), card: card(blog, post) })));
      case '/search-index.json':
        return JSON.stringify(posts.map(({ title, url, summary, date, tags, categories, products, searchText }) =>
          ({ title, url: `${base}${url}`, summary: summary.slice(0, 170), date, terms: [...products, ...tags, ...categories].join(' '), searchText })));
      case '/robots.txt':
        return `User-agent: *\nAllow: /\nSitemap: ${canonical(blog, '/sitemap.xml')}\n`;
      case '/sitemap.xml':
        return `${xml}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[...posts, ...listings, ...['/categories.html', '/tags', '/about', '/SECURITY/'].map(url => ({ url }))]
          .map(({ url, date }) => `<url><loc>${link(url)}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`).join('')}</urlset>`;
      case '/feed.xml':
        return `${xml}<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${escape(blog.name)}</title><link>${link('/')}</link><description>${escape(blog.description)}</description><language>ko</language><atom:link href="${link(route)}" rel="self" type="application/rss+xml"/>${latest.map(post =>
          `<item><title>${escape(post.title)}</title><link>${link(post.url)}</link><guid>${link(post.url)}</guid><description>${escape(post.summary)}</description><pubDate>${new Date(post.date).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`;
    }

    let title;
    let content;
    let url = route;
    if (route === '/categories.html' || route === '/tags' || route === '/tags.html') {
      const categories = route === '/categories.html';
      title = categories ? '제품별 글' : '태그별 글';
      if (!categories) url = '/tags';
      content = grouped(blog, posts, categories ? 'products' : 'tags');
    } else if (route === '/about' || route === '/about.html') {
      title = '블로그 소개';
      url = '/about';
      content = `<p>${escape(blog.description)}</p><p><a href="https://github.com/microsoft/azurekorea">GitHub 저장소</a> · <a href="${base}/feed.xml">RSS</a></p>`;
    } else if (route === '/SECURITY/') {
      title = '보안 정책';
      content = '<p><a href="https://github.com/microsoft/azurekorea/security/policy">보안 취약점 신고 안내</a></p>';
    } else if (route === '/page2/') {
      title = '최신 글 2페이지';
      url = '/page/2/';
      content = `<div class="post-list">${posts.slice(6, 12).map(post => card(blog, post)).join('')}</div><p><a href="${base}${url}">페이지 이동</a></p>`;
    } else if (route === '/search.html') {
      title = '글 검색';
      content = `<form class="search-form" role="search"><input name="q" type="search" aria-label="검색어" placeholder="검색어" required><button>검색</button></form>
        <p id="search-status" role="status"></p><ul id="search-results" class="entry-list"></ul>
        <noscript><p><a href="${base}/categories.html">제품별 글</a></p></noscript>
        <script type="module" src="${base}/blog-assets/search.js"></script>`;
    } else {
      title = '페이지를 찾을 수 없습니다';
      content = `<p><a href="${base}/">블로그 홈</a> · <a href="${base}/search.html">글 검색</a></p>`;
    }
    return layout({ blog, production, title, url }, `<section class="simple-page"><h1>${title}</h1>${content}</section>`);
  }
}