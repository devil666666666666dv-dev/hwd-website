import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createHandler} from './cms-auth.mjs';
const env={CMS_GITHUB_CLIENT_SECRET:'test-only-secret'};
const now=()=>1800000000000;
const start={httpMethod:'GET',headers:{},queryStringParameters:{}};
const response=body=>({ok:true,json:async()=>body});
async function flow(request){
  const handler=createHandler({env,now,request});
  const initiated=await handler(start);
  const authorize=new URL(initiated.headers.Location);
  const callback={httpMethod:'GET',headers:{cookie:initiated.headers['Set-Cookie'].split(';')[0]},queryStringParameters:{state:authorize.searchParams.get('state'),code:'test-code'}};
  return {handler,initiated,authorize,callback};
}
test('OAuth initiation uses secure state cookie, PKCE and fixed public-repository scope',async()=>{
  const {initiated,authorize,callback}=await flow(()=>assert.fail('must not exchange yet'));
  assert.equal(initiated.statusCode,302);
  assert.match(initiated.headers['Set-Cookie'],/^__Host-.*; Path=\/; Max-Age=600; Secure; HttpOnly; SameSite=Lax$/);
  assert.equal(authorize.searchParams.get('scope'),'public_repo');
  assert.equal(authorize.searchParams.get('redirect_uri'),'https://hwd-website.netlify.app/.netlify/functions/cms-auth');
  const session=JSON.parse(Buffer.from(callback.headers.cookie.split('=')[1],'base64url'));
  assert.equal(authorize.searchParams.get('code_challenge'),createHash('sha256').update(session.verifier).digest('base64url'));
  assert.equal(authorize.searchParams.get('code_challenge_method'),'S256');
});
test('wrong state and expired state are rejected before any GitHub request',async()=>{
  const {handler,callback}=await flow(()=>assert.fail('must reject before exchange'));
  const invalid=await handler({...callback,queryStringParameters:{...callback.queryStringParameters,state:'wrong'}});
  assert.match(invalid.body,/state_mismatch/);
  const late=createHandler({env,now:()=>now()+600001,request:()=>assert.fail('expired')});
  assert.match((await late(callback)).body,/state_mismatch/);
});
test('success validates website owner and push access; sends no refresh token or client secret',async()=>{
  const calls=[];
  const {handler,callback}=await flow(async(url,options)=>{
    calls.push({url,options});
    if(calls.length===1)return response({access_token:'test-access-token',refresh_token:'must-never-reach-browser',expires_in:28800});
    if(calls.length===2)return response({login:'devil666666666666dv-dev'});
    return response({permissions:{push:true}});
  });
  const result=await handler(callback);
  assert.equal(result.statusCode,200);
  assert.equal(calls.length,3);
  assert.equal(new URLSearchParams(calls[0].options.body).get('client_secret'),env.CMS_GITHUB_CLIENT_SECRET);
  assert.match(result.body,/authorization:github:success:/);
  assert.match(result.body,/test-access-token/);
  assert.doesNotMatch(result.body,/must-never-reach-browser|test-only-secret/);
  assert.match(result.headers['Set-Cookie'],/Max-Age=0/);
  assert.equal(result.headers['Cache-Control'],'no-store');
  assert.match(result.headers['Content-Security-Policy'],/frame-ancestors 'none'/);
  assert.match(result.body,/event\.origin!==origin \|\| event\.source!==window\.opener/);
});
test('permanent tokens, other accounts and missing repository push access cannot enter CMS',async()=>{
  for(const scenario of ['expiration_required','owner_required','repository_access_denied']){
    let count=0;
    const {handler,callback}=await flow(async()=>{
      count++;
      if(count===1)return response({access_token:'forbidden-token',...(scenario==='expiration_required'?{}:{expires_in:28800})});
      if(count===2)return response({login:scenario==='owner_required'?'different-user':'devil666666666666dv-dev'});
      return response({permissions:{push:false}});
    });
    const result=await handler(callback);
    assert.match(result.body,new RegExp(scenario));
    assert.doesNotMatch(result.body,/forbidden-token/);
  }
});
test('provider errors are useful and sanitized without reflecting upstream content',async()=>{
  const {handler,callback}=await flow(async()=>response({error:'incorrect_client_credentials',error_description:'<script>unsafe detail</script>'}));
  const result=await handler(callback);
  assert.match(result.body,/incorrect_client_credentials/);
  assert.doesNotMatch(result.body,/unsafe detail|test-only-secret/);
  assert.equal((await createHandler({env:{}})(start)).statusCode,503);
  assert.equal((await handler({...start,httpMethod:'POST'})).statusCode,405);
});
