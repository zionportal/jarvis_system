'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isStudio, isTv, externalAllowed, chooseTarget } = require('../policy.cjs');

const site = 'https://jupiter-voice-studio.vercel.app';
const tv = site + '/screen.html#tv';

test('Studio accepts its document, sign-in callback and settings, never receiver or API', () => {
  for (const suffix of ['', '/', '/index.html', '/#connections', '/?mode=login#refresh_token=sample']) {
    assert.equal(isStudio(site + suffix), true);
  }
  for (const suffix of ['/screen.html', '/screen.html#tv', '/api/workspace', '/%73creen.html', ':8080', '.other.org']) {
    assert.equal(isStudio(site + suffix), false);
  }
  assert.equal(isStudio('https://other.org/?next=' + site), false);
});

test('only the canonical TV popup is accepted, without pairing data or redirects', () => {
  assert.equal(isTv(tv), true);
  for (const value of [site, tv + '2', tv + '?x', site + '/screen.html?x#tv',
    site + '/screen.html#12345678', site + '/foo/../screen.html#tv', tv.replace('https:', 'http:')]) {
    assert.equal(isTv(value), false);
  }
});

test('malformed URL, scheme and authority checks apply across all entry points', () => {
  for (const value of [undefined, null, 22, {}, '', '/screen.html#tv', 'file:///x', 'javascript:alert(1)',
    'data:text/html,hello', 'http://www.example.com', 'https:////example.com', 'https://@example.com',
    'https://user:secret@example.com', 'https://a\\@b.example.com', 'https://example.com\n',
    site.replace('//', '//name@'), site.replace('//', '//%6a'), 'https://example.com:8443']) {
    for (const check of [isStudio, isTv, externalAllowed]) assert.equal(check(value), false);
  }
});

test('external policy keeps Studio sessions inside the app and permits ordinary HTTPS citations', () => {
  for (const value of [site, tv, site + '/#access_token=sample', site + '/screen.html#12345678']) {
    assert.equal(externalAllowed(value), false);
  }
  for (const value of ['https://drive.google.com/open?id=item', 'https://example.org/a%20b#text',
    'https://www.example.co.uk/page?a=b&c=d']) assert.equal(externalAllowed(value), true);
});

test('external policy rejects local domains, literal addresses and alternate IPv4 syntax', () => {
  for (const host of ['localhost', 'test.localhost', 'printer', 'a.lan', 'a.local', 'a.home.arpa',
    'a.internal', 'a.localdomain', 'a.corp', 'example.org.', '192.168.1.1', '10.1.2.3', '169.254.169.254',
    '172.16.0.1', '127.1', '2130706433', '0x7f000001', '[::1]', '[::ffff:127.0.0.1]', '[fc00::1]']) {
    assert.equal(externalAllowed('https://' + host + '/'), false, host);
  }
});

const host = { id: '1', label: 'Laptop', host: true, primary: false, x: 0, y: 0, width: 1920, height: 1080 };
const side = { ...host, id: '2', label: 'Side', host: false, primary: true, x: 1920 };
const top = { ...side, id: '3', label: 'TV', primary: false, x: 0, y: -1080 };

test('target uses actual host, not primary, honors user choice and finds a sole upper display', () => {
  assert.equal(chooseTarget([side, host]), '2');
  assert.equal(chooseTarget([host, top, side]), '3');
  assert.equal(chooseTarget([side, top, host], '2'), '2');
  assert.equal(chooseTarget([host, side], '1'), null);
  assert.equal(chooseTarget([host, side], '3'), null);
});

test('do not guess when host or target is missing or ambiguous', () => {
  for (const list of [[], [host], [side, top], [host, side, { ...host, id: '4' }], [host, host],
    [host, { ...side, id: host.id }], [host, side, { ...side, id: '4', x: -1920 }],
    [host, top, { ...side, y: -1080 }]]) assert.equal(chooseTarget(list), null);
});
