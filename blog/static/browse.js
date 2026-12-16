import { filterPosts, productFacets, tagKey, tagSuggestions } from './catalog.js';

const form = document.querySelector('#filters');
const group = form.elements.group;
const product = form.elements.product;
const tag = form.elements.tag;
const results = document.querySelector('#browse-results');
const status = document.querySelector('#browse-status');
const pagination = results.querySelector('.pagination');
const suggested = document.querySelector('#suggested-tags');
const otherTags = document.querySelector('#other-tags');
const pageSize = 6;
let catalog;
let revision = 0;

function selection() {
  const params = new URLSearchParams(location.search);
  return { group: params.get('group') ?? '', product: params.get('product') ?? '', tag: params.get('tag') ?? '', page: Math.max(1, Number.parseInt(params.get('page'), 10) || 1) };
}

function urlFor(state) {
  const url = new URL(form.action);
  if (state.group) url.searchParams.set('group', state.group);
  if (state.product) url.searchParams.set('product', state.product);
  if (state.tag) url.searchParams.set('tag', state.tag);
  if (state.page > 1) url.searchParams.set('page', state.page);
  return `${url.pathname}${url.search}`;
}

function options(select, groups, selected, label) {
  select.replaceChildren(new Option(label, ''));
  for (const { value, count } of groups) select.add(new Option(`${value} (${count})`, value));
  const match = [...select.options].find(option => tagKey(option.value) === tagKey(selected));
  if (selected && !match) select.add(new Option(`${selected} (0)`, selected));
  select.value = match?.value ?? selected;
}

function renderTags(posts, selected) {
  const suggestions = tagSuggestions(posts);
  const active = suggestions.find(item => tagKey(item.value) === tagKey(selected));
  if (selected && !suggestions.slice(0, 12).includes(active)) {
    if (active) suggestions.splice(suggestions.indexOf(active), 1);
    suggestions.unshift(active ?? { value: selected, count: 0 });
  }
  suggested.replaceChildren();
  otherTags.replaceChildren();
  for (const [index, item] of [{ value: '', count: null }, ...suggestions].entries()) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter-tag';
    button.dataset.tag = item.value;
    button.setAttribute('aria-pressed', String(tagKey(item.value) === tagKey(selected)));
    button.textContent = item.value || '전체 태그';
    if (item.count !== null) {
      const count = document.createElement('span');
      count.setAttribute('aria-hidden', 'true');
      count.textContent = item.count;
      button.append(' ', count);
    }
    (index <= 12 ? suggested : otherTags).append(button);
  }
  document.querySelector('#more-tags').hidden = suggestions.length <= 12;
}

async function render(state, push = false, focus = false) {
  const current = ++revision;
  results.setAttribute('aria-busy', 'true');
  status.textContent = '불러오는 중…';
  try {
    catalog ??= fetch(form.dataset.index).then(response => {
      if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
      return response.json();
    }).catch(error => { catalog = undefined; throw error; });
    const posts = await catalog;
    if (current !== revision) return;
    const scope = filterPosts(posts, { group: state.group, product: state.product });
    const matching = filterPosts(scope, { tag: state.tag });
    const count = Math.max(1, Math.ceil(matching.length / pageSize));
    state.page = Math.min(state.page, count);
    if (state.group && ![...group.options].some(option => option.value === state.group)) group.add(new Option(`${state.group} (0)`, state.group));
    group.value = state.group;
    options(product, productFacets(posts, state.group), state.product, '전체 제품');
    tag.value = state.tag;
    renderTags(scope, state.tag);
    results.querySelector('.post-list').innerHTML = matching.slice((state.page - 1) * pageSize, state.page * pageSize).map(post => post.card).join('') || '<p class="empty-results">조건에 맞는 글이 없습니다.</p>';
    document.querySelector('#page-status').textContent = count > 1 ? `${state.page} / ${count}` : '';
    status.textContent = `${[state.group, state.product, state.tag].filter(Boolean).join(' · ') || '전체'} · ${matching.length}편`;
    pagination.replaceChildren();
    const pages = [...new Set([1, ...Array.from({ length: 5 }, (_, index) => state.page - 2 + index).filter(page => page > 0 && page <= count), count])];
    function pageLink(number, label, name) {
      const link = document.createElement('a');
      link.href = urlFor({ ...state, page: number });
      link.dataset.page = number;
      link.textContent = label;
      if (name) link.setAttribute('aria-label', name);
      if (number === state.page && !name) link.setAttribute('aria-current', 'page');
      pagination.append(link);
    }
    if (state.page > 1) pageLink(state.page - 1, '←', '이전 페이지');
    pages.forEach((number, index) => {
      if (index && number - pages[index - 1] > 1) {
        const gap = document.createElement('span');
        gap.textContent = '…';
        pagination.append(gap);
      }
      pageLink(number, String(number));
    });
    if (state.page < count) pageLink(state.page + 1, '→', '다음 페이지');
    pagination.hidden = count <= 1;
    if (push) history.pushState(null, '', urlFor(state));
    if (focus) document.querySelector('#latest').focus();
  } catch (error) {
    if (current === revision) status.textContent = '글을 불러오지 못했습니다. 필터를 다시 선택해 주세요.';
    console.warn('Blog filters could not be loaded.', error);
  } finally {
    if (current === revision) results.removeAttribute('aria-busy');
  }
}

