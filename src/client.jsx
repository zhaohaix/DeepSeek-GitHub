import React,{useState,useEffect,useCallback,useRef} from 'react';
import {mergeConnectionState} from './session-state.mjs';
import {oauthRegistrationUrl,oauthHomepage} from './oauth-setup.mjs';
import {ReleaseEditor} from './release-editor.jsx';
import css from './style.css';
import {BrowserSearch} from './browser-search.jsx';
import {DeleteRepositoryLink} from './delete-link.jsx';
import {NewRepositoryForm} from './new-repository.jsx';
import {RepositoryNameField} from './repository-name-field.jsx';
export const name='github-connect-ui';
export const inject=['slots'];
const API='/dsh-github/api/';
async function call(name,{method='GET',body,headers,signal}={}){const r=await fetch(API+name,{method,headers:body instanceof File?headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:body instanceof File?body:JSON.stringify(body),signal});let data;try{data=await r.json();}catch{throw Error('GitHub 连接服务返回异常，请检查插件是否启用。');}if(!r.ok)throw Error(data.error??'请求失败。');return data;}
const post=(name,body={})=>call(name,{method:'POST',body});
export function GitHubIcon({size=20}){return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.76-.24.76-.54v-2.09c-3.13.68-3.79-1.33-3.79-1.33-.51-1.29-1.25-1.63-1.25-1.63-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.93.1-.73.39-1.22.71-1.5-2.5-.29-5.13-1.25-5.13-5.54 0-1.22.44-2.22 1.16-3-.12-.28-.5-1.42.11-2.95 0 0 .95-.3 3.08 1.15a10.7 10.7 0 0 1 5.61 0c2.14-1.45 3.08-1.15 3.08-1.15.61 1.53.23 2.67.11 2.95.73.78 1.16 1.78 1.16 3 0 4.3-2.63 5.25-5.14 5.53.4.35.76 1.03.76 2.08v3.08c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z"/></svg>;}
const kindLabel={create_repository:'创建仓库',commit_files:'提交文件',create_release:'发布版本',upload_asset:'上传程序附件'};
const statusLabel={pending:'待确认',checking:'检查账号中',running:'正在执行',completed:'已完成',failed:'失败',cancelled:'已取消',expired:'已过期'};
const sizeLabel=n=>n>=1024**2?(n/1024**2).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B';
function Field({label,children}){return <label className="gh-field"><span>{label}</span>{children}</label>;}
function OAuthSetup({clientId, busy, onSave}) {
  const [copyStatus, setCopyStatus] = useState('');
  async function copy(label, value) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(label + '已复制');
    } catch {
      setCopyStatus('自动复制失败，请长按或选中地址手动复制。');
    }
  }
  return <details open={!clientId} className="gh-connect gh-oauth-setup">
    <summary>{clientId ? 'GitHub 登录配置（已配置）' : '首次登录？配置你的 GitHub OAuth App'}</summary>
    <p>首次使用请在自己的 GitHub 账号下注册一次。已经有启用了设备流的 OAuth App？直接用原来的 Client ID，同一个 ID 可在电脑和手机上使用。</p>
    <ol className="gh-oauth-steps">
      <li>
        <a href={oauthRegistrationUrl} target="_blank" rel="noreferrer">打开 GitHub OAuth App 注册页</a>，登录你的 GitHub 账号。
      </li>
      <li>
        按下面的示例填写表单，再点击 GitHub 的「注册应用」。
        <ul>
          <li><strong>应用名称</strong>可填 <code>DeepSeek GitHub Studio</code>，也可以取自己的名字。</li>
          <li><strong>主页 URL</strong>填插件的仓库地址。
            <div className="gh-oauth-value"><code>{oauthHomepage}</code>
              <button type="button" onClick={()=>copy('主页 URL', oauthHomepage)}>复制主页 URL</button>
            </div>
          </li>
          <li><strong>应用描述</strong>可留空。</li>
          <li><strong>重定向 URI</strong>填和主页 URL 一样的仓库地址。通配符匹配保持关闭。
            <div className="gh-oauth-value"><code>{oauthHomepage}</code>
              <button type="button" onClick={()=>copy('重定向 URI', oauthHomepage)}>复制重定向 URI</button>
            </div>
          </li>
          <li>勾选<strong>启用设备流（Enable Device Flow）</strong>。</li>
        </ul>
      </li>
      <li>注册后，在 GitHub 应用详情里复制 <strong>Client ID</strong>，粘贴到下方并保存。再点「登录 GitHub」，在 GitHub 授权页输入插件显示的设备码并确认。</li>
    </ol>
    {copyStatus && <p role="status">{copyStatus}</p>}
    <p>只需填写 Client ID，无需生成 Client Secret。</p>
    <form className="gh-form" onSubmit={event=>{
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      onSave(form.get('clientId').trim());
    }}>
      <Field label="OAuth App Client ID">
        <input name="clientId" required maxLength={120} defaultValue={clientId ?? ''}
          autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="粘贴你的 Client ID" />
      </Field>
      <button disabled={busy}>保存应用配置</button>
    </form>
  </details>;
}
function Empty({title,children}){return <div className="gh-empty"><GitHubIcon size={30}/><strong>{title}</strong><p>{children}</p></div>;}
function Operation({op,assets,onConfirm,onReject,busy}){const a=op.args,attachment=assets.find(f=>f.id===a.assetId);return <article className="gh-operation">
  <div className="gh-row"><strong>{kindLabel[op.kind]}</strong><span className={'gh-badge '+(op.status==='completed'?'gh-success':op.status==='failed'?'gh-failed':'')}>{statusLabel[op.status]??op.status}</span></div>
  <div className="gh-target">{op.kind==='create_repository'?`${op.account}/${a.name}`:`${a.owner}/${a.repo}`}</div>
  {op.kind==='create_repository'&&<p>可见性：<strong>{a.private?'私有':'公开，所有人可见'}</strong><br/>{a.description}</p>}
  {op.kind==='commit_files'&&<><p>目标分支：{a.branch}<br/>提交说明：{a.message}</p>{a.files.map(f=><details key={f.path}><summary>{f.path}</summary><pre>{f.content}</pre></details>)}</>}
  {op.kind==='create_release'&&<><p>标题：{a.name}<br/>版本：{a.tag_name}　目标：{a.target_commitish}<br/>{a.draft?'保存为草稿':'正式发布'}{a.prerelease?' · 预发布':''}</p><details open><summary>更新说明</summary><pre>{a.body||'未填写'}</pre></details></>}
  {op.kind==='upload_asset'&&<p>Release：{a.releaseId}<br/>附件：{attachment?.name??a.assetId} {attachment&&`（${sizeLabel(attachment.size)}）`}</p>}
  {op.error&&<p className="gh-error">{op.error}<br/>{op.message}</p>}
  {op.result?.html_url&&<a href={op.result.html_url} target="_blank" rel="noreferrer">在 GitHub 查看</a>}
  {op.result?.browser_download_url&&<a href={op.result.browser_download_url} target="_blank" rel="noreferrer">下载已发布的附件</a>}
  {op.status==='pending'&&<div className="gh-actions"><button className="gh-primary" disabled={busy} onClick={()=>onConfirm(op.id)}>确认{kindLabel[op.kind]}</button><button disabled={busy} onClick={()=>onReject(op.id)}>取消</button></div>}
</article>;}

