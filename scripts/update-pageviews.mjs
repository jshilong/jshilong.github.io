import fs from 'node:fs/promises';
import { readCounter, nextSnapshot } from '../js/pageviews.mjs';

// Read-only: the scheduled job and manual runs must never generate views.
const path = 'data/pageviews.json';
const previous = JSON.parse(await fs.readFile(path, 'utf8'));
const count = await readCounter();
const next = nextSnapshot(previous, count);
if (next !== previous) {
  await fs.writeFile(path, JSON.stringify(next, null, 2) + '\n');
  console.log('Snapshot saved:', next.totalPageviews);
} else {
  console.log('No new counter yet. Preserving the historical snapshot.');
}
