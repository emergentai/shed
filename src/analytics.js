// Google Analytics on Shed Cloud's public pages, off unless the operator sets SHED_GA_ID: a Google Tag Manager container ("GTM-XXXXXXX")
// or a Google Analytics measurement id ("G-XXXXXXXX").
// Opt-in: nothing from Google loads and no Google cookie is set until the visitor presses "Yes, count me". The choice is kept in
// this browser only (localStorage), so we keep no record of who said what. Never on app pages (*.shedcloud.app) or when signed in.
export const validGaId = (s) => (/^(G-[A-Z0-9]{4,16}|GTM-[A-Z0-9]{4,12})$/.test(String(s || '')) ? String(s) : null);

// The extra permissions the page's security policy needs for Google Analytics to load after consent.
export const GA_CSP = { script: 'https://www.googletagmanager.com', connect: 'https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com', img: 'https://*.google-analytics.com https://*.googletagmanager.com' };

export function analyticsSnippet(id) {
  return `<style>
.consent { position: fixed; left: 0; right: 0; bottom: 0; z-index: 60; background: var(--paper, #f4f4f0); color: var(--ink, #15140f); border-top: 2px solid var(--ink, #15140f); padding: 14px 20px; display: flex; gap: 14px 20px; align-items: center; justify-content: center; flex-wrap: wrap; font-size: 14px; line-height: 1.4 }
.consent[hidden] { display: none }
.consent p { margin: 0; max-width: 62ch }
.consent .row { display: flex; gap: 10px }
</style>
<div class="consent" id="consent" role="region" aria-label="Visit counting" hidden><p>Can we count your visit with Google Analytics? It sets cookies. Either answer is fine, and Shed works the same.</p><div class="row"><button type="button" class="is-small" data-consent="yes">Yes, count me</button><button type="button" class="is-small is-quiet" data-consent="no">No thanks</button></div></div>
<script>
(() => {
  const KEY = 'shed-analytics', bar = document.getElementById('consent');
  const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const load = () => {
    const id = ${JSON.stringify(id)};
    window.dataLayer = window.dataLayer || [];
    const s = document.createElement('script'); s.async = true;
    if (id.startsWith('GTM-')) {
      dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      s.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(id);
    } else {
      function gtag() { dataLayer.push(arguments); }
      gtag('js', new Date()); gtag('config', id);
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    }
    document.head.appendChild(s);
  };
  if (get() === 'yes') load(); else if (get() !== 'no') bar.hidden = false;
  bar.addEventListener('click', (e) => {
    const v = e.target.closest('[data-consent]')?.dataset.consent; if (!v) return;
    try { localStorage.setItem(KEY, v); } catch {}
    bar.hidden = true; if (v === 'yes') load();
  });
})();
</script>`;
}
