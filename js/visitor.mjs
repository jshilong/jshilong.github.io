// One record per homepage document. No cookies or persistent visitor IDs.
let installed = false;

export function validEndpoint(endpoint) {
  return /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/collect$/.test(endpoint);
}

function sourceDomain() {
  try {
    const { protocol, hostname } = new URL(document.referrer);
    const host = hostname.replace(/\.$/, '');
    // Never forward IP literals, single-label intranet hosts, or malformed domains.
    if ((protocol === 'https:' || protocol === 'http:') && host.length <= 253 &&
        host.includes('.') && !/^[\d.]+$/.test(host) &&
        host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return host;
  } catch { /* Direct or suppressed referrer. */ }
  return '';
}

function privacySignal() {
  return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' ||
    window.doNotTrack === '1' || navigator.msDoNotTrack === '1';
}

export function trackVisit(endpoint) {
  if (installed || !validEndpoint(endpoint) || location.origin !== 'https://jshilong.github.io' ||
      !['/', '/index.html'].includes(location.pathname)) return;
  if (document.prerendering) {
    document.addEventListener('prerenderingchange', () => trackVisit(endpoint), { once: true });
    return;
  }
  if (privacySignal()) return;
  installed = true;
  fetch(endpoint, {
    method: 'POST', body: sourceDomain(), headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    cache: 'no-store', keepalive: true
  }).catch(() => {}); // A missing record must not disrupt the homepage or public counter.
}
