import assert from 'node:assert/strict';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import ts from 'typescript';
import * as cssTree from 'css-tree';
import {prepareMobileDock} from './prepare-mobile-dock.mjs';
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost:3000'});
for(const key of ['window','document','navigator','HTMLElement','HTMLDialogElement'])Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
HTMLDialogElement.prototype.showModal=function(){this.open=true};HTMLDialogElement.prototype.close=function(){this.open=false};
const mod=await prepareMobileDock('dock');const root=createRoot(document.getElementById('root'));
try{
 const {default:Dock}=await import(new URL('../'+mod.specifier,import.meta.url));
 let selected='',runs=0;
 const items=['Today','People','History','Help'].map((label,i)=>({key:label,label,active:i===0,onSelect:()=>selected=label}));
 await act(async()=>root.render(React.createElement(Dock,{items,actions:[{key:'contact',label:'Log contact',onSelect:()=>runs++}]})));
 assert.equal(document.querySelectorAll('nav button').length,5);assert.equal(document.querySelector('[aria-current="page"]').textContent,'Today');
 const buttons=[...document.querySelectorAll('nav button')];assert.equal(buttons[2].getAttribute('aria-label'),'Open quick actions');
 await act(async()=>buttons[3].click());assert.equal(selected,'History');
 await act(async()=>buttons[2].click());assert(document.querySelector('dialog').open);
 await act(async()=>document.querySelector('.care-action-list button').click());assert.equal(runs,1);assert(!document.querySelector('dialog').open);
 await act(async()=>buttons[2].click());await act(async()=>document.querySelector('[aria-label="Close actions"]').click());assert(!document.querySelector('dialog').open);
 const css=await readFile('src/components/mobile/mobile-care.css','utf8');const errors=[];cssTree.parse(css,{onParseError:e=>errors.push(e.message)});assert.deepEqual(errors,[]);
 assert(css.includes('grid-template-columns:repeat(5,minmax(0,1fr))'));assert(css.includes('color-scheme:dark'));assert(css.includes('select option'));assert(css.includes('prefers-reduced-motion'));
 // Real-person test records must never be served by a production build.
 const file=new URL('../.preview-route-guard.mjs',import.meta.url);
 await writeFile(file,ts.transpileModule(await readFile('src/app/design-preview/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
 const old=process.env.NODE_ENV;
 try{const {GET}=await import(file.href);process.env.NODE_ENV='production';assert.equal((await GET()).status,404);process.env.NODE_ENV='development';const r=await GET();assert([200,404].includes(r.status));if(r.status===200){assert(r.headers.get('Content-Security-Policy').includes("connect-src 'none'"));assert.equal(r.headers.get('Cache-Control'),'private, no-store')}}finally{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old;await unlink(file)}
 console.log('PASS five-item floating dock, active destination, history navigation, action execution/close, CSS parsing and production test-data guard');
}finally{await act(async()=>root.unmount());await mod.cleanup();dom.window.close()}
