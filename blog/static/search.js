const form = document.querySelector('.search-form');
const input = form.elements.q;
const status = document.querySelector('#search-status');
const results = document.querySelector('#search-results');
const normalize = value => value.normalize('NFKC').toLocaleLowerCase('ko');
let index;
let revision = 0;

async function search(query) {
  const current = ++revision;
  results.replaceChildren();
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) {
    status.textContent = '';
    return;
  }
  status.textContent = '검색 중...';
  try {
    index ??= fetch(new URL('../search-index.json', import.meta.url)).then(response => {
      if (!response.ok) throw new Error(`Search index: ${response.status}`);
      return response.json();
    }).catch(error => { index = undefined; throw error; });
    const posts = await index;
    if (current !== revision) return;
    const matches = posts.map(post => {
      const title = normalize(post.title);
      const metadata = normalize(`${post.terms} ${post.summary}`);
      const body = normalize(post.searchText);
      const scores = terms.map(term => title.includes(term) ? 4 : metadata.includes(term) ? 2 : body.includes(term) ? 1 : 0);
      return { post, score: scores.includes(0) ? 0 : scores.reduce((total, score) => total + score, 0) };
    }).filter(({ score }) => score).sort((first, second) => second.score - first.score);
    status.textContent = matches.length ? `${matches.length}개 글` : '검색 결과가 없습니다.';
    for (const { post } of matches) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = post.url;
      link.textContent = post.title;
      const preview = document.createElement('div');
      preview.textContent = `${post.date} · ${post.summary}`;
      item.append(link, preview);
      results.append(item);
    }
  } catch {
    if (current === revision) status.textContent = '검색 데이터를 가져오지 못했습니다. 다시 검색해 주세요.';
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const query = input.value.trim();
  history.replaceState(null, '', query ? `?${new URLSearchParams({ q: query })}` : location.pathname);
  search(query);
});

input.value = new URLSearchParams(location.search).get('q') ?? '';
if (input.value) search(input.value);