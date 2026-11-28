import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'.');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const escapeHtml=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function editorTextFields(text,labels){
 const names=[...new Set([...Object.keys(labels),...Object.keys(text)])].filter(name=>Object.hasOwn(text,name));
 return names.map(name=>({name,label:labels[name]||name,widget:text[name].includes('\n')||text[name].length>45?'text':'string'}));
}
export function renderWebsite(template,content){
 let html=template;
 for(const [key,value]of Object.entries(content.text)){
  if(!/^[a-zA-Z0-9]+$/.test(key)||typeof value!=='string'||value.length>5000)throw Error('Invalid text: '+key);
  const pattern=new RegExp(`(<([a-z][a-z0-9]*)\\b[^>]*data-edit="${key}"[^>]*>)([\\s\\S]*?)(</\\2>)`,'i');
  if(!pattern.test(html))throw Error('Missing text target: '+key);
  html=html.replace(pattern,(_m,open,_tag,_old,close)=>open+escapeHtml(value).replaceAll('\n','<br>')+close);
 }
 for(const [key,value]of Object.entries(content.images)){
  if(!/^[a-zA-Z0-9]+$/.test(key)||typeof value!=='string'||!/^\/(assets|uploads)\/[a-zA-Z0-9_./%() -]+\.(png|jpe?g|webp|gif)$/i.test(value)||value.includes('..'))throw Error('Invalid image: '+key);
  const pattern=new RegExp(`(<img\\b[^>]*data-image="${key}"[^>]*src=")[^"]*(")`,'i');
  if(!pattern.test(html))throw Error('Missing image target: '+key);
  html=html.replace(pattern,(_m,start,end)=>start+escapeHtml(value)+end);
 }
 return html;
}
export function build(){
 const content=read('site.json'),labels=read('labels.json'),deployment=read('deployment.json');
 const repo=process.env.GITHUB_REPOSITORY||deployment.githubRepository||null;
 if(repo&&!/^[\w.-]+\/[\w.-]+$/.test(repo))throw Error('Invalid GitHub repository');
 const imageLabels={logo:'公司 Logo',hero:'首頁大圖',project1:'設計展示 01：客廳',project2:'設計展示 02：睡房',project3:'設計展示 03：廚房',project4:'設計展示 04：浴室'};
 const config={backend:{name:'github',repo,branch:'main',auth_scope:'public_repo',commit_messages:{update:'更新 HWD 網站內容',uploadMedia:'上載 HWD 圖片',deleteMedia:'刪除未使用圖片'}},locale:'zh_Hant',media_folder:'uploads',public_folder:'/uploads',logo_url:'/assets/hwd-logo.png',display_url:'/',show_preview_links:false,collections:[{name:'website',label:'網站內容',editor:{preview:false},files:[{name:'site',label:'HWD 公司網站',file:'site.json',format:'json',fields:[{name:'text',label:'文字內容',widget:'object',fields:editorTextFields(content.text,labels)},{name:'images',label:'圖片管理',widget:'object',fields:Object.keys(content.images).map(name=>({name,label:imageLabels[name]||name,widget:'image',allow_multiple:false,choose_url:false,media_library:{config:{max_file_size:5242880}}}))}]}]}]};
 config.backend.base_url='https://hwd-website.netlify.app';
 config.backend.auth_endpoint='.netlify/functions/cms-auth';
 const functions=path.join(root,'netlify/functions');
 fs.mkdirSync(functions,{recursive:true});
 fs.copyFileSync(path.join(root,'cms-auth.mjs'),path.join(functions,'cms-auth.mjs'));
 const dist=path.join(root,'dist');
 fs.mkdirSync(dist,{recursive:true});fs.mkdirSync(path.join(dist,'assets'),{recursive:true});fs.mkdirSync(path.join(dist,'admin/vendor'),{recursive:true});
 for(const name of ['hwd-logo.png','living.jpg','bedroom.jpg','kitchen.jpg','bathroom.jpg'])fs.copyFileSync(path.join(root,name),path.join(dist,'assets',name));
 for(const name of ['styles.css','app.js'])fs.copyFileSync(path.join(root,name),path.join(dist,name));
 fs.copyFileSync(path.join(root,'admin.html'),path.join(dist,'admin/index.html'));fs.copyFileSync(path.join(root,'boot.js'),path.join(dist,'admin/boot.js'));
 const uploads=path.join(root,'uploads');if(fs.existsSync(uploads))fs.cpSync(uploads,path.join(dist,'uploads'),{recursive:true});
 const archive=fs.readFileSync(path.join(root,'vendor.json.gz'));if(createHash('sha256').update(archive).digest('hex')!=='ade1c67810540dcde0213d5600813f35a3b2c81431f09fcb5c1edd724f14f1ee')throw Error('CMS package integrity check failed');
 for(const [name,bytes]of Object.entries(JSON.parse(gunzipSync(archive)))){if(!/^[a-zA-Z0-9_.-]+$/.test(name))throw Error('Invalid vendor path');fs.writeFileSync(path.join(dist,'admin/vendor',name),Buffer.from(bytes,'base64'));}
 fs.writeFileSync(path.join(dist,'index.html'),renderWebsite(fs.readFileSync(path.join(root,'template.html'),'utf8'),content));
 fs.writeFileSync(path.join(dist,'admin/config.json'),JSON.stringify(config,null,2));
 fs.writeFileSync(path.join(dist,'robots.txt'),'User-agent: *\nAllow: /\nDisallow: /admin/\n');
 fs.writeFileSync(path.join(dist,'404.html'),'<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HWD｜找不到頁面</title><h1>找不到此頁面</h1><a href="/">返回 HWD 網站</a></html>');
 console.log(`Built HWD: ${Object.keys(content.text).length} text fields, ${Object.keys(content.images).length} images. CMS repository ${repo?'configured':'awaiting account setup'}.`);
 return {content,config,dist};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))build();
