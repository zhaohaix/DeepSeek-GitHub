import React, {useEffect, useRef, useState} from 'react';

function usePage(apiCall, route, params) {
  const url = route + '?' + new URLSearchParams(params);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    apiCall(url, {signal: controller.signal}).then(
      data => { if (!controller.signal.aborted) setResult({url, attempt, data}); },
      error => { if (!controller.signal.aborted) setResult({url, attempt, error: error.message}); }
    );
    return () => controller.abort();
  }, [apiCall, url, attempt]);
  const current = result?.url === url && result.attempt === attempt ? result : null;
  return {...current, loading: !current, retry: () => setAttempt(value => value + 1)};
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', {dateStyle: 'medium', timeStyle: 'short'});
function dateLabel(value) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? dateFormat.format(ms) : '时间未知';
}

function repositoryUrl(repo) {
  return 'https://github.com/' + encodeURIComponent(repo.owner) + '/' + encodeURIComponent(repo.name);
}

function ResultStatus({result, label}) {
  if (result.loading) return <p className="gh-muted" role="status">{label}…</p>;
  if (!result.error) return null;
  return <div className="gh-feedback-error">
    <p className="gh-error" role="alert">{result.error}</p>
    <button type="button" onClick={result.retry}>重试</button>
  </div>;
}

function PageButtons({result, page, setPage}) {
  if (!result.data && page === 1) return null;
  return <div className="gh-feedback-pages">
    <button type="button" disabled={page === 1 || result.loading} onClick={() => setPage(page - 1)}>上一页</button>
    <span>第 {page} 页</span>
    <button type="button" disabled={!result.data?.hasMore || result.loading} onClick={() => setPage(page + 1)}>下一页</button>
  </div>;
}

function FocusHeading({children}) {
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <h4 ref={heading} tabIndex={-1}>{children}</h4>;
}

export function RepositorySearchResults({apiCall, query, sort, onClose}) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  return <section className="gh-feedback" aria-label="插件内仓库搜索">
    <header className="gh-feedback-header">
      <h3>仓库搜索结果</h3>
      <button type="button" onClick={onClose}>关闭搜索结果</button>
    </header>
    <div hidden={!!selected}>
      <RepositoryMatches apiCall={apiCall} query={query} sort={sort} page={page} setPage={setPage} onSelect={setSelected}/>
    </div>
    {selected && <RepositoryFeedback key={selected.full_name} apiCall={apiCall} repo={selected} onBack={() => setSelected(null)}/>}
  </section>;
}

function RepositoryMatches({apiCall, query, sort, page, setPage, onSelect}) {
  const result = usePage(apiCall, 'search/repositories', {query, sort, page});
  const data = result.data;
  return <>
    <p className="gh-feedback-query">{query}</p>
    <ResultStatus result={result} label="正在搜索仓库"/>
    {data?.incomplete_results && <p className="gh-muted">GitHub 返回了部分结果。</p>}
    {data && (data.results.length ? <ul className="gh-feedback-list">
      {data.results.map((repo) => <li className="gh-feedback-item" key={repo.full_name}>
        <div className="gh-feedback-header">
          <a href={repositoryUrl(repo)} target="_blank" rel="noreferrer"><strong>{repo.full_name}</strong></a>
          <button type="button" onClick={() => onSelect(repo)}>看评论</button>
        </div>
        {repo.description && <p>{repo.description}</p>}
        <small>{[repo.language, '★ ' + repo.stars, repo.archived ? '已归档' : null].filter(Boolean).join(' · ')}</small>
      </li>)}
    </ul> : <p className="gh-muted">这一页没有匹配的公开仓库。</p>)}
    <PageButtons result={result} page={page} setPage={setPage}/>
  </>;
}

