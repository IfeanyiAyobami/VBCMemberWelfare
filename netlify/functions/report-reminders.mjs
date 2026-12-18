// UTC schedule. Database independently enforces the Lagos day and hour.
export const config = { schedule: "*/3 7,9,16,18 * * *" };
export async function run(env, request = fetch) {
  const {WHATSAPP_GRAPH_VERSION:v, WHATSAPP_PHONE_NUMBER_ID:id,
    WHATSAPP_ACCESS_TOKEN:token,NEXT_PUBLIC_SUPABASE_URL:url,
    SUPABASE_SERVICE_ROLE_KEY:key} = env;
  if (env.CONTEXT !== "production") return;
  if (!token) return;
  if (!/^v\d+\.0$/.test(v) || !/^\d+$/.test(id) || !token || !key ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) throw Error("Check reminder settings");
  async function rpc(name,body) {
    const r=await request(new URL('/rest/v1/rpc/hco_'+name,url),{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
      headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify(body)});
    if(!r.ok) throw Error('Reminder database request failed: '+r.status);
    return r;
  }
  const batch=await (await rpc('claim_report_reminders',{})).json();
  await Promise.all(batch.map(async row=>{
    let state='unknown',ref=null;
    try {
      const r=await request('https://graph.facebook.com/'+v+'/'+id+'/messages',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({messaging_product:'whatsapp',to:row.destination.slice(1),type:'template',
          template:{name:row.slot===3?'vbc_area_reports_due':'vbc_cell_reports_due',
          language:{code:'en_US'},components:[{type:'body',parameters:
          [row.sunday,String(row.outstanding)].map(text=>({type:'text',text}))}]}})});
      const result=await r.json();
      if(r.ok && result.messages?.[0]?.id){state='accepted';ref=result.messages[0].id;}
      else if(!r.ok){state='rejected';ref=String(result.error?.code??r.status);}
    } catch { /* Ambiguous network outcomes must not be resent automatically. */ }
    await rpc('finish_report_reminder',{p_week:row.sunday,p_slot:row.slot,p_id:row.recipient,p_state:state,p_ref:ref});
    if(state!=='accepted') console.warn('Report reminder needs review:',state);
  }));
}
export default async () => {await run(process.env);};
