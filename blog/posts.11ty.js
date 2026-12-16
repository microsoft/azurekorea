import { readFileSync } from 'node:fs';
import { absoluteImage, escape, layout, postMeta, tagLinks } from './views.mjs';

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
    const toc = post.toc && post.headings.length ? `<nav class="toc" aria-label="목차">
      <strong>목차</strong><ul>${post.headings.map(heading => `<li><a href="#${encodeURIComponent(heading.id)}">${escape(heading.label)}</a></li>`).join('')}</ul></nav>` : '';
    return layout({ blog, production, title: post.title, description: post.summary, url: post.url,
      image: absoluteImage(blog, post.image), article: true, diagrams: post.diagrams }, `
      <article class="article">
        <header class="article-header">
          <a class="back" href="${blog.baseurl}/">&larr; 블로그 홈</a>
          ${tagLinks(blog, post.products, 'products')}
          <h1>${escape(post.title)}</h1>
          <div class="article-meta">${postMeta(blog, post, true)}
            <div class="article-share" role="group" aria-label="글 공유" hidden>
              <button type="button" data-share title="글 공유">${shareIcon}<span>공유</span></button>
              <button type="button" data-copy-link title="글 링크 복사">${copyIcon}<span>링크 복사</span></button>
              <span class="share-status" role="status" aria-live="polite"></span>
              <input type="url" readonly hidden aria-label="공유할 글 주소">
            </div>
          </div>
        </header>
        <script type="module" src="${blog.baseurl}/blog-assets/share.js"></script>
        ${toc}
        <div class="prose">${post.html}</div>
        ${tagLinks(blog, post.tags, 'tags')}
        <nav class="neighbors" aria-label="인접한 글">${neighbors.map(([neighbor, label]) => neighbor ?
          `<a href="${blog.baseurl}${neighbor.url}"><small>${label}</small>${escape(neighbor.title)}</a>` : '').join('')}</nav>
      </article>`);
  }
}