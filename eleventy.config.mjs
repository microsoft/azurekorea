import { readFileSync, readdirSync } from 'node:fs';
import { load } from 'js-yaml';
import MarkdownIt from 'markdown-it';
import { prepareArticle, listed, updateArchivePages } from './blog/views.mjs';
import { listings } from './blog/listings.11ty.js';
import { productsFor } from './blog/static/catalog.js';

const markdown = new MarkdownIt({ html: true, linkify: true });

function updateSnapshot(name, fallback) {
  try { return JSON.parse(readFileSync(`updates/${name}.json`, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return fallback();
  }
}

export default function (eleventy) {
  const site = load(readFileSync('blog/site.yml', 'utf8'));
  eleventy.addGlobalData('blog', site);
  const latestUpdates = () => updateSnapshot('latest', () => ({ items: [] }));
  eleventy.addGlobalData('featureUpdates', latestUpdates);
  eleventy.addGlobalData('featureArchivePages', () => updateArchivePages(updateSnapshot('all', latestUpdates)));
  eleventy.addGlobalData('blogContent', () => {
    const posts = readdirSync('_posts').flatMap(name => {
      const match = /^(\d{4}-\d{2}-\d{2})-(.+)\.(?:md|markdown)$/i.exec(name);
      if (!match) return [];
      const [, date, filename] = match;
      const slug = filename.replace(/[\[\]]/g, '').replace(/[\s-]+/g, '-').replace(/^-|-$/g, '');
      const source = readFileSync(`_posts/${name}`, 'utf8').replace(/^\uFEFF/, '');
      const front = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
      let metadata;
      try {
        metadata = front ? load(front[1]) : {};
      } catch (error) {
        throw new Error(`Invalid front matter in ${name}: ${error.message}`, { cause: error });
      }
      if (metadata?.published === false) return [];
      const body = source.slice(front?.[0].length ?? 0);
      const article = prepareArticle(markdown.render(body), site.baseurl);
      return [{ ...metadata, ...article, date, slug,
        categories: listed(metadata?.categories ?? metadata?.category), tags: listed(metadata?.tags ?? metadata?.tag) }];
    }).sort((first, second) => second.date.localeCompare(first.date) || second.slug.localeCompare(first.slug));
    const seen = new Set();
    for (const post of posts) {
      if (seen.has(post.slug)) post.slug = `${post.slug}-${post.date}`;
      seen.add(post.slug);
      post.url = `/${encodeURIComponent(post.slug)}/`;
      post.products = productsFor(post);
    }
    return { posts, listings: listings(posts) };
  });
  eleventy.addGlobalData('production', process.env.NODE_ENV === 'production');
  eleventy.addPassthroughCopy('assets/images');
  eleventy.addPassthroughCopy('favicon.ico');
  eleventy.addPassthroughCopy({ 'blog/static': 'blog-assets' });
  eleventy.addWatchTarget('_posts/');
  eleventy.addWatchTarget('blog/site.yml');
  eleventy.addWatchTarget('updates/');
  return { dir: { input: 'blog', output: '_preview' }, pathPrefix: site.baseurl, templateFormats: ['11ty.js'] };
}