function RepositoryFeedback({apiCall, repo, onBack}) {
  const [kind, setKind] = useState('issue');
  const [state, setState] = useState('all');
  const [page, setPage] = useState(1);
  const [thread, setThread] = useState(null);
  const identity = {owner: repo.owner, repo: repo.name};
  // Preserve the list and its loaded page while reading one conversation.
  const result = usePage(apiCall, 'repository/threads', {...identity, kind, state, page});
  const data = result.data;
  const listUrl = repositoryUrl(repo) + (kind === 'pr' ? '/pulls' : '/issues');
  return <>
    <div hidden={!!thread}>
      <button type="button" className="gh-back" onClick={onBack}>‹ 返回搜索结果</button>
      <FocusHeading>{repo.full_name} 的评论</FocusHeading>
      <div className="gh-feedback-filters">
        <div className="gh-actions" aria-label="话题类型" role="group">
          <button type="button" aria-pressed={kind === 'issue'} onClick={() => { setKind('issue'); setPage(1); }}>Issues</button>
          <button type="button" aria-pressed={kind === 'pr'} onClick={() => { setKind('pr'); setPage(1); }}>Pull Requests</button>
        </div>
        <label>状态 <select value={state} onChange={event => { setState(event.target.value); setPage(1); }}>
          <option value="all">全部</option><option value="open">开放</option><option value="closed">已关闭</option>
        </select></label>
      </div>
      <ResultStatus result={result} label="正在读取话题"/>
      {data?.incomplete && <p className="gh-muted">GitHub 返回了部分话题，完整列表可在 GitHub 查看。</p>}
      {data && (data.threads.length ? <ul className="gh-feedback-list">
        {data.threads.map(item => <li className="gh-feedback-item" key={item.number}>
          <button type="button" className="gh-thread-button" onClick={() => setThread(item)}>
            <strong>#{item.number} {item.title}</strong>
            <small>{item.state === 'open' ? '开放' : '已关闭'} · {item.comments ?? '—'} 条回复 · 更新于 {dateLabel(item.updatedAt)}</small>
          </button>
        </li>)}
      </ul> : <p className="gh-muted">这一页没有符合条件的话题。</p>)}
      <PageButtons result={result} page={page} setPage={setPage}/>
      <a href={listUrl} target="_blank" rel="noreferrer">在 GitHub 查看话题列表 ↗</a>
    </div>
    {thread && <ThreadConversation apiCall={apiCall} identity={identity} kind={kind} thread={thread} onBack={() => setThread(null)}/>}
  </>;
}

function ThreadConversation({apiCall, identity, kind, thread, onBack}) {
  const [page, setPage] = useState(1);
  const params = {...identity, number: thread.number};
  const detail = usePage(apiCall, 'repository/thread', {...params, kind});
  const replies = usePage(apiCall, 'repository/comments', {...params, page});
  return <div className="gh-thread">
    <button type="button" className="gh-back" onClick={onBack}>‹ 返回话题列表</button>
    <FocusHeading>#{thread.number} {thread.title}</FocusHeading>
    <a href={thread.url} target="_blank" rel="noreferrer">在 GitHub 查看原文 ↗</a>
    <ResultStatus result={detail} label="正在加载原帖"/>
    {detail.data && <Comment item={detail.data} original/>}
    <h5>回复</h5>
    <ResultStatus result={replies} label="正在加载回复"/>
    {replies.data && (replies.data.comments.length ? <ul className="gh-feedback-list">
      {replies.data.comments.map(item => <li key={item.id}><Comment item={item}/></li>)}
    </ul> : <p className="gh-muted">这一页没有回复。</p>)}
    <PageButtons result={replies} page={page} setPage={setPage}/>
  </div>;
}

function Comment({item, original = false}) {
  return <article className="gh-feedback-item">
    <small>{original && '原帖 · '}{item.author ? '@' + item.author : '未知作者'} · {dateLabel(item.createdAt)}</small>
    <p className="gh-feedback-body">{item.body || '没有正文。'}</p>
  </article>;
}
