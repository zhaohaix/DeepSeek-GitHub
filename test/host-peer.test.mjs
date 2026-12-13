import {test} from 'node:test';
import assert from 'node:assert/strict';
import {API, routes} from '../src/http.mjs';

function fixture() {
  const browserPeer = {id: 'legacy-browser'};
  const desktop = {principal: {kind: 'owner'}, interactions: 'answer', signal: new AbortController().signal};
  let checks = 0;
  const connection = {browserPeer, admit() { checks++; return {peer: browserPeer}; }};
  const calls = [];
  const handlers = routes({
    connection: () => connection,
    api: {me: async () => { calls.push('me'); return {id: 1, login: 'example'}; }},
    auth: {clientId: async () => '', hasCredential: async () => true, login: {state:'idle'}},
    ops: {list: () => [], assetList: () => [], confirm: async id => { calls.push(id); return {status: 'completed'}; }}
  });
  async function invoke(name, peer, options = {}) {
    const route = handlers.find(r => r.path === API + name);
    const request = Object.assign([Buffer.from('{"id":"test-operation"}')], {
      method: route.path.endsWith('/state') ? 'GET' : 'POST',
      url: route.path,
      headers: {host:'127.0.0.1:8080', origin:'http://127.0.0.1:8080', ...options.headers},
      socket: {remoteAddress: options.remote ?? '127.0.0.1'}
    });
    let status;
    await route.handler(request, {writeHead(code){status=code;}, end(){}}, peer);
    return status;
  }
  return {desktop, invoke, calls, checks: () => checks};
}

test('DSH 0.3 desktop owner can load state and confirm without a second admission', async () => {
  const {desktop,invoke,calls,checks} = fixture();
  assert.equal(await invoke('state', desktop), 200);
  assert.equal(await invoke('confirm', desktop), 200);
  assert.deepEqual(calls, ['me','test-operation']);
  assert.equal(checks(), 0);
});

test('invalid, non-interactive, revoked or remote peers cannot fall through to legacy admission', async () => {
  const {desktop,invoke,calls,checks} = fixture();
  for (const peer of [null, {}, {...desktop, principal:{kind:'guest'}},
    {...desktop, interactions:'none'}, {...desktop, signal:AbortSignal.abort()}]) {
    assert.equal(await invoke('confirm', peer), 403);
  }
  assert.equal(await invoke('state', desktop, {remote:'192.168.0.2'}), 403);
  assert.equal(await invoke('confirm', desktop, {headers:{origin:'https://example.org'}}), 403);
  assert.equal(await invoke('confirm', desktop, {headers:{'sec-fetch-site':'cross-site'}}), 403);
  assert.deepEqual(calls, []);
  assert.equal(checks(), 0);
});

test('DSH 0.2 two-argument handler still uses the original browser session', async () => {
  const {invoke,calls,checks} = fixture();
  assert.equal(await invoke('state'), 200);
  assert.deepEqual(calls, ['me']);
  assert.equal(checks(), 1);
});
