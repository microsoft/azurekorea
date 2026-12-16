import { card, escape, layout, updatesSection } from './views.mjs';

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
    const picks = (featured.length ? featured : posts).slice(0, 3);
    const pages = [...new Set([1, ...Array.from({ length: 5 }, (_, index) => number - 2 + index).filter(page => page > 0 && page <= count), count])];
    return layout({ blog, production, title, url }, `
      <div class="page-heading"><p class="eyebrow">MICROSOFT KOREA</p><h1>${escape(category ?? blog.name)}</h1>
      ${home ? `<p>${escape(blog.description)}</p>` : ''}
      <div class="category-nav" aria-label="글 분류"><a href="${blog.baseurl}/"${!category ? ' aria-current="page"' : ''}>전체</a>${categories.map(value => `<a href="${blog.baseurl}/category/${value.toLowerCase()}/"${value === category ? ' aria-current="page"' : ''}>${value}</a>`).join('')}</div></div>
      ${home ? `<section class="featured" aria-labelledby="featured"><div class="section-heading"><h2 id="featured">추천 글</h2></div><div class="featured-grid">${picks.map(post => card(blog, post)).join('')}</div></section>` : ''}
      <section aria-labelledby="latest"><div class="section-heading"><h2 id="latest">${category ? `${category} 글` : '최신 글'}</h2>${number > 1 ? `<span>${number} / ${count}</span>` : ''}</div>
      <div class="post-list">${items.map(post => card(blog, post)).join('') || '<p>게시된 글이 없습니다.</p>'}</div></section>
      ${count > 1 ? `<nav class="pagination" aria-label="페이지 이동">${number > 1 ? `<a href="${blog.baseurl}${link(number - 1)}" aria-label="이전 페이지">&larr;</a>` : ''}${pages.map((page, index) => `${index && page - pages[index - 1] > 1 ? '<span>…</span>' : ''}<a href="${blog.baseurl}${link(page)}"${page === number ? ' aria-current="page"' : ''}>${page}</a>`).join('')}${number < count ? `<a href="${blog.baseurl}${link(number + 1)}" aria-label="다음 페이지">&rarr;</a>` : ''}</nav>` : ''}${!category ? updatesSection(featureUpdates) : ''}`);
  }
}