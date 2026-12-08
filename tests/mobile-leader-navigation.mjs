import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {JSDOM} from 'jsdom';
import LeaderApp from '../src/components/home-cell/LeaderApp.tsx';
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost:3000/home-cell'});
for(const key of ['window','document','navigator','localStorage','HTMLElement','HTMLDialogElement'])Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;window.scrollTo=()=>{};HTMLDialogElement.prototype.showModal=function(){this.open=true};HTMLDialogElement.prototype.close=function(){this.open=false};
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos'}).format(new Date());
const cell={id:'c',area_id:'a',name:'Fictional cell',address:null,meeting_day:0,meeting_start:'18:00',meeting_end:'19:00'};
let assignments=[];
const data=()=>({email:'fixture@example.test',userId:'fixture',churchAdmin:false,manager:false,assignments,scope:'leader',areas:[{id:'a',name:'Fictional area'}],cells:[cell],memberships:[],meetings:[],attendance:[],finances:[],visits:[],corrections:[],announcements:[],from:'2026-01-01',to:day,roles:[],approvable:[],reviewable:[]});
globalThis.fetch=async url=>Response.json(String(url).includes('/extras')?{ready:true,directions:{},photos:[],areaReports:[]}:data());
const click=async name=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===name||b.getAttribute('aria-label')===name);assert(b,'Missing '+name);await act(async()=>b.click())};
for(const role of ['cell','area','dual']){
 assignments=[...(role!=='area'?[{id:'x',role:'cell_leader',cell_id:'c',area_id:null}]:[]),...(role!=='cell'?[{id:'y',role:'area_leader',area_id:'a',cell_id:null}]:[])];
 const root=createRoot(document.getElementById('root'));
 try{
 await act(async()=>root.render(React.createElement(LeaderApp)));
 assert.equal(document.querySelectorAll('nav[aria-label="Main"] button').length,5,role+' dock');
 await click('Open quick actions');assert(document.querySelector('dialog').open);
 if(role==='cell'){assert(!document.body.textContent.includes('Monthly area report'));await click('My sent reports');assert(document.body.textContent.includes('My sent reports'))}
 else{assert(document.body.textContent.includes('Monthly area report'));await click('Area overview');assert.equal(document.querySelector('h1').textContent,'Area overview');await click('Open quick actions');await click('Monthly area report');assert(document.querySelector('textarea'),'monthly report fields stay reachable')}
 console.log('PASS rendered '+role+' leader dock, scoped actions and existing history/area tools');
 }finally{await act(async()=>root.unmount())}
}
dom.window.close();
