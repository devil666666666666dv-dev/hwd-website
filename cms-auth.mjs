import {randomBytes, createHash, timingSafeEqual} from 'node:crypto';

const SITE = 'https://hwd-website.netlify.app';
const CALLBACK = SITE + '/.netlify/functions/cms-auth';
const CLIENT_ID = 'Ov23lieJXzCWitqf3ISs';
const OWNER = 'devil666666666666dv-dev';
const REPO = OWNER + '/hwd-website';
const COOKIE = '__Host-hwd-cms-oauth';
const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const errors = {
  configuration_missing: '登入服務尚待設定 CMS_GITHUB_CLIENT_SECRET。請網站擁有人到 Netlify 的環境變數設定加入原有 GitHub Client Secret。',
  state_mismatch: '登入驗證已過期或不一致。請關閉此視窗，再由管理後台重新登入。',
  access_denied: 'GitHub 登入已取消。',
  incorrect_client_credentials: 'GitHub 拒絕了 Client ID 或 Client Secret，請檢查 Netlify 環境變數與 GitHub OAuth App 是否配對。',
  bad_verification_code: 'GitHub 登入碼已失效，請由管理後台重新登入。',
  redirect_uri_mismatch: 'GitHub 回傳網址不一致，請檢查 OAuth App 的 Redirect URI。',
  github_unreachable: '暫時未能連接 GitHub，請稍後重新登入。',
  github_exchange_failed: 'GitHub 未能完成登入憑證交換。',
  expiration_required: 'GitHub 沒有提供有效的 8 小時到期憑證。請保留 OAuth App 的 Token expiration 設定。',
  owner_required: '此管理後台只限 HWD 網站擁有人登入。請使用建立網站的 GitHub 帳戶。',
  repository_access_denied: '目前 GitHub 帳戶未能更新 HWD 網站專案。',
};

function page(code, data, status = 400) {
  const nonce = randomBytes(18).toString('base64');
  const success = code === null;
  const message = success ? 'GitHub 登入成功，正在返回管理後台。' : errors[code];
  const payload = JSON.stringify(success ? data : {message: `${message} (${code})`}).replaceAll('<', '\\u003c');
  const prefix = success ? 'authorization:github:success:' : 'authorization:github:error:';
  return {
    statusCode: status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
      'Set-Cookie': cookie('', 0),
    },
    body: `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HWD｜GitHub 登入</title><style>body{font:17px/1.8 system-ui,sans-serif;max-width:650px;margin:12vh auto;padding:24px;color:#282820;background:#f8f6f1}h1{font-size:25px}a{color:#655943}small{color:#666}</style><h1>${success ? '登入成功' : '登入未完成'}</h1><p>${message}</p>${success ? '' : `<p><small>錯誤代碼：${code}</small></p>`}<a href="/admin/">返回 HWD 管理後台</a><script nonce="${nonce}">
      const origin=${JSON.stringify(SITE)};
      const result=${JSON.stringify(prefix)}+JSON.stringify(${payload});
      if(window.opener){
        window.addEventListener('message', function receive(event){
          if(event.origin!==origin || event.source!==window.opener || event.data!=='authorizing:github')return;
          window.removeEventListener('message',receive);
          window.opener.postMessage(result,origin);
        });
        window.opener.postMessage('authorizing:github',origin);
      }
    </script></html>`,
  };
}

export function createHandler({env = process.env, request = fetch, now = Date.now} = {}) {
  return async function(event) {
    if(event.httpMethod !== 'GET')return {statusCode:405,headers:{Allow:'GET','Cache-Control':'no-store'},body:'Method not allowed'};
    if(!env.CMS_GITHUB_CLIENT_SECRET)return page('configuration_missing',null,503);
    const query = event.queryStringParameters || {};
    if(!query.code && !query.error){
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const session = Buffer.from(JSON.stringify({state,verifier,issued:now()})).toString('base64url');
      const authorize = new URL('https://github.com/login/oauth/authorize');
      authorize.search = new URLSearchParams({client_id:CLIENT_ID,redirect_uri:CALLBACK,scope:'public_repo',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',allow_signup:'false'}).toString();
      return {statusCode:302,headers:{Location:authorize.href,'Set-Cookie':cookie(session,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'},body:''};
    }
    let session;
    try {
      const cookies = event.headers?.cookie || event.headers?.Cookie || '';
      const value = cookies.split(';').map(item=>item.trim()).find(item=>item.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
      session = JSON.parse(Buffer.from(value || '', 'base64url').toString('utf8'));
      if(!equal(session.state,query.state) || !/^[\w-]{43}$/.test(session.verifier) || !Number.isFinite(session.issued) || now()-session.issued>600000 || session.issued>now())throw Error('state');
    } catch {return page('state_mismatch');}
    if(query.error)return page('access_denied');
    let token;
    try {
      const response = await request('https://github.com/login/oauth/access_token',{
        method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({client_id:CLIENT_ID,client_secret:env.CMS_GITHUB_CLIENT_SECRET,code:query.code,redirect_uri:CALLBACK,code_verifier:session.verifier}).toString(),
        signal:AbortSignal.timeout(10000),
      });
      token = await response.json();
      if(!response.ok || token.error || typeof token.access_token !== 'string')return page(Object.hasOwn(errors,token.error) ? token.error : 'github_exchange_failed');
    } catch {return page('github_unreachable',null,502);}
    if(!Number.isFinite(token.expires_in) || token.expires_in<=0 || token.expires_in>28800)return page('expiration_required');
    try {
      const options = {headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token.access_token}`,'User-Agent':'HWD-Website-CMS'},signal:AbortSignal.timeout(10000)};
      const userResponse = await request('https://api.github.com/user', options);
      const user = await userResponse.json();
      if(!userResponse.ok || user.login?.toLowerCase()!==OWNER.toLowerCase())return page('owner_required',null,403);
      const repoResponse = await request('https://api.github.com/repos/'+REPO, {...options,signal:AbortSignal.timeout(10000)});
      const repo = await repoResponse.json();
      if(!repoResponse.ok || !repo.permissions?.push)return page('repository_access_denied',null,403);
    } catch {return page('github_unreachable',null,502);}
    // Only the eight-hour access token goes to Decap. The refresh token is discarded.
    return page(null,{token:token.access_token,provider:'github',expires_at:now()+token.expires_in*1000},200);
  };
}

export const handler = createHandler();
