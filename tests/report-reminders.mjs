import {run} from '../netlify/functions/report-reminders.mjs';
import assert from 'node:assert/strict';
const env={CONTEXT:'production',WHATSAPP_GRAPH_VERSION:'v23.0',WHATSAPP_PHONE_NUMBER_ID:'123',WHATSAPP_ACCESS_TOKEN:'mock',NEXT_PUBLIC_SUPABASE_URL:'https://test.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'mock'};
for(const slot of [0,1,2,3]){
 for(const outcome of ['accepted','rejected','unknown']){
 let sends=0,finished=0;
 await run(env,async (url,o)=>{
 const body=JSON.parse(o.body);
 if(String(url).endsWith('claim_report_reminders'))return Response.json([{slot,recipient:'test',destination:'+2348000000000',sunday:'2026-12-13',outstanding:1}]);
 if(String(url).includes('graph.facebook.com')){
 sends++;assert.equal(body.template.name,slot===3?'vbc_area_reports_due':'vbc_cell_reports_due');
 assert.equal(body.to,'2348000000000');
 if(outcome==='unknown')throw Error('timeout');
 return outcome==='accepted'?Response.json({messages:[{id:'abc'}]}):Response.json({error:{code:123}},{status:400});
 }
 assert.equal(body.p_state,outcome);finished++;return new Response();
 });
 assert.equal(sends,1);assert.equal(finished,1);
 }}
for(const change of [{CONTEXT:'deploy-preview'},{WHATSAPP_ACCESS_TOKEN:''}]) await run({...env,...change},()=>assert.fail());
await run(env,async url=>{assert.match(String(url),/claim_report_reminders$/);return Response.json([])});
console.log('15 mocked scenarios passed');