export function GitHubSettings(){
  const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(''),[tab,setTab]=useState('repos'),[repositories,setRepositories]=useState([]),[page,setPage]=useState(1),[hasMore,setHasMore]=useState(false),[selected,setSelected]=useState(null),[ref,setRef]=useState(''),[folder,setFolder]=useState(''),[content,setContent]=useState(null),[releases,setReleases]=useState([]),[create,setCreate]=useState(false),[uploadProgress,setUploadProgress]=useState(''),[editorBusy,setEditorBusy]=useState(false);
  const active=useRef(true),selection=useRef(null),releasesSeq=useRef(0);selection.current=selected;
  const refresh=useCallback(async()=>{const s=await call('state');if(active.current)setState(prev=>mergeConnectionState(prev,s));return s;},[]);
  useEffect(()=>{active.current=true;let running=false;const poll=async()=>{if(running)return;running=true;try{await refresh();}catch(e){if(active.current)setError(e.message);}finally{running=false;}};poll();const t=setInterval(poll,4000);return()=>{active.current=false;clearInterval(t);};},[refresh]);
  const act=async(label,fn)=>{setBusy(label);setError('');try{await fn();await refresh();}catch(e){setError(e.message);}finally{setBusy('');}};
  const listRepos=async(next=1)=>{const result=await call('repos?page='+next);setRepositories(old=>next===1?result.repositories:[...old,...result.repositories]);setPage(next);setHasMore(result.hasMore);};
  useEffect(()=>{if(state?.user?.id)listRepos().catch(e=>setError(e.message));else{setRepositories([]);setSelected(null);setContent(null);}},[state?.user?.id]);
  const openRepo=async r=>{setSelected(r);setRef(r.default_branch);setFolder('');setContent(null);setReleases([]);await read(r,'',r.default_branch);};
  const read=async(r,p,branch=ref)=>{const data=await call('contents?'+new URLSearchParams({owner:r.owner,repo:r.name,path:p,ref:branch}));if(selection.current?.full_name===r.full_name){setFolder(p);setContent(data);}};
  const loadReleases=async(r=selected)=>{if(!r)return;const seq=++releasesSeq.current;const rows=await call('releases?'+new URLSearchParams({owner:r.owner,repo:r.name}));if(seq===releasesSeq.current&&selection.current?.full_name===r.full_name)setReleases(rows);};
  const prepare=async(kind,args)=>{await post('prepare',{kind,args});setTab('operations');};
  const pending=state?.operations?.filter(o=>o.status==='pending').length??0;
  const login=state?.login??{},logged=!!state?.user;
  const confirm=id=>act('正在执行操作',async()=>{const result=await post('confirm',{id});if(result.status==='failed')throw Error(result.error);if(selected)await loadReleases();});
  return <div className="dsh-github"><style>{css}</style>
    <header className="gh-header"><div className="gh-title"><GitHubIcon size={26}/><h2>GitHub</h2></div>{!logged&&<button className="gh-primary" disabled={!!busy||['preparing','waiting'].includes(login.state)} onClick={()=>act('正在连接',()=>post('auth/start'))}>{login.state==='preparing'?'正在准备登录…':login.state==='waiting'?'等待授权…':'登录 GitHub'}</button>}</header>
    <p className="gh-intro">连接你的账号，在聊天中浏览仓库、提交代码和发布程序。</p>
    {state&&!logged&&<OAuthSetup clientId={state.clientId} busy={!!busy}
      onSave={clientId=>act('正在保存',()=>post('auth/configure',{clientId}))}/>}
    {error&&<div role="alert" className="gh-errorbox">{error}<button aria-label="关闭提示" onClick={()=>setError('')}>×</button></div>}
    {state?.user&&state.errorKind&&state.errorKind!=='auth'&&<p role="status" className="gh-muted">GitHub 暂时不可用（{state.error}），已保留当前界面状态并自动重试。</p>}
    {state?.hasCredential&&!logged&&<button disabled={!!busy} onClick={()=>act('正在清除本地连接',()=>post('auth/logout'))}>清除本地连接</button>}
    {!state&&<p role="status" className="gh-muted">正在检查连接…</p>}
    {logged?<section className="gh-account"><img src={state.user.avatar_url} alt=""/><div><strong>{state.user.name||state.user.login}</strong><span>@{state.user.login} <i/> 已连接</span></div><button disabled={!!busy} onClick={()=>act('正在断开',()=>post('auth/logout'))}>断开连接</button></section>:<section className="gh-connect"><strong>连接你的 GitHub 账号</strong><p>点击右上方登录，在 GitHub 官方页面完成授权。请在 GitHub 官方授权页输入设备代码。</p>{login.state==='waiting'&&<div className="gh-device"><span>在授权页面输入设备代码</span><strong>{login.code||'正在获取…'}</strong><a href="https://github.com/login/device" target="_blank" rel="noreferrer">打开 GitHub 授权页面</a></div>}{['preparing','waiting'].includes(login.state)&&<><p role="status" className="gh-muted">{login.message||'授权有效期内遇到短暂网络故障会自动重试。'}</p><button disabled={!!busy} onClick={()=>act('正在取消登录',()=>post('auth/cancel'))}>取消本次登录</button></>}{login.state==='preparing'&&<p role="status">正在请求 GitHub 设备授权，请稍候…</p>}{state?.error&&!logged&&!['preparing','waiting','error'].includes(login.state)&&<p className="gh-error">{state.error}</p>}{login.state==='error'&&<p className="gh-error">{login.message}</p>}</section>}
    <BrowserSearch apiCall={call} accountId={state?.user?.id}/>
    {pending>0&&tab!=='operations'&&<button className="gh-pending" onClick={()=>setTab('operations')}>{pending} 项操作等待确认，点击预览</button>}
    <nav className="gh-tabs" aria-label="GitHub 功能">{[['repos','仓库'],['releases','程序发布'],['operations',`操作记录${pending?' ('+pending+')':''}`]].map(([id,label])=><button key={id} aria-current={tab===id?'page':undefined} onClick={()=>{setTab(id);if(id==='releases'&&selected)act('正在读取版本',()=>loadReleases());}}>{label}</button>)}<button className="gh-refresh-repos" disabled={!logged||!!busy} onClick={()=>act('正在刷新仓库',()=>listRepos(1))}>{busy==='正在刷新仓库'?'刷新中…':'刷新库'}</button></nav>
    {tab==='repos'&&(!logged?<Empty title="登录后查看仓库">选择你的项目，让 DeepSeek 阅读和分析代码。</Empty>:<>
      <div className="gh-row gh-section-title"><h3>{selected?'仓库文件':'我的仓库'}</h3><div className="gh-actions"><button disabled={!!busy} onClick={()=>act('正在刷新',()=>listRepos())}>刷新</button><button onClick={()=>setCreate(!create)}>新建仓库</button></div></div>
      {create&&<NewRepositoryForm busy={!!busy} apiCall={post} upload={file=>call('upload',{method:'POST',body:file,headers:{'x-file-name':encodeURIComponent(file.name),'x-file-purpose':'intro','Content-Type':'application/octet-stream'}})} onPrepare={args=>act('正在准备仓库',()=>prepare('create_repository',args))}/>}
      {selected?<><button className="gh-back" onClick={()=>{setSelected(null);setContent(null);}}>‹ 返回仓库列表</button><div className="gh-repo-heading"><a href={selected.html_url} target="_blank" rel="noreferrer">{selected.full_name}</a><span className="gh-badge">{selected.private?'私有':'公开'}</span><DeleteRepositoryLink repo={selected} login={state.user.login} disabled={!!busy}/></div><form className="gh-branch" onSubmit={e=>{e.preventDefault();act('正在读取文件',()=>read(selected,'',ref));}}><label>分支 <input value={ref} onChange={e=>setRef(e.target.value)} aria-label="分支"/></label><button disabled={!!busy}>切换</button></form><div className="gh-breadcrumb">/{folder}{folder&&<button onClick={()=>act('正在读取目录',()=>read(selected,folder.split('/').slice(0,-1).join('/')))}>上一级</button>}</div>{content?.kind==='directory'?<div className="gh-files">{[...content.entries].sort((a,b)=>(a.type==='dir'?0:1)-(b.type==='dir'?0:1)||a.name.localeCompare(b.name)).map(f=><button key={f.path} onClick={()=>act('正在读取文件',()=>read(selected,f.path))}><span aria-hidden="true">{f.type==='dir'?'▸':'⌑'}</span><span>{f.name}</span><small>{f.type==='dir'?'文件夹':sizeLabel(f.size)}</small></button>)}</div>:content?.kind==='file'?<pre className="gh-code">{content.content}</pre>:<p className="gh-muted">正在读取…</p>}</>:<div className="gh-repositories">{repositories.length?repositories.map(r=><button className="gh-repo" key={r.full_name} onClick={()=>act('正在读取仓库',()=>openRepo(r))}><div className="gh-row"><strong>{r.full_name}</strong><span className="gh-badge">{r.private?'私有':'公开'}</span></div>{r.description&&<p>{r.description}</p>}<small>{r.default_branch}</small></button>):<Empty title="还没有可显示的仓库">可以新建一个项目，或检查账号是否具有访问权限。</Empty>}{hasMore&&<button disabled={!!busy} onClick={()=>act('正在读取仓库',()=>listRepos(page+1))}>加载更多</button>}</div>}
    </>)}
    {tab==='releases'&&(!logged?<Empty title="发布你的第一个版本">登录后，把安装包或压缩包发布到自己的仓库。</Empty>:<>
      <h3>发布到仓库</h3><select aria-label="发布目标仓库" value={selected?.full_name??''} onChange={e=>{const r=repositories.find(r=>r.full_name===e.target.value);releasesSeq.current++;setSelected(r??null);setRef(r?.default_branch??'');setReleases([]);if(r)act('正在读取版本',()=>loadReleases(r));}}><option value="">请选择仓库</option>{repositories.filter(r=>r.owner===state.user.login).map(r=><option key={r.full_name}>{r.full_name}</option>)}</select>
      {selected&&<><form className="gh-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);act('正在准备版本',()=>prepare('create_release',{owner:selected.owner,repo:selected.name,tag_name:f.get('tag'),name:f.get('title')||f.get('tag'),body:f.get('body'),target_commitish:f.get('branch'),draft:f.get('draft')==='on',prerelease:f.get('prerelease')==='on'}));}}><div className="gh-grid"><Field label="版本标签"><input name="tag" placeholder="v1.0.0" required/></Field><Field label="目标分支"><input key={selected.full_name} name="branch" defaultValue={selected.default_branch} required/></Field></div><ReleaseEditor key={selected.full_name} repo={selected} apiCall={post} onBusyChange={setEditorBusy}/><div className="gh-actions"><label className="gh-check"><input type="checkbox" name="draft"/>草稿</label><label className="gh-check"><input type="checkbox" name="prerelease"/>预发布</label></div><button className="gh-primary" disabled={!!busy||editorBusy}>预览发布版本</button></form><div className="gh-row"><h3>已有版本</h3><button disabled={!!busy} onClick={()=>act('正在刷新版本',()=>loadReleases())}>刷新</button></div>{releases.length?releases.map(r=><div className="gh-release" key={r.id}><a href={r.html_url} target="_blank" rel="noreferrer"><strong>{r.name||r.tag_name}</strong></a><small>{r.tag_name}{r.draft?' · 草稿':''}</small>{r.assets.map(f=><a className="gh-download" key={f.id} href={f.browser_download_url} target="_blank" rel="noreferrer">↓ {f.name} <small>{sizeLabel(f.size)}</small></a>)}{state.attachments.length>0&&<form className="gh-asset-publish" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);act('正在准备附件',()=>prepare('upload_asset',{owner:selected.owner,repo:selected.name,releaseId:r.id,assetId:f.get('asset')}));}}><select name="asset" aria-label="选择已暂存的附件">{state.attachments.map(a=><option key={a.id} value={a.id}>{a.name}（{sizeLabel(a.size)}）</option>)}</select><button disabled={!!busy}>预览上传</button></form>}</div>):<p className="gh-muted">这个仓库尚无 Release。</p>}</>}
      <section className="gh-attachments"><div className="gh-row"><h3>待发布附件</h3><label className={'gh-upload '+(busy?'gh-disabled':'')}>选择安装包<input type="file" disabled={!!busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;if(file.size>=2*1024**3){setError('附件必须小于 2 GiB。');return;}act('正在暂存附件',async()=>{setUploadProgress('正在保存 '+file.name+'（'+sizeLabel(file.size)+'）');try{await call('upload',{method:'POST',body:file,headers:{'x-file-name':encodeURIComponent(file.name),'Content-Type':'application/octet-stream'}});}finally{setUploadProgress('');}});}}/></label></div><p className="gh-muted">支持已有的 .exe、.msi、.apk、.zip 等文件。选择后先暂存到本机，确认上传后才会发布到 GitHub。</p>{uploadProgress&&<p role="status">{uploadProgress}</p>}{state.attachments.map(a=><div className="gh-attachment" key={a.id}><div><strong>{a.name}</strong><small>{sizeLabel(a.size)}</small></div><button disabled={!!busy} onClick={()=>act('正在移除附件',()=>post('attachment/remove',{id:a.id}))}>移除</button></div>)}</section>
    </>)}
    {tab==='operations'&&<>{state?.operations?.length?state.operations.map(op=><Operation key={op.id} op={op} assets={state.attachments} busy={!!busy} onConfirm={confirm} onReject={id=>act('正在取消',()=>post('reject',{id}))}/>):<Empty title="暂无操作">让 DeepSeek 准备提交或发布后，在这里预览并确认。</Empty>}<p className="gh-muted">待确认操作 30 分钟后过期；重启插件后需重新准备。</p></>}
    {busy&&<div className="gh-working" role="status"><span/>{busy}…</div>}
    <footer className="gh-footer">发布前请核对公开范围和文件内容。私有代码交给模型分析前，请确认可以发送给当前模型服务。</footer>
  </div>;
}

export function apply(ctx){
  ctx.slots.inject('settings.section',()=>ctx.slots.register({name:'settings.section',id:'github-connect',order:35,label:'GitHub'},()=>React.createElement(GitHubSettings)));
  ctx.slots.inject('settings.section.icon',()=>ctx.slots.register({name:'settings.section.icon',id:'github-connect'},props=>React.createElement(GitHubIcon,{size:props?.size??20})));
}
