import fs from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';

// The links in index.html are the paper list. A batch may return nulls or
// results in a different order, so never associate counts by position.
const path = 'data/citations.json';
const html = await fs.readFile('index.html', 'utf8');
const links = html.matchAll(/href="https:\/\/www\.semanticscholar\.org\/paper\/([a-f0-9]{40})"/g);
const ids = [...new Set(Array.from(links, match => match[1]))];
if (!ids.length) throw new Error('No Semantic Scholar paper IDs found');

const counts = JSON.parse(await fs.readFile(path, 'utf8'));
const headers = { 'Content-Type': 'application/json' };
if (process.env.S2_API_KEY) headers['x-api-key'] = process.env.S2_API_KEY;
async function fetchCounts() {
  const url = 'https://api.semanticscholar.org/graph/v1/paper/batch?fields=citationCount';
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      method: 'POST', headers, body: JSON.stringify({ ids }), signal: AbortSignal.timeout(30000)
    });
    if (response.ok) return response.json();
    const error = new Error('Semantic Scholar returned HTTP ' + response.status);
    if (attempt >= 2 || (response.status !== 429 && response.status < 500)) throw error;
    const retry = response.headers.get('Retry-After');
    const delay = retry === null ? 15 * 3 ** attempt :
      (/^\d+$/.test(retry) ? Number(retry) : Math.ceil((Date.parse(retry) - Date.now()) / 1000));
    if (!Number.isFinite(delay) || delay > 80) throw error;
    console.warn(error.message, 'Retrying in', Math.max(delay, 1), 'seconds.');
    await wait(Math.max(delay, 1) * 1000);
  }
}

const pending = new Set(ids);
for (const paper of await fetchCounts()) {
  if (!pending.has(paper?.paperId)) continue;
  if (!Number.isSafeInteger(paper.citationCount) || paper.citationCount < 0) continue;
  counts[paper.paperId] = paper.citationCount;
  pending.delete(paper.paperId);
}
if (pending.size === ids.length) throw new Error('No valid citation counts returned');
if (pending.size) console.warn('Keeping previous counts for:', [...pending].join(', '));

await fs.writeFile(path, JSON.stringify(counts, null, 2) + '\n');
console.log('Refreshed', ids.length - pending.size, 'of', ids.length, 'papers');
