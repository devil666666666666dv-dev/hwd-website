import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {build,renderWebsite,editorTextFields} from './build.mjs';

test('publishing JSON with a different key order preserves the editor layout',()=>{
 const labels={heroTitle:'首頁主標題',aboutBody:'公司介紹',project1Title:'客廳標題'};
 const text={project1Title:'暖調客廳設計',heroTitle:'讓每一寸空間，\n更貼近生活。',aboutBody:'HWD 住宅裝修'};
 const shuffled=Object.fromEntries(Object.entries(text).reverse());
 const fields=editorTextFields(text,labels);
 assert.deepEqual(fields.map(field=>field.name),['heroTitle','aboutBody','project1Title']);
 assert.deepEqual(editorTextFields(shuffled,labels),fields);
 assert.equal(fields[0].widget,'text');
});
test('migration is independent and every image and CMS field is available',()=>{const {content,config,dist}=build();const html=fs.readFileSync(path.join(dist,'index.html'),'utf8');assert(html.includes('85291224192'));assert(html.includes('data-edit="heroTitle"'));assert(!html.includes('chatgpt.site'));const script=fs.readFileSync(path.join(dist,'app.js'),'utf8');assert(!script.includes('/api/'));assert(!script.includes('localStorage'));for(const url of Object.values(content.images))assert(fs.existsSync(path.join(dist,url)),url);const fields=config.collections[0].files[0].fields;assert.equal(fields[0].fields.length,Object.keys(content.text).length);assert.equal(fields[1].fields.length,6);assert(fs.existsSync(path.join(dist,'admin/vendor/decap-cms.js')));assert.equal(config.backend.name,'github');assert.equal(config.backend.auth_scope,'public_repo');});
test('edited content is published safely as static HTML',()=>{const template='<h1 data-edit="title"><em>old</em></h1><img data-image="hero" src="old.jpg">';const html=renderWebsite(template,{text:{title:'<script>alert(1)</script>\n新標題'},images:{hero:'/uploads/new-photo.jpg'}});assert(html.includes('&lt;script&gt;'));assert(html.includes('<br>新標題'));assert(!html.includes('<script>'));assert(html.includes('src="/uploads/new-photo.jpg"'));assert.throws(()=>renderWebsite(template,{text:{},images:{hero:'https://old-site.example/photo.jpg'}}));});
