import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {once} from 'node:events';
import {createTransport,networkFailure} from '../src/network.mjs';
import {parseWindowsProxy,windowsProxyFor} from '../src/windows-proxy.mjs';

test('Windows 固定代理按协议选择并遵循绕过列表，自动配置不被覆盖',()=>{
 const registry='    ProxyEnable REG_DWORD 0x1\r\n    ProxyServer REG_SZ http=127.0.0.1:7897;https=127.0.0.1:7898\r\n    ProxyOverride REG_SZ <local>;*.example.com;api.github.com:443';
 const config=parseWindowsProxy(registry);
 assert.equal(windowsProxyFor(config,'https://github.com/login/device'),'http://127.0.0.1:7898/');
 assert.equal(windowsProxyFor(config,'http://github.com/'),'http://127.0.0.1:7897/');
 for(const url of ['https://api.github.com/user','https://x.example.com/','https://intranet/','https://127.0.0.2/']){
  assert.equal(windowsProxyFor(config,url),undefined);
 }
 assert.equal(parseWindowsProxy(registry.replace('0x1','0x0')),undefined);
 assert.equal(parseWindowsProxy(registry+'\n    AutoConfigURL REG_SZ https://example.com/proxy.pac'),undefined);
});

test('无显式代理时读取并复用 Windows 系统代理，显式配置优先',async()=>{
 let reads=0;
 const readSystemProxy=async()=>{reads++;return {https:'http://127.0.0.1:7897/',bypass:['api.github.com']};};
 const fetchImpl=async(_url,options)=>options.dispatcher;
 const transport=createTransport({env:{},readSystemProxy,fetchImpl});
 const explicit=createTransport({env:{DSH_GITHUB_PROXY:'http://127.0.0.1:7898'},readSystemProxy,fetchImpl});
 try{
  const selected=await transport.fetch('https://github.com/login/device');
  assert.notEqual(await transport.fetch('https://api.github.com/user'),selected);
  assert.equal(await transport.fetch('https://github.com/login/oauth/access_token'),selected);
  await explicit.fetch('https://github.com/login/device');
  assert.equal(reads,1);
 }finally{await transport.close();await explicit.close();}
});
test('代理通过 CONNECT 工作，NO_PROXY 可绕过，连接不修改全局 dispatcher',async()=>{
 const target=http.createServer((req,res)=>res.end('target'));target.listen(0,'127.0.0.1');await once(target,'listening');
 let tunnels=0;const sockets=new Set();const proxy=http.createServer();
 proxy.on('connect',(req,client,head)=>{tunnels++;const [host,port]=req.url.split(':');const remote=net.connect(Number(port),host,()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)remote.write(head);client.pipe(remote);remote.pipe(client);});sockets.add(client);sockets.add(remote);remote.on('error',()=>client.destroy());});
 proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
 const direct=createTransport({env:{DSH_GITHUB_PROXY:'http://127.0.0.1:1',NO_PROXY:'127.0.0.1'}});
 const via=createTransport({env:{DSH_GITHUB_PROXY:'http://127.0.0.1:'+proxy.address().port}});
 try{const url='http://127.0.0.1:'+target.address().port;assert.equal(await(await direct.fetch(url)).text(),'target');assert.equal(tunnels,0);assert.equal(await(await via.fetch(url)).text(),'target');assert.equal(tunnels,1);}
 finally{await direct.close();await via.close();for(const s of sockets)s.destroy();target.closeAllConnections();await new Promise(r=>target.close(r));await new Promise(r=>proxy.close(r));}
});
test('不接受 SOCKS 端口伪装为 HTTP 代理，网络错误提示不泄露错误原文',()=>{
 assert.throws(()=>createTransport({env:{DSH_GITHUB_PROXY:'socks5://127.0.0.1:1080'}}),/HTTP/);
 for(const [code,reason]of [['ENOTFOUND','dns_error'],['ECONNREFUSED','connection_error'],['ETIMEDOUT','timeout'],['DEPTH_ZERO_SELF_SIGNED_CERT','tls_error']]){
 const e=networkFailure(Object.assign(Error('secret-password'),{cause:{code}}));assert.equal(e.reason,reason);assert.equal(e.message.includes('secret'),false);
 }
});
