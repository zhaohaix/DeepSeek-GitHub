import {execFile} from 'node:child_process';
import {isIP} from 'node:net';
import {promisify} from 'node:util';

const regKey = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const run = promisify(execFile);

function proxyUrl(value) {
  if (!value) return undefined;
  try {
    const url = new URL(value.includes('://') ? value : 'http://' + value);
    if (['http:', 'https:'].includes(url.protocol) && url.pathname === '/' && !url.search && !url.hash) {
      return url.href;
    }
  } catch {}
}

export function parseWindowsProxy(output) {
  const fields = Object.fromEntries([...output.matchAll(
    /^\s+(ProxyEnable|ProxyServer|ProxyOverride|AutoConfigURL)[ \t]+REG_\w+[ \t]+([^\r\n]*)/gm
  )].map(([, name, value]) => [name, value.trim()]));
  if (Number(fields.ProxyEnable) !== 1 || !fields.ProxyServer || fields.AutoConfigURL) return undefined;
  const servers = fields.ProxyServer.split(';').map(value => value.trim()).filter(Boolean);
  const fixed = servers.find(value => !value.includes('='));
  const perProtocol = Object.fromEntries(servers.flatMap(value => {
    const assignment = /^(https?)=(.*)$/i.exec(value);
    return assignment ? [[assignment[1].toLowerCase(), assignment[2].trim()]] : [];
  }));
  return {
    http: proxyUrl(perProtocol.http ?? fixed),
    https: proxyUrl(perProtocol.https ?? fixed),
    bypass: (fields.ProxyOverride ?? '').split(';').map(value => value.trim().toLowerCase()).filter(Boolean)
  };
}

export function windowsProxyFor(settings, target) {
  if (!settings) return undefined;
  const url = new URL(target);
  const protocol = url.protocol.slice(0, -1);
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || (isIP(host) === 4 && host.startsWith('127.')) || host === '[::1]') return undefined;
  const port = url.port || (protocol === 'https' ? '443' : '80');
  for (const rule of settings.bypass) {
    if (rule === '<local>') {
      if (!host.includes('.') && !host.includes(':')) return undefined;
      continue;
    }
    const pattern = rule.split('').map(char => {
      if (char === '*') return '.*';
      if (char === '?') return '.';
      return char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }).join('');
    const match = new RegExp('^' + pattern + '$', 'i');
    const destination = rule.includes('://') ? protocol + '://' + host : host;
    if (match.test(destination) || match.test(destination + ':' + port)) return undefined;
  }
  return settings[protocol];
}

export async function readWindowsProxy() {
  try {
    const {stdout} = await run('reg.exe', ['query', regKey], {timeout: 1500, windowsHide: true});
    return parseWindowsProxy(stdout);
  } catch { return undefined; }
}
