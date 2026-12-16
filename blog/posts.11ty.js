import { readFileSync } from 'node:fs';
import { absoluteImage, blogAsset, escape, layout, postMeta, tagLinks } from './views.mjs';

const shareIcon = readFileSync(new URL('../node_modules/lucide-static/icons/share-2.svg', import.meta.url), 'utf8').replace('<svg', '<svg aria-hidden="true"');
const copyIcon = readFileSync(new URL('../node_modules/lucide-static/icons/copy.svg', import.meta.url), 'utf8').replace('<svg', '<svg aria-hidden="true"');

export default class {
  data() {
    return {
      pagination: { data: 'blogContent.posts', size: 1, alias: 'post' },
      permalink: ({ post }) => `${post.slug}/index.html`,
    };
  }

  render({ blog, post, blogContent: { posts }, production }) {
    const index = posts.indexOf(post);
    const neighbors = [[posts[index + 1], '이전 글'], [posts[index - 1], '다음 글']];
    const mainHeadings = post.headings.filter(heading => heading.level !== 3);
    const outline = mainHeadings.length ? mainHeadings : post.headings;
    const hasToc = post.toc !== false && outline.length > 0;
    const toc = hasToc ? `<aside class="article-sidebar"><details class="article-toc" data-article-toc open><summary>이 글의 목차</summary><nav aria-label="이 글의 목차"><ul>${outline.map(heading => `<li data-level="${heading.level ?? 2}"><a href="#${encodeURIComponent(heading.id)}" title="${escape(heading.label)}">${escape(heading.label)}</a></li>`).join('')}</ul></nav></details></aside>` : '';
    const cover = absoluteImage(blog, post.image);
    return layout({ blog, production, title: post.title, description: post.summary, url: post.url,
      image: absoluteImage(blog, post.image), article: true, diagrams: post.diagrams }, `
      <article class="article">
        <header class="article-header">
          <div class="shell"><div class="article-intro"><a class="back" href="${blog.baseurl}/">&larr; 블로그 홈</a>
          ${tagLinks(blog, post.products, 'products')}
          <h1>${escape(post.title)}</h1>
          ${post.description ? `<p class="article-deck">${escape(post.description)}</p>` : ''}
          <div class="article-meta">${postMeta(blog, post, true)}
            <div class="article-share" role="group" aria-label="글 공유" hidden>
              <button type="button" data-share aria-label="글 공유" title="글 공유">${shareIcon}</button>
              <button type="button" data-copy-link aria-label="글 링크 복사" title="글 링크 복사">${copyIcon}</button>
              <span class="share-status" role="status" aria-live="polite"></span>
              <input type="url" readonly hidden aria-label="공유할 글 주소">
            </div>
          </div>
          </div></div>
        </header>
        <div class="shell article-content${hasToc ? '' : ' article-content-wide'}">
        ${toc}
        <div class="article-reading">
        ${cover ? `<figure class="article-cover"><img src="${escape(cover)}" width="1200" height="675" alt="${escape(post.image_alt || '')}" fetchpriority="high" decoding="async"></figure>` : ''}
        <div class="prose">${post.html}</div>
        ${tagLinks(blog, post.tags, 'tags')}
        <nav class="neighbors" aria-label="인접한 글">${neighbors.map(([neighbor, label]) => neighbor ?
          `<a href="${blog.baseurl}${neighbor.url}"><small>${label}</small>${escape(neighbor.title)}</a>` : '').join('')}</nav>
        </div></div>
      </article><script type="module" src="${blogAsset(blog, 'share.js', production)}"></script>${hasToc ? `<script type="module" src="${blogAsset(blog, 'article.js', production)}"></script>` : ''}`);
  }
}