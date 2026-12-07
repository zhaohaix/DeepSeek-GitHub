import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routes, API} from '../src/http.mjs';
import {GitHub} from '../src/core.mjs';
import {listRepositoryThreads,readRepositoryThread,listRepositoryComments} from '../src/repository-threads.mjs';

const target = {owner: 'acme', repo: 'tools'};
const apiOrigin = 'https://api.github.com';
const thread = {
  repository_url: apiOrigin + '/repos/acme/tools',
  number: 42, title: 'Cannot open an exported file', state: 'closed', comments: 2,
  updated_at: '2026-12-01T10:00:00Z', created_at: '2026-11-30T10:00:00Z',
  user: {login: 'reporter'}, body: 'Steps to reproduce'
};

test('Issue and PR lists use scoped searches, order by activity, and reject mismatching rows', async () => {
  const queries = [];
  const pull = {...thread, number: 43, pull_request: {}};
  const api = {async request(route) {
    const url = new URL(route, apiOrigin);
    assert.equal(url.pathname, '/search/issues');
    queries.push(url.searchParams);
    return {total_count: 62, incomplete_results: false,
      items: [thread, pull, {...thread, number: 44, repository_url: apiOrigin + '/repos/acme/other'}]};
  }};
  const issues = await listRepositoryThreads(api, {...target, kind: 'issue', state: 'closed', page: '2'});
  const pulls = await listRepositoryThreads(api, {...target, kind: 'pr'});
  assert.equal(queries[0].get('q'), 'repo:acme/tools is:issue is:closed');
  assert.equal(queries[0].get('sort'), 'updated');
  assert.equal(queries[0].get('order'), 'desc');
  assert.equal(queries[0].get('page'), '2');
  assert.deepEqual(issues.threads.map(item => item.number), [42]);
  assert.equal(issues.incomplete, true);
  assert.equal(issues.hasMore, true);
  assert.equal(pulls.threads[0].url, 'https://github.com/acme/tools/pull/43');
});

test('thread bodies and replies are loaded independently, with Link-based reply pagination', async () => {
  const paths = [];
  const api = new GitHub({auth: {async token() { return 'fixture'; }}, async fetchImpl(url, options) {
    const parsed = new URL(url);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    paths.push(parsed.pathname);
    if (parsed.pathname.endsWith('/comments')) {
      assert.equal(parsed.searchParams.get('page'), '2');
      return Response.json([{id: 1, user: null, body: '<b>sample text</b>'}], {headers: {
        link: '<https://api.github.com/repositories/1/issues/42/comments?page=3>; rel="next"'
      }});
    }
    return Response.json(thread);
  }});
  const body = await readRepositoryThread(api, {...target, kind: 'issue', number: '42'});
  assert.equal(body.author, 'reporter');
  assert.equal(body.body, 'Steps to reproduce');
  const replies = await listRepositoryComments(api, {...target, number: '42', page: '2'});
  assert.equal(replies.hasMore, true);
  assert.equal(replies.comments[0].author, null);
  assert.equal(replies.comments[0].body, '<b>sample text</b>');
  assert.deepEqual(paths, ['/repos/acme/tools/issues/42', '/repos/acme/tools/issues/42/comments']);
  await assert.rejects(() => readRepositoryThread(api, {...target, kind: 'pr', number: '42'}), /不一致/);
});

test('the new routes retain the browser admission guard, GET-only access and input checks', async () => {
  let upstream = 0;
  const browserPeer = {};
  const handlers = routes({api: {async request() { upstream++; return {total_count: 0, items: []}; }},
    connection: () => ({browserPeer, admit: req => ({peer: req.authorized ? browserPeer : null})})});
  const invoke = async (path, qs, method, authorized) => {
    const route = handlers.find(item => item.path === API + path);
    let status, body;
    await route.handler({url: route.path + '?' + qs, method, headers: {}, authorized}, {
      writeHead(code) { status = code; },
      end(data) { body = JSON.parse(data); }
    });
    return {status, body};
  };
  assert.equal((await invoke('search/repositories', 'query=tools', 'GET', false)).status, 403);
  assert.equal((await invoke('repository/comments', '', 'POST', true)).status, 405);
  assert.equal((await invoke('repository/comments', 'owner=acme&repo=tools&number=%2e%2e', 'GET', true)).status, 400);
  assert.equal((await invoke('repository/threads', 'owner=acme&repo=tools&kind=invalid', 'GET', true)).status, 400);
  assert.equal(upstream, 0);
  assert.deepEqual((await invoke('search/repositories', 'query=tools', 'GET', true)).body.results, []);
  assert.equal(upstream, 1);
});
