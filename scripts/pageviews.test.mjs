import test from 'node:test';
import assert from 'node:assert/strict';
import { isHomepage, lastMonth, nextSnapshot, readCounter } from '../js/pageviews.mjs';

const archive = { totalPageviews: 28416, since: '2020-03-10', updatedAt: '2026-01-18T00:00:00Z' };
const start = Date.parse('2026-12-21T00:37:00Z');
const day = 86400000;

test('only the published homepage records views', () => {
  for (const path of ['/', '/?ref=test', '/index.html#news']) {
    assert.ok(isHomepage(new URL('https://jshilong.github.io' + path)));
  }
  for (const url of ['file:///tmp/index.html', 'http://127.0.0.1:49422/',
    'https://jshilong.github.io/PS-VAE-PAGE/', 'https://example.org/']) {
    assert.equal(isHomepage(new URL(url)), false);
  }
});

test('a read never increments, and a failed hit is never repeated', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(new URL(url).pathname);
    if (url.includes('/get/')) return Response.json({ error: 'Key not found' }, { status: 404 });
    throw new Error('timeout');
  });
  assert.equal(await readCounter(), 0);
  await assert.rejects(readCounter(true), /timeout/);
  assert.deepEqual(calls, ['/get/jshilong.github.io/home-v1', '/hit/jshilong.github.io/home-v1']);
});

test('invalid counts, rate limits and regressions never replace good data', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ value: -1 }));
  await assert.rejects(readCounter(), /Invalid/);
  fetch.mock.mockImplementation(async () => new Response(null, { status: 429 }));
  await assert.rejects(readCounter(), /429/);
  const snapshot = nextSnapshot(archive, 10, start);
  assert.throws(() => nextSnapshot(snapshot, 0, start + day), /decreased/);
  assert.throws(() => nextSnapshot(snapshot, 9, start + day), /decreased/);
});

test('repeated snapshots and subsequent hits add to the original baseline once', () => {
  assert.equal(nextSnapshot(archive, 0, start), archive);
  const first = nextSnapshot(archive, 1, start);
  assert.equal(first.totalPageviews, 28417);
  const repeat = nextSnapshot(first, 1, start + 1000);
  assert.equal(repeat.totalPageviews, 28417);
  assert.equal(Object.keys(repeat.daily).length, 1);
  assert.equal(nextSnapshot(repeat, 2, start + day).totalPageviews, 28418);
});

test('30-day comparisons require both dates and a recent snapshot', () => {
  let saved = nextSnapshot(archive, 4, start);
  assert.equal(lastMonth(saved, start), null);
  saved = nextSnapshot(saved, 19, start + 30 * day);
  assert.equal(lastMonth(saved, start + 30 * day), 15);
  assert.equal(lastMonth(saved, start + 33 * day), null);
  saved = nextSnapshot(saved, 21, start + 31 * day);
  assert.equal(lastMonth(saved, start + 31 * day), null);
  saved = nextSnapshot(saved, 21, start + 61 * day);
  assert.equal(lastMonth(saved, start + 61 * day), 0);
  assert.ok(!Object.hasOwn(saved.daily, '2026-12-21'));
});
