import { facets, groupFacets, groupsFor, tagKey, tagSuggestions } from './catalog.js';

const panel = document.querySelector('[data-search-panel]');
const form = panel.querySelector('.search-form');
const { q: input, group, product, tag } = form.elements;
const status = panel.querySelector('.search-status');
const results = panel.querySelector('.search-results');
const output = panel.querySelector('.search-output');
const more = panel.querySelector('.search-more');
const dialog = panel.closest('dialog');
const tagSection = panel.querySelector('.search-tags');
const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ko');
const batchSize = 10;
let index;
let posts;
let matches = [];
let visibleCount = 0;
let revision = 0;

function loadIndex() {
  index ??= fetch(new URL('../search-index.json', import.meta.url)).then(response => {
    if (!response.ok) throw new Error(`Search index: ${response.status}`);
    return response.json();
  }).catch(error => { index = undefined; throw error; });
  return index;
}

function fillOptions(control, values, selected) {
  for (const { value, count } of values) control.add(new Option(`${value} (${count})`, value));
  control.value = values.find(({ value }) => tagKey(value) === tagKey(selected))?.value ?? '';
  control.disabled = false;
}

function showTags(data) {
  const suggestions = tagSuggestions(data.filter(post => !group.value || groupsFor(post).includes(group.value)));
  const primary = tagSection.querySelector('[data-search-tags]');
  const extra = tagSection.querySelector('[data-search-tags-more]');
  primary.replaceChildren();
  extra.replaceChildren();
  for (const [position, { value }] of suggestions.entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-tag';
    button.dataset.searchTag = value;
    button.setAttribute('aria-pressed', 'false');
    button.textContent = value;
    (position < 8 ? primary : extra).append(button);
  }
  const disclosure = extra.closest('details');
  disclosure.hidden = !extra.children.length;
  disclosure.open = false;
  tagSection.hidden = !suggestions.length;
}

function appendResults() {
  const batch = matches.slice(visibleCount, visibleCount + batchSize);
  for (const { post } of batch) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = post.url;
    link.textContent = post.title;
    const metadata = document.createElement('div');
    metadata.className = 'search-result-meta';
    metadata.textContent = [post.date, ...new Set([...post.products, ...post.tags].slice(0, 3))].join(' · ');
    const excerpt = document.createElement('p');
    excerpt.textContent = post.summary;
    item.append(link, metadata, excerpt);
    results.append(item);
  }
  const firstNew = results.children[visibleCount];
  visibleCount += batch.length;
  more.hidden = visibleCount >= matches.length;
  return firstNew;
}

async function search() {
  const current = ++revision;
  if (!posts) {
    status.textContent = '검색 데이터를 불러오는 중…';
    try {
      const data = await loadIndex();
      if (current !== revision) return;
      posts = data.map(post => ({ post, title: normalize(post.title),
        topics: normalize([...post.products, ...post.tags, ...post.categories].join(' ')),
        body: normalize(`${post.summary} ${post.searchText}`) }));
      const params = dialog ? new URLSearchParams() : new URLSearchParams(location.search);
      if (dialog) {
        fillOptions(group, groupFacets(data), '');
        showTags(data);
      } else {
        fillOptions(product, facets(data, 'products'), params.get('product'));
        fillOptions(tag, facets(data, 'tags'), params.get('tag'));
      }
    } catch {
      if (current === revision) status.textContent = '검색 데이터를 가져오지 못했습니다. 다시 검색해 주세요.';
      return;
    }
  }
  const terms = normalize(input.value).trim().split(/\s+/).filter(Boolean);
  const selectedTag = tagKey(tag.value);
  if (tagSection) for (const button of tagSection.querySelectorAll('[data-search-tag]')) {
    button.setAttribute('aria-pressed', String(tagKey(button.dataset.searchTag) === selectedTag));
  }
  const hasCriteria = Boolean(terms.length || group?.value || product?.value || selectedTag);
  if (dialog && !hasCriteria) {
    matches = [];
    visibleCount = 0;
    results.replaceChildren();
    status.textContent = '';
    more.hidden = true;
    return;
  }
  if (!dialog) {
    const params = new URLSearchParams();
    for (const control of [input, product, tag]) if (control.value.trim()) params.set(control.name, control.value.trim());
    history.replaceState(null, '', params.size ? `?${params}` : location.pathname);
  }
  matches = posts.filter(({ post }) => (!group?.value || groupsFor(post).includes(group.value)) &&
    (!product?.value || post.products.includes(product.value)) &&
    (!selectedTag || post.tags.some(value => tagKey(value) === selectedTag))).map(({ post, title, topics, body }) => {
    const scores = terms.map(term => title.includes(term) ? 5 : topics.includes(term) ? 3 : body.includes(term) ? 1 : 0);
    return { post, score: scores.includes(0) ? -1 : scores.reduce((total, score) => total + score, 0) };
  }).filter(({ score }) => score >= 0).sort((first, second) => second.score - first.score);
  results.replaceChildren();
  visibleCount = 0;
  status.textContent = matches.length ? `${hasCriteria ? '검색 결과' : '최신 글'} · ${matches.length}개 글` : '검색 결과가 없습니다.';
  appendResults();
}

