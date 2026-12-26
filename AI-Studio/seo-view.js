/* A read-only, escaped view over campaign keywords and a supplied baseline. */
(function (scope) {
  'use strict';

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const exactTerm = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const numeric = value => typeof value === 'number' && Number.isFinite(value);
  const number = value => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
  const position = value => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value);
  const percentage = value => new Intl.NumberFormat('en-US', {
    style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1
  }).format(value);
  const dash = '<span class="seo-value seo-empty" aria-label="No value">—</span>';

  function latestManual(keyword) {
    const ranks = Array.isArray(keyword?.ranks) ? keyword.ranks : [];
    return ranks.filter(rank => rank && typeof rank.day === 'string' && numeric(rank.position))
      .slice().sort((a, b) => b.day.localeCompare(a.day))[0] || null;
  }

  function safeSite(info) {
    try {
      const site = new URL(info?.site);
      return site.protocol === 'https:' && !site.username && !site.password ? site : null;
    } catch { return null; }
  }

  function safePageUrl(value, site) {
    if (!site || typeof value !== 'string' || !value.trim()) return null;
    try {
      const url = new URL(value, site.origin);
      return url.protocol === 'https:' && url.origin === site.origin && !url.username && !url.password ? url : null;
    } catch { return null; }
  }

  function canonicalUrl(url) { return url.origin + url.pathname + url.search; }

  function topicalPage(keyword, info, site) {
    const key = exactTerm(keyword?.term);
    if (!key || !Array.isArray(info?.matches) || !site) return null;
    const match = info.matches.find(item => exactTerm(item?.term) === key);
    const url = safePageUrl(match?.url, site);
    if (!url || url.search || url.hash) return null;
    const detail = Array.isArray(info.pages) ? info.pages.find(page => {
      const candidate = safePageUrl(page?.url, site);
      return candidate && canonicalUrl(candidate) === canonicalUrl(url);
    }) : null;
    if (!detail) return null;
    const heading = detail.h1.trim();
    const review = !heading || /^home$/i.test(heading);
    const caption = !heading ? 'No H1 found' : review ? 'Generic H1 · ' + heading : heading;
    const hint = [detail.title, caption, detail.marketMentioned ? 'Market mentioned' : 'Market mention missing']
      .filter(Boolean).join(' · ');
    return { url: url.href, path: url.pathname, hint, review, caption, market: detail.marketMentioned };
  }

  function metric(row, key, formatter) {
    if (!row || !numeric(row[key])) return dash;
    return '<span class="seo-value">' + escapeHtml(formatter(row[key])) + '</span>';
  }

  function stat(label, value, detail) {
    return '<div class="seo-stat"><span>' + label + '</span><strong>' + escapeHtml(value) +
      '</strong><small>' + detail + '</small></div>';
  }

  function render({ keywords = [], baseline = null, info = null, selected = 0, loading = false, error = '', filter = 'all' } = {}) {
    if (loading) return '<p class="seo-loading" role="status">Checking Search Console access…</p>';
    if (error) return '<div class="seo-error" role="alert"><strong>Baseline unavailable</strong><span>' +
      escapeHtml(error) + '</span></div><button type="button" data-cp="seoRefresh">Try again</button>';
    const site = safeSite(info);
    const measured = Boolean(baseline && Array.isArray(baseline.rows));
    const rows = new Map((baseline?.rows || []).map(row => [exactTerm(row.term), row]));
    const reviewed = new Set((info?.matches || []).map(item => exactTerm(item.term)));
    const terms = keywords.map((keyword, index) => ({
      keyword, index, row: rows.get(exactTerm(keyword.term)), manual: latestManual(keyword),
      page: topicalPage(keyword, info, site), tracked: !info || reviewed.has(exactTerm(keyword.term))
    }));
    const pages = [...new Map(terms.filter(t => t.page).map(t => [t.page.url, t.page])).values()];
    const returned = [...new Map(terms.filter(t => t.row).map(t => [exactTerm(t.row.term), t.row])).values()];
    const sum = field => returned.length ? returned.reduce((total, row) => total + row[field], 0) : null;
    const clicks = sum('clicks'), impressions = sum('impressions');
    const filters = {
      all: ['All', terms],
      reported: ['Reported', terms.filter(t => t.row)],
      missing: [measured ? 'Missing' : 'Pending', terms.filter(t => !t.row)],
      review: ['Review headings', terms.filter(t => t.page?.review)]
    };
    const labels = {
      'access-required': ['Access needed', 'A Search Console property owner can grant Restricted access. Refresh here once access is in place.'],
      'grant-required': ['Check account', 'Jupiter could not verify the Google grant. Check the account and Search Console permissions.'],
      'unavailable': ['Report unavailable', 'Jupiter could not verify a Search Console response. Try refreshing.'],
    };
    const [status, message] = measured
      ? ['Search Console', 'Google may omit rare queries. Average position covers Web results across all devices and locations.']
      : labels[info?.status] || ['No report', 'No reviewed baseline is configured for this folder.'];
    const start = baseline?.start || info?.start, end = baseline?.end || info?.end;
    const period = start && end ? escapeHtml(start) + ' – ' + escapeHtml(end) + ' · PT' : 'No reporting window';
    const onlyPages = !measured && pages.length > 0;
    const summary = measured
      ? stat('Coverage', returned.length + ' / ' + terms.length, 'exact queries returned') +
        stat('Clicks', clicks === null ? '—' : number(clicks), 'returned terms') +
        stat('Impressions', impressions === null ? '—' : number(impressions), 'returned terms') +
        stat('Weighted CTR', impressions ? percentage(clicks / impressions) : '—', 'clicks ÷ impressions')
      : onlyPages
        ? stat('Mapped targets', terms.filter(t => t.page).length + ' / ' + terms.length, 'campaign keywords') +
          stat('Suggested pages', pages.length, 'unique URLs') +
          stat('Market mention', pages.filter(p => p.market).length + ' / ' + pages.length, 'pages with local text') +
          stat('H1 review', pages.filter(p => p.review).length, 'pages with missing or generic H1')
        : '';
    const controls = Object.entries(filters).filter(([name]) => name !== 'review' || pages.length)
      .map(([name, [label, group]]) =>
        '<button type="button" data-cp="seo' + name[0].toUpperCase() + name.slice(1) +
        '" aria-pressed="' + (name === filter) + '">' + label + ' <b>' + group.length + '</b></button>'
      ).join('');
    const rowHtml = (filters[filter] || filters.all)[1].map(({keyword, index, row, manual, page, tracked}) => {
      const term = escapeHtml(keyword.term);
      const state = row ? 'Reported' : !tracked ? 'Unmapped' : measured ? 'Missing' : 'Pending';
      const heading = '<span class="seo-cell seo-h1' + (page?.review ? ' needs-review' : '') + '">' +
        escapeHtml(page?.caption || '—') + '</span>';
      const stats = [['clicks', number, 'Clicks'], ['impressions', number, 'Impressions'], ['ctr', percentage, 'CTR'], ['position', position, 'Avg. pos.']]
        .map(([key, formatter, label]) => '<span class="seo-cell seo-number"><small>' + label + '</small>' +
          metric(row, key, formatter) + '</span>').join('');
      const selection = '<button type="button" class="seo-row' + (index === selected ? ' is-selected' : '') +
        '" data-cp="seoSelect" data-index="' + index + '" aria-pressed="' + (index === selected) +
        '" title="Select keyword ' + (index + 1) + ' · ' + term + '">' +
        '<span class="seo-cell seo-term"><small>' + String(index + 1).padStart(2, '0') + '</small>' + term + '</span>' +
        (onlyPages ? heading : stats) +
        '<span class="seo-cell seo-manual-cell">' + (manual
          ? '<strong><span class="seo-manual-label">Manual </span>#' + escapeHtml(position(manual.position)) + '</strong><small>' + escapeHtml(manual.day) + '</small>'
          : dash) + '</span>' +
        '<span class="seo-cell seo-state"><span class="seo-status ' + (row ? 'is-reported' : 'is-missing') + '">' +
        state + '</span></span></button>';
      const link = page
        ? '<a class="seo-page-link" href="' + escapeHtml(page.url) + '" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" title="' +
          escapeHtml(page.hint) + '" aria-label="Suggested page for ' + term + ' · ' + escapeHtml(page.hint) + '">' +
          escapeHtml(page.path === '/' ? 'Homepage' : page.path) + ' ↗</a>'
        : '<span class="seo-no-page">—</span>';
      return '<div class="seo-rowline">' + selection + '<span class="seo-page-cell">' + link + '</span></div>';
    }).join('');
    return '<section class="seo-view' + (onlyPages ? ' seo-pending' : '') + '" aria-label="Search baseline and campaign keywords">' +
      '<header class="seo-head"><div><strong>' + escapeHtml(baseline?.property || site?.hostname || 'Campaign keywords') +
      '</strong><span>' + period + '</span></div><span class="seo-source' + (measured ? '' : ' seo-source-unknown') +
      '">' + status + '</span></header>' +
      (summary ? '<div class="seo-summary">' + summary + '</div>' : '') +
      '<div class="seo-tools"><p role="status">' + message + '</p><button type="button" data-cp="seoRefresh">Refresh</button></div>' +
      '<div class="seo-tools"><div class="seo-filters" role="group" aria-label="Filter campaign keywords">' + controls + '</div>' +
      '<span class="seo-source-note">' + (info?.checkedAt ? 'Pages checked ' + escapeHtml(info.checkedAt) : 'Select a keyword to work on it') + '</span></div>' +
      '<div class="seo-table-wrap" tabindex="0" aria-label="Scrollable baseline results"><div class="seo-table" role="group" aria-label="Baseline rows by campaign keyword">' +
      '<div class="seo-columns"><div class="seo-core-columns"><span>Campaign keyword</span>' +
      (onlyPages ? '<span>Page heading · H1</span>' : '<span>Clicks</span><span>Impressions</span><span>CTR</span><span>Avg. pos.</span>') +
      '<span>Manual rank</span><span>Google</span></div><span class="seo-page-heading">Suggested page</span></div>' +
      '<div class="seo-rows">' + (rowHtml || '<p class="seo-no-rows">' + (terms.length ? 'No keywords match this filter.' : 'No keywords tracked.') +
      '</p>') + '</div></div></div>' +
      '<p class="seo-foot">Page suggestions use site content. Google metrics use exact queries. Select a keyword to return to the campaign.</p></section>';
  }

  render.pageFor=(keyword,info)=>topicalPage(keyword,info,safeSite(info));
  scope.studioSeoView = render;
})(window);
