import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { parseFragment } from 'parse5';

export const feedUrl = 'https://www.microsoft.com/releasecommunications/api/v2/azure/rss';
const statuses = ['Launched', 'In preview', 'In development', 'Retirements'];

function plainText(value) {
  function text(node) {
    if (['script', 'style'].includes(node.tagName)) return '';
    return node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(text).join(' ');
  }
  return text(parseFragment(String(value ?? ''))).replace(/\s+/g, ' ').trim();
}

function shortText(value, limit = 280) {
  if (value.length <= limit) return value;
  const prefix = value.slice(0, limit - 3);
  const sentence = Math.max(prefix.lastIndexOf('. '), prefix.lastIndexOf('! '), prefix.lastIndexOf('? '));
  return sentence > limit / 2 ? prefix.slice(0, sentence + 1) : `${prefix.trim()}...`;
}

export function parseFeed(xml) {
  if (Buffer.byteLength(xml) > 5_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('Invalid RSS XML');
  const document = new XMLParser({ parseTagValue: false, ignoreAttributes: true, trimValues: true }).parse(xml);
  const entries = [document.rss?.channel?.item ?? []].flat();
  const items = new Map();
  for (const entry of entries) {
    const title = plainText(entry.title).replace(/^\[[^\]]+\]\s*/, '');
    const link = String(entry.link ?? '').trim();
    const date = new Date(entry.pubDate);
    let url;
    try { url = new URL(link); } catch { continue; }
    if (!title || !Number.isFinite(date.getTime()) || url.protocol !== 'https:' || !['azure.microsoft.com', 'learn.microsoft.com', 'www.microsoft.com'].includes(url.hostname)) continue;
    const categories = [entry.category ?? []].flat().map(plainText).filter(Boolean);
    const summary = shortText(plainText(entry.description));
    const sourceHash = createHash('sha256').update(`${title}\n${summary}`).digest('hex');
    const item = { title, summary, link, date: date.toISOString(), status: categories.find(value => statuses.includes(value)) ?? '',
      category: categories.find(value => !statuses.includes(value) && value !== 'Features') ?? 'Azure', sourceHash };
    if (!items.has(link) || items.get(link).date < item.date) items.set(link, item);
  }
  if (!items.size) throw new Error('RSS contains no valid Azure updates');
  return [...items.values()].sort((first, second) => second.date.localeCompare(first.date));
}

export async function translateText(text, fetchImpl = fetch) {
  const url = new URL('https://api.mymemory.translated.net/get');
  let query = text;
  while (Buffer.byteLength(query) > 480) query = query.slice(0, -1);
  url.searchParams.set('langpair', 'en|ko');
  url.searchParams.set('q', query);
  if (process.env.MYMEMORY_EMAIL) url.searchParams.set('de', process.env.MYMEMORY_EMAIL);
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000), headers: { 'User-Agent': 'azurekorea-updates/1.0' } });
  if (!response.ok) throw new Error(`Translation HTTP ${response.status}`);
  const data = await response.json();
  const translated = plainText(data.responseData?.translatedText);
  if (Number(data.responseStatus) !== 200 || !/\p{Script=Hangul}/u.test(translated) || /MYMEMORY WARNING|QUERY LENGTH LIMIT|QUOTA EXCEEDED/i.test(translated)) throw new Error('Korean translation unavailable');
  return translated;
}

async function loadSnapshot(path) {
  try {
    const snapshot = JSON.parse(await readFile(path, 'utf8'));
    if (!Array.isArray(snapshot.items)) throw new Error(`Invalid updates snapshot: ${path}`);
    return snapshot;
  } catch (error) {
    if (error.code === 'ENOENT') return { items: [] };
    throw error;
  }
}

