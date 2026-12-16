import { card, escape, layout, updatesSection } from './views.mjs';
import { groupFacets, productFacets, tagSuggestions } from './static/catalog.js';

const pageSize = 6;
const categories = ['Solution', 'Trend', 'Update'];

export function listings(posts) {
  return [null, ...categories].flatMap(category => {
    const items = category ? posts.filter(post => post.categories.some(value => value.toLowerCase() === category.toLowerCase())) : posts;
    const count = Math.max(1, Math.ceil(items.length / pageSize));
    const root = category ? `/category/${category.toLowerCase()}/` : '/';
    const link = number => number === 1 ? root : `${root}page/${number}/`;
    return Array.from({ length: count }, (_, index) => ({ category, items: items.slice(index * pageSize, (index + 1) * pageSize), count, number: index + 1, link, url: link(index + 1) }));
  });
}

export default class {
  data() {
    return { pagination: { data: 'blogContent.listings', size: 1, alias: 'listing' },
      permalink: ({ listing }) => `${listing.url.slice(1)}index.html` };
  }

  render({ blog, blogContent: { posts }, featureUpdates, listing, production }) {
    const { category, number, items, count, link, url } = listing;
    const home = !category && number === 1;
    const title = category ?? (home ? blog.name : `최신 글 ${number}페이지`);
    const featured = posts.filter(post => post.featured);
    const picks = featured.length ? featured : posts.slice(0, 6);
    const pages = [...new Set([1, ...Array.from({ length: 5 }, (_, index) => number - 2 + index).filter(page => page > 0 && page <= count), count])];
    const options = groups => groups.map(({ value, count }) => `<option value="${escape(value)}">${escape(value)} (${count})</option>`).join('');
    const suggestions = tagSuggestions(posts);
    const tagButtons = groups => groups.map(({ value, count }) => `<button type="button" class="filter-tag" data-tag="${escape(value)}" aria-pressed="false">${escape(value)} <span aria-hidden="true">${count}</span></button>`).join('');
    return layout({ blog, production, title, url }, `
      <div class="page-heading"><p class="eyebrow">MICROSOFT KOREA</p><h1>${escape(category ?? blog.name)}</h1>
      ${home ? `<p>${escape(blog.description)}</p>` : ''}
      </div>
      <section class="featured" aria-labelledby="featured" aria-roledescription="캐러셀"><div class="section-heading"><h2 id="featured">추천 글</h2>
        <div class="featured-controls" hidden><span class="featured-position" aria-live="polite" aria-atomic="true"></span><button type="button" class="featured-prev" aria-label="이전 추천 글" title="이전 추천 글" aria-controls="featured-track">&larr;</button><button type="button" class="featured-next" aria-label="다음 추천 글" title="다음 추천 글" aria-controls="featured-track">&rarr;</button></div></div>
        <div class="featured-grid" id="featured-track" tabindex="0" role="region" aria-label="추천 글 목록">${picks.map(post => card(blog, post)).join('')}</div></section>
      <form id="filters" class="browse-filters" action="${blog.baseurl}/" data-index="${blog.baseurl}/browse-index.json" aria-label="글 필터">
        <label for="group-filter">카테고리<select id="group-filter" name="group" aria-controls="browse-results"><option value="">전체 카테고리</option>${options(groupFacets(posts))}</select></label>
        <label for="product-filter">제품<select id="product-filter" name="product" aria-controls="browse-results"><option value="">전체 제품</option>${options(productFacets(posts))}</select></label>
        <button type="reset">초기화</button>
        <input type="hidden" id="tag-filter" name="tag" value="">
        <fieldset class="suggested-tags"><legend>추천 태그</legend><div id="suggested-tags" class="tag-suggestions"><button type="button" class="filter-tag" data-tag="" aria-pressed="true">전체 태그</button>${tagButtons(suggestions.slice(0, 12))}</div>
        <details id="more-tags"${suggestions.length <= 12 ? ' hidden' : ''}><summary>태그 더 보기</summary><div id="other-tags" class="tag-suggestions">${tagButtons(suggestions.slice(12))}</div></details></fieldset>
      </form>
      <noscript><p><a href="${blog.baseurl}/categories.html">제품별 글</a> · <a href="${blog.baseurl}/tags">태그별 글</a></p></noscript>
      <p class="browse-status" id="browse-status" role="status" aria-live="polite">${category ? `${escape(category)} · ` : ''}전체 ${category ? posts.filter(post => post.categories.some(value => value.toLowerCase() === category.toLowerCase())).length : posts.length}편</p>
      <div id="browse-results">
      <section aria-labelledby="latest"><div class="section-heading"><h2 id="latest" tabindex="-1">최신 글</h2><span id="page-status">${number > 1 ? `${number} / ${count}` : ''}</span></div>
      <div class="post-list">${items.map(post => card(blog, post)).join('') || '<p>게시된 글이 없습니다.</p>'}</div></section>
      <nav class="pagination" aria-label="페이지 이동"${count <= 1 ? ' hidden' : ''}>${number > 1 ? `<a href="${blog.baseurl}${link(number - 1)}" aria-label="이전 페이지">&larr;</a>` : ''}${pages.map((page, index) => `${index && page - pages[index - 1] > 1 ? '<span>…</span>' : ''}<a href="${blog.baseurl}${link(page)}"${page === number ? ' aria-current="page"' : ''}>${page}</a>`).join('')}${number < count ? `<a href="${blog.baseurl}${link(number + 1)}" aria-label="다음 페이지">&rarr;</a>` : ''}</nav>
      </div>${!category ? updatesSection(featureUpdates) : ''}<script type="module" src="${blog.baseurl}/blog-assets/browse.js"></script>`);
  }
}