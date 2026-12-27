'use strict';

const { isIP } = require('node:net');

const STUDIO = 'https://jupiter-voice-studio.vercel.app';

function parseHttps(value) {
  // Reject ambiguous inputs before URL normalizes whitespace, slashes or empty userinfo.
  if (typeof value !== 'string' || !/^https:\/\/[^/?#]+/i.test(value) ||
      /[\s\\\x00-\x1f\x7f]/.test(value) || /[@%]/.test(value.split(/[/?#]/, 3)[2])) return null;
  try {
    const url = new URL(value);
    return url.username || url.password || url.port ? null : url;
  } catch {
    return null;
  }
}

function isStudio(value) {
  const url = parseHttps(value);
  // session.js consumes the email callback fragment on the Studio document.
  return url?.origin === STUDIO && (url.pathname === '/' || url.pathname === '/index.html');
}

function isTv(value) {
  return value === STUDIO + '/screen.html#tv';
}

// A URL check cannot verify user activation, DNS resolution or redirects. Only
// dispatch confirmed external links to the system browser. Never fetch them here.
function externalAllowed(value) {
  const url = parseHttps(value);
  if (!url || url.origin === STUDIO) return false;
  const host = url.hostname;
  if (host.length > 253 || isIP(host) || host.startsWith('[')) return false;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return false;
  return !/\.(?:localhost|local|localdomain|internal|private|lan|home|corp|intranet|arpa|onion|invalid|test|example)$/.test(host);
}

function chooseTarget(displays, preferredId) {
  if (!Array.isArray(displays) || displays.some(d => !d || typeof d.id !== 'string' || !d.id) ||
      new Set(displays.map(d => d.id)).size !== displays.length) return null;
  const hosts = displays.filter(d => d.host);
  if (hosts.length !== 1) return null;
  const others = displays.filter(d => !d.host);
  // Never redirect a stale explicit selection to a different display.
  if (preferredId != null && preferredId !== '') {
    return others.find(d => d.id === preferredId)?.id ?? null;
  }
  if (others.length === 1) return others[0].id;
  // Match the web host's screen-links.js placement rule, including offset monitors.
  const above = others.filter(d => d.y < hosts[0].y);
  return above.length === 1 ? above[0].id : null;
}

module.exports = { isStudio, isTv, externalAllowed, chooseTarget };