async function saveSnapshot(path, snapshot) {
  const temporary = `${path}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  await rename(temporary, path);
}

export async function restoreFeed({ directory = resolve('updates'), repository = process.env.GITHUB_REPOSITORY ?? 'microsoft/azurekorea',
  token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN, fetchImpl = fetch } = {}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Invalid GitHub repository');
  const headers = { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'azurekorea-updates/1.0' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const snapshots = await Promise.all(['latest.json', 'all.json'].map(async name => {
    const response = await fetchImpl(`https://api.github.com/repos/${repository}/contents/updates/${name}?ref=azure-updates`, {
      headers, signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Updates snapshot ${name} HTTP ${response.status}`);
    const snapshot = await response.json();
    if (snapshot.source !== feedUrl || !Array.isArray(snapshot.items)) throw new Error(`Invalid collected snapshot: ${name}`);
    return { name, snapshot };
  }));
  const available = snapshots.filter(Boolean);
  if (!available.length) {
    console.log('No collected snapshot yet; keeping the bundled updates.');
    return false;
  }
  await mkdir(directory, { recursive: true });
  for (const { name, snapshot } of available) {
    await saveSnapshot(join(directory, name), snapshot);
    console.log(`Loaded ${snapshot.items.length} updates into ${name} from ${repository}:azure-updates`);
  }
  return true;
}

export async function syncFeed({ directory = resolve(process.env.UPDATES_DIR ?? 'updates'), now = new Date(), fetchImpl = fetch,
  translate = text => translateText(text, fetchImpl) } = {}) {
  const previous = await loadSnapshot(join(directory, 'latest.json'));
  const archive = await loadSnapshot(join(directory, 'all.json'));
  const response = await fetchImpl(feedUrl, { signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'azurekorea-updates/1.0' } });
  if (!response.ok) throw new Error(`RSS HTTP ${response.status}`);
  const cutoff = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const incoming = parseFeed(await response.text()).filter(item => Date.parse(item.date) >= cutoff && Date.parse(item.date) <= now.getTime());
  const known = new Map([...previous.items, ...archive.items].map(item => [item.link, item]));
  const items = [];
  for (const item of incoming) {
    const cached = known.get(item.link);
    if (cached?.translated && cached.sourceHash === item.sourceHash) {
      items.push({ ...item, titleKo: cached.titleKo, summaryKo: cached.summaryKo, translated: true, translatedBy: cached.translatedBy });
      continue;
    }
    try {
      const titleKo = await translate(item.title);
      const summaryKo = item.summary ? await translate(item.summary) : '';
      items.push({ ...item, titleKo, summaryKo, translated: true, translatedBy: 'mymemory' });
    } catch {
      console.warn(`Translation pending: ${item.link}`);
      items.push({ ...item, titleKo: '', summaryKo: '', translated: false, translatedBy: null });
    }
  }
  const generatedAt = now.toISOString();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const snapshot = { generatedAt, source: feedUrl, timeZone: 'Asia/Seoul', items };
  const merged = new Map(known);
  for (const item of items) if (item.translated || !merged.get(item.link)?.translated) merged.set(item.link, item);
  const allItems = [...merged.values()].sort((first, second) => second.date.localeCompare(first.date));
  const latestItems = allItems.filter(item => item.translated && Date.parse(item.date) >= cutoff && Date.parse(item.date) <= now.getTime());
  const latest = items.some(item => item.translated) ? { ...snapshot, items: latestItems } : previous;
  await mkdir(join(directory, 'daily'), { recursive: true });
  await saveSnapshot(join(directory, 'daily', `${day}.json`), snapshot);
  await saveSnapshot(join(directory, 'all.json'), { ...snapshot, items: allItems });
  if (items.some(item => item.translated)) await saveSnapshot(join(directory, 'latest.json'), latest);
  console.log(`Azure updates: ${items.length} collected, ${items.filter(item => item.translated).length} translated, ${allItems.length} archived (${day} KST)`);
  return { snapshot, latest, archive: allItems };
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  if (process.argv.includes('--help')) console.log('Usage: npm run updates:sync [-- --restore] (optional: UPDATES_DIR, MYMEMORY_EMAIL)');
  else (process.argv.includes('--restore') ? restoreFeed() : syncFeed()).catch(error => { console.error(error.message); process.exitCode = 1; });
}