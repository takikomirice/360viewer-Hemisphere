// Only seed the first visit. Reload and subsequent visits must see the user's
// last choice, even when it differs from the initial test language.
async function openTour(page, url, { pack = 'none', language, ...options } = {}) {
  if (language && page.url() === 'about:blank') {
    await page.addInitScript(code => {
      if (location.protocol === 'http:' && localStorage.getItem('hemisphere.language') === null) {
        localStorage.setItem('hemisphere.language', code);
      }
    }, language);
  }
  const target = new URL(url, 'http://localhost');
  target.searchParams.set('pack', pack);
  return page.goto(target.pathname + target.search + target.hash, options);
}

function openJapaneseTour(page, url, options) {
  return openTour(page, url, { ...options, pack: 'ja', language: 'ja' });
}

module.exports = { openTour, openJapaneseTour };