form.addEventListener('submit', event => { event.preventDefault(); search(); });
form.addEventListener('change', event => {
  if (!event.target.matches('select')) return;
  if (event.target === group) {
    tag.value = '';
    showTags(posts.map(({ post }) => post));
  }
  if (dialog) output.scrollTop = 0;
  search();
});
form.addEventListener('reset', event => {
  event.preventDefault();
  const regroup = Boolean(group?.value);
  input.value = tag.value = '';
  if (group) group.value = '';
  if (product) product.value = '';
  if (regroup && posts) showTags(posts.map(({ post }) => post));
  if (dialog) output.scrollTop = 0;
  search();
  input.focus();
});
function searchFromInput() {
  if (dialog) output.scrollTop = 0;
  search();
}
input.addEventListener('input', event => { if (!event.isComposing) searchFromInput(); });
input.addEventListener('compositionend', searchFromInput);
tagSection?.addEventListener('click', event => {
  const button = event.target.closest('[data-search-tag]');
  if (!button) return;
  tag.value = tagKey(tag.value) === tagKey(button.dataset.searchTag) ? '' : button.dataset.searchTag;
  search();
});
more.addEventListener('click', () => appendResults()?.querySelector('a')?.focus());

if (dialog) {
  const trigger = document.querySelector('[data-search-open]');
  function openSearch() {
    if (!dialog.open) {
      dialog.showModal();
      search();
    }
    input.focus();
  }

  if (typeof dialog.showModal === 'function') {
    trigger.setAttribute('aria-keyshortcuts', 'Control+K Meta+K');
    const shortcut = trigger.querySelector('.search-shortcut');
    const platform = navigator.userAgentData?.platform || navigator.platform;
    const shortcutLabel = /^mac/i.test(platform) ? '\u2318K' : 'Ctrl+K';
    trigger.title = `\uAC80\uC0C9 (${shortcutLabel})`;
    if (shortcut) {
      shortcut.textContent = shortcutLabel;
      shortcut.hidden = false;
    }
    document.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
        event.ctrlKey === event.metaKey || event.key.toLowerCase() !== 'k') return;
      const target = event.target;
      if (!dialog.open && target instanceof HTMLElement &&
        (target.isContentEditable || target.matches('input, textarea, select'))) return;
      event.preventDefault();
      if (!event.repeat) openSearch();
    });
  }
  trigger.addEventListener('click', event => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !dialog.showModal) return;
    event.preventDefault();
    openSearch();
  });
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => trigger.focus());
} else {
  input.value = new URLSearchParams(location.search).get('q') ?? '';
  search();
}