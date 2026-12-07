import {repoPath} from './core.mjs';

const pageSize = 20;
const allowedStates = new Set(['all', 'open', 'closed']);

function positiveInteger(value, label) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value))) {
    throw new Error(label + '无效。');
  }
  return Number(value);
}

function threadKind(value) {
  if (value === 'issue' || value === 'pr') return value;
  throw new Error('话题类型无效。');
}

function repoUrl(path) {
  return 'https://github.com' + path.slice('/repos'.length);
}

function bodyText(value) {
  if (typeof value !== 'string') return '';
  return value.length > 65536 ? value.slice(0, 65536) + '\n…（更多内容请查看 GitHub 原文）' : value;
}

function threadSummary(row, path, kind, number) {
  return {
    number,
    title: row.title,
    state: row.state,
    comments: Number.isInteger(row.comments) ? row.comments : null,
    updatedAt: row.updated_at,
    url: repoUrl(path) + (kind === 'pr' ? '/pull/' : '/issues/') + number
  };
}

export async function listRepositoryThreads(api, args) {
  const path = repoPath(args);
  const kind = threadKind(args.kind);
  const state = args.state ?? 'all';
  if (!allowedStates.has(state)) throw new Error('话题状态无效。');
  const page = positiveInteger(args.page ?? 1, '页码');
  if ((page - 1) * pageSize >= 1000) throw new Error('只能查看搜索结果的前 1000 项。');
  const repository = path.slice('/repos/'.length);
  const query = 'repo:' + repository + ' is:' + kind + (state === 'all' ? '' : ' is:' + state);
  const params = new URLSearchParams({q: query, sort: 'updated', order: 'desc', page, per_page: pageSize});
  const result = await api.request('/search/issues?' + params);
  if (!Array.isArray(result.items) || !Number.isFinite(result.total_count)) {
    throw new Error('GitHub 话题列表格式异常。');
  }
  // The search index must not redirect this view to another repository or topic type.
  const expectedRepo = ('https://api.github.com' + path).toLowerCase();
  const threads = result.items
    .filter(row => row?.repository_url?.toLowerCase() === expectedRepo &&
      Boolean(row.pull_request) === (kind === 'pr') && Number.isSafeInteger(row.number) && row.number > 0)
    .map(row => threadSummary(row, path, kind, row.number));
  return {
    threads, page,
    incomplete: result.incomplete_results === true || threads.length < result.items.length,
    hasMore: page * pageSize < Math.min(result.total_count, 1000)
  };
}

export async function readRepositoryThread(api, args) {
  const path = repoPath(args);
  const kind = threadKind(args.kind);
  const number = positiveInteger(args.number, '话题编号');
  const row = await api.request(path + '/issues/' + number);
  if (row?.number !== number || Boolean(row.pull_request) !== (kind === 'pr')) {
    throw new Error('GitHub 返回的话题与所选话题不一致。');
  }
  return {
    ...threadSummary(row, path, kind, number),
    author: row.user?.login ?? null,
    createdAt: row.created_at,
    body: bodyText(row.body)
  };
}

export async function listRepositoryComments(api, args) {
  const path = repoPath(args);
  const number = positiveInteger(args.number, '话题编号');
  const page = positiveInteger(args.page ?? 1, '页码');
  const params = new URLSearchParams({page, per_page: pageSize});
  const response = await api.request(path + '/issues/' + number + '/comments?' + params, {raw: true});
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('GitHub 回复列表格式异常。');
  return {
    page,
    hasMore: /(?:^|;)\s*rel="next"/i.test(response.headers.get('link') ?? ''),
    comments: rows.map(row => ({
      id: row.id,
      author: row.user?.login ?? null,
      createdAt: row.created_at,
      body: bodyText(row.body)
    }))
  };
}
