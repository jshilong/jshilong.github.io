// The last confirmed ClustrMaps count. The new counter starts at zero.
// Never add its cumulative reading to a previous *combined* total.
export const baseline = 28416;
const site = 'jshilong.github.io';
const key = site + '/home-v1';
export const readUrl = 'https://abacus.jasoncameron.dev/get/' + key;
const hitUrl = 'https://abacus.jasoncameron.dev/hit/' + key;
const day = 86400000;
const dateKey = time => new Date(time).toISOString().slice(0, 10);

export function isHomepage(url) {
  return url.origin === 'https://' + site && ['/', '/index.html'].includes(url.pathname);
}

// A hit increments on the server even if the response is lost. Do not retry it.
export async function readCounter(record = false) {
  const response = await fetch(record ? hitUrl : readUrl, {
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15000)
  });
  if (!record && response.status === 404 && (await response.json()).error === 'Key not found') {
    return 0; // No published views yet.
  }
  if (!response.ok) throw new Error('Counter returned ' + response.status);
  const { value } = await response.json();
  if (!Number.isSafeInteger(value) || value < (record ? 1 : 0) ||
      !Number.isSafeInteger(baseline + value)) throw new Error('Invalid counter reading');
  return value;
}

export function nextSnapshot(previous, count, now = Date.now()) {
  const total = baseline + count;
  if (!Number.isSafeInteger(previous.totalPageviews) || !Number.isSafeInteger(total) ||
      total < Math.max(baseline, previous.totalPageviews)) {
    throw new Error('Counter decreased or snapshot invalid. Keeping the last confirmed total.');
  }
  if (count === 0) return previous;
  const daily = Object.fromEntries(Object.entries(previous.daily || {})
    .filter(([date]) => date >= dateKey(now - 32 * day)));
  daily[dateKey(now)] = total;
  return {
    totalPageviews: total, since: previous.since, source: readUrl,
    updatedAt: new Date(now).toISOString(), daily
  };
}

// Compare two completed readings 30 calendar days apart, never two rolling totals added together.
export function lastMonth(snapshot, now = Date.now()) {
  const end = Date.parse(snapshot?.updatedAt);
  if (!Number.isFinite(end) || end > now || now - end > 2 * day) return null;
  const start = snapshot.daily?.[dateKey(end - 30 * day)];
  if (snapshot.daily?.[dateKey(end)] !== snapshot.totalPageviews ||
      !Number.isSafeInteger(start) || start < baseline || start > snapshot.totalPageviews) return null;
  return snapshot.totalPageviews - start;
}

async function readSnapshot(production) {
  // GITHUB_TOKEN commits don't rebuild Pages. Read the latest snapshot from the branch.
  const local = 'data/pageviews.json';
  const urls = production
    ? ['https://raw.githubusercontent.com/jshilong/jshilong.github.io/master/' + local, local]
    : [local];
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) continue;
      const data = await response.json();
      if (Number.isSafeInteger(data.totalPageviews) && data.totalPageviews >= baseline &&
          Number.isFinite(Date.parse(data.updatedAt))) return data;
    } catch { /* Fall back to the bundled snapshot or the static footer. */ }
  }
}

export function showPageviews() {
  const production = isHomepage(location);
  const total = document.getElementById('pageviewsTotal');
  const recent = document.getElementById('pageviewsRecent');
  const stamp = document.getElementById('pageviewsAsOf');
  let snapshot, live;

  function render() {
    const saved = snapshot?.totalPageviews ?? baseline;
    const current = live > 0 && baseline + live >= saved;
    const views = current ? baseline + live : saved;
    total.textContent = views.toLocaleString('en-US');
    stamp.hidden = current;
    if (snapshot && !current) {
      stamp.textContent = 'as of ' + new Date(snapshot.updatedAt).toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
      });
    }
    const monthly = lastMonth(snapshot);
    recent.hidden = views === baseline;
    if (monthly !== null) {
      recent.textContent = monthly.toLocaleString('en-US') + ' in the last 30 days';
      recent.title = '30-day snapshot ending ' + snapshot.updatedAt.slice(0, 10) + ' UTC';
    } else {
      recent.textContent = (views - baseline).toLocaleString('en-US') + ' since restart';
    }
  }

  readSnapshot(production).then(data => { snapshot = data; render(); });
  readCounter(production).then(count => { live = count; render(); })
    .catch(() => { /* Retain the dated snapshot; never retry a hit. */ });
}