form.addEventListener('change', event => {
  if (event.target === group) product.value = '';
  tag.value = '';
  render({ group: group.value, product: product.value, tag: '', page: 1 }, true);
});
form.addEventListener('click', event => {
  const button = event.target.closest('button[data-tag]');
  if (!button) return;
  const selected = tagKey(button.dataset.tag) === tagKey(tag.value) ? '' : button.dataset.tag;
  render({ group: group.value, product: product.value, tag: selected, page: 1 }, true);
});
form.addEventListener('submit', event => {
  event.preventDefault();
  render({ group: group.value, product: product.value, tag: tag.value, page: 1 }, true);
});
form.addEventListener('reset', event => {
  event.preventDefault();
  render({ group: '', product: '', tag: '', page: 1 }, true);
});
pagination.addEventListener('click', event => {
  const link = event.target.closest('a[data-page]');
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  render({ group: group.value, product: product.value, tag: tag.value, page: Number(link.dataset.page) }, true, true);
});
addEventListener('popstate', () => {
  if (location.pathname === new URL(form.action).pathname) render(selection());
  else location.reload();
});
if (location.search) render(selection());

const track = document.querySelector('#featured-track');
const controls = document.querySelector('.featured-controls');
const previous = controls.querySelector('.featured-prev');
const next = controls.querySelector('.featured-next');
const position = controls.querySelector('.featured-position');

function updateCarousel() {
  const cards = [...track.children];
  if (!cards.length) return;
  const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
  const step = cards[0].getBoundingClientRect().width + gap;
  const visible = Math.max(1, Math.round((track.clientWidth + gap) / step));
  const first = Math.min(Math.round(track.scrollLeft / step), Math.max(0, cards.length - visible));
  const last = Math.min(first + visible, cards.length);
  position.textContent = `${visible > 1 ? `${first + 1}-` : ''}${last} / ${cards.length}`;
  previous.disabled = track.scrollLeft <= 1;
  next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 1;
  controls.hidden = track.scrollWidth <= track.clientWidth + 1;
}

function moveCarousel(direction) {
  const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
  track.scrollBy({ left: direction * (track.clientWidth + gap), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

previous.addEventListener('click', () => moveCarousel(-1));
next.addEventListener('click', () => moveCarousel(1));
track.addEventListener('scroll', updateCarousel, { passive: true });
track.addEventListener('keydown', event => {
  if (event.target !== track || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'Home' || event.key === 'End') track.scrollTo({ left: event.key === 'Home' ? 0 : track.scrollWidth });
  else moveCarousel(event.key === 'ArrowLeft' ? -1 : 1);
});
new ResizeObserver(updateCarousel).observe(track);
updateCarousel();