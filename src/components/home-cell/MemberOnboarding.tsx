"use client";
import {useRef,useState,useEffect} from "react";
import {parseOnboardingCSV,onboardingHeaders,type OnboardRow} from "@/lib/home-cell/onboarding";
import MonthDayPicker from "../MonthDayPicker";
import {todayInLagos} from "@/lib/members/model";
type Cell={id:string;name:string};
type Preview={index:number;status:string;message:string;name?:string;current_cells?:string[];row?:OnboardRow};
type Person={id:string;other_names:string;surname:string;phone:string|null;email:string|null};
export default function MemberOnboarding({cells,scope,onSaved}:{cells:Cell[];scope:string;onSaved:()=>Promise<void>}){
 const [cell,setCell]=useState(cells[0]?.id||''),[mode,setMode]=useState('existing'),[query,setQuery]=useState(''),[people,setPeople]=useState<Person[]>([]),[selected,setSelected]=useState<Person|null>(null),[csvRows,setCsvRows]=useState<Record<string,string>[]>([]),[fileName,setFileName]=useState(''),[preview,setPreview]=useState<Preview[]>([]),[excluded,setExcluded]=useState<number[]>([]),[confirmed,setConfirmed]=useState(false),[transfer,setTransfer]=useState(false),[reason,setReason]=useState(''),[requestId,setRequestId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [form,setForm]=useState({first:'',last:'',phone:'',email:'',occupation:'',address:'',birthday:'',anniversary:'',joined:todayInLagos(),email_opt_in:true,sms_opt_in:true});
 const generation=useRef(0);
 const url='/api/home-cell/onboarding?scope='+encodeURIComponent(scope);
 function invalidate(){generation.current++;setPreview([]);setConfirmed(false);setTransfer(false);setMessage('');setError('');}
 useEffect(()=>{if(!cells.some(c=>c.id===cell)){setCell(cells[0]?.id||'');generation.current++;setPreview([]);setConfirmed(false);}},[cells,cell]);
 const included=preview.filter(p=>!excluded.includes(p.index)),hasExisting=included.some(p=>!!p.row?.existing_id),hasConflict=included.some(p=>p.status==='conflict');
 async function prepare(){
  if(!cell){setError('Select your home cell.');return;}
  const rows=mode==='csv'?csvRows:mode==='existing'?(selected?[{existing_id:selected.id}]:[]):[form];
  if(!rows.length){setError(mode==='csv'?'Upload a CSV first.':'Find and select an existing member first.');return;}
  const gen=++generation.current;setBusy(true);setError('');setMessage('');
  try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'preview',cell_id:cell,rows})});const j=await r.json();if(!r.ok)throw Error(j.message);if(gen===generation.current){setPreview(j.preview);setExcluded([]);setConfirmed(false);setTransfer(false);setRequestId(crypto.randomUUID());}}
  catch(e){if(gen===generation.current)setError(e instanceof Error?e.message:'Preview failed.');}finally{setBusy(false);}
 }
 return <section className="hc-panel"><header><h2>Add / Assign Home Cell Members</h2></header>
 <p className="hc-muted">Find an existing Church Office member first. The Home Cell uses the same directory profile. Existing records are reused. Moving a member from another home cell requires coordinator or church administrator approval.</p>
 {error&&<p className="hc-alert" role="alert">{error}</p>}{message&&<p className="hc-feedback" role="status">{message}</p>}
 <fieldset disabled={busy} className="hc-onboarding-fields">
 <label>Assign to home cell<select value={cell} onChange={e=>{setCell(e.target.value);invalidate();}}><option value="">Select home cell</option>{cells.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <div className="hc-leader-actions">{[['existing','Find existing member'],['new','Add new member'],['csv','Import CSV']].map(([value,label])=><button type="button" className="hc-secondary" aria-pressed={mode===value} key={value} onClick={()=>{setMode(value);invalidate();}}>{label}</button>)}</div>
 {mode==='existing'&&<><form className="hc-form-row" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');const gen=++generation.current;setPreview([]);try{const r=await fetch('/api/home-cell/people?scope='+encodeURIComponent(scope)+'&q='+encodeURIComponent(query));const j=await r.json();if(!r.ok)throw Error(j.message);if(gen===generation.current)setPeople(j.members||[]);}catch(e){setError(e instanceof Error?e.message:'Search unavailable');}finally{setBusy(false);}}}><label>Find member by name, phone or email<input minLength={3} maxLength={100} required value={query} onChange={e=>{setQuery(e.target.value);setSelected(null);setPeople([]);invalidate();}}/></label><button>Search members</button></form>
 <div className="hc-leader-list">{people.map(p=><article key={p.id} className="hc-leader-card"><b>{p.other_names} {p.surname}</b><p>{p.phone} {p.email}</p><button type="button" className="hc-secondary" onClick={()=>{setSelected(p);invalidate();}}>Select this member</button></article>)}</div>
 {selected&&<p>Selected: <b>{selected.other_names} {selected.surname}</b></p>}</>}
 {mode==='new'&&<div className="hc-form-grid">
 <p className="hc-full hc-muted">New records use “New member” status. Existing church membership status is never changed by this form.</p>
 {([['first','Other names'],['last','Surname'],['phone','Phone'],['email','Email'],['occupation','Occupation'],['address','Residential address'],['joined','First church visit date']] as const).map(([key,label])=><label key={key}>{label}<input type={key==='email'?'email':key==='phone'?'tel':key==='joined'?'date':'text'} value={form[key]} maxLength={key==='address'?600:key==='email'?254:150} onChange={e=>{setForm({...form,[key]:e.target.value});invalidate();}}/></label>)}
 {(["birthday","anniversary"] as const).map(key => (
   <MonthDayPicker key={key} label={key==="birthday"?"Birthday":"Wedding anniversary"}
     value={form[key]} onChange={value=>{setForm({...form,[key]:value});invalidate();}} />
 ))}
 <label><input type="checkbox" checked={form.email_opt_in} onChange={e=>{setForm({...form,email_opt_in:e.target.checked});invalidate();}}/>Email updates</label><label><input type="checkbox" checked={form.sms_opt_in} onChange={e=>{setForm({...form,sms_opt_in:e.target.checked});invalidate();}}/>SMS updates</label>
 </div>}
 {mode==='csv'&&<><p>Upload up to 100 rows. New records need names and at least one phone or email. Existing members can also be identified by member_id. Birthdays and anniversaries use MM-DD; dates use YYYY-MM-DD. Leave optional fields blank.</p><button type="button" className="hc-secondary" onClick={()=>{const blob=new Blob([onboardingHeaders.join(',')+'\r\n'],{type:'text/csv;charset=utf-8'});const href=URL.createObjectURL(blob);const a=document.createElement('a');a.href=href;a.download='VBC_Home_Cell_Members_Template.csv';a.click();URL.revokeObjectURL(href);}}>Download CSV template</button>
 <label>Member CSV file<input type="file" accept=".csv,text/csv" onChange={async e=>{const f=e.target.files?.[0];invalidate();setCsvRows([]);if(!f)return;if(f.size>200000){setError('CSV must be at most 200 KB.');return;}const gen=generation.current;try{const rows=parseOnboardingCSV(await f.text());if(gen===generation.current){setCsvRows(rows);setFileName(f.name);}}catch(e){setError(e instanceof Error?e.message:'Invalid CSV');}}}/></label>{fileName&&<p>{fileName}: {csvRows.length} rows loaded.</p>}</>}
 <button type="button" className="hc-secondary" onClick={()=>void prepare()}>{busy?'Please wait…':'Preview assignment / import'}</button>
 {preview.length>0&&<><h3>Review before saving</h3><div className="hc-table-wrap"><table><thead><tr><th>Include</th><th>Member</th><th>Result</th><th>Current home cell</th><th>Details</th></tr></thead><tbody>{preview.map(p=><tr key={p.index}><td><input type="checkbox" aria-label={'Include row '+(p.index+1)} checked={!excluded.includes(p.index)} onChange={e=>{setExcluded(e.target.checked?excluded.filter(i=>i!==p.index):[...excluded,p.index]);setConfirmed(false);setRequestId(crypto.randomUUID());}}/></td><td>{p.name||'Row '+(p.index+1)}</td><td>{p.status.replaceAll('_',' ')}</td><td>{p.current_cells?.join(', ')||'—'}</td><td>{p.message}</td></tr>)}</tbody></table></div>
 <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed the included rows{hasExisting?' and confirm the existing member identities':''}. Existing profiles and preferences stay unchanged.</label>
 {hasConflict&&<><label><input type="checkbox" checked={transfer} onChange={e=>{setTransfer(e.target.checked);setRequestId(crypto.randomUUID());}}/>Submit the cell conflicts for coordinator / church administrator review. Keep their current cells until approval.</label><label>Reason for transfer request<textarea maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);setRequestId(crypto.randomUUID());}}/></label></>}
 <button type="button" disabled={!confirmed||!included.length||included.some(p=>p.status==='invalid')||hasConflict&&(!transfer||reason.trim().length<5)} onClick={async()=>{setBusy(true);setError('');try{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save',cell_id:cell,request_id:requestId,rows:included.map(p=>p.row),source:mode==='csv'?'csv':'form',confirm_preview:true,confirm_existing:hasExisting,request_transfers:transfer,reason})});const j=await r.json();if(!r.ok)throw Error(j.message);const pending=j.results.filter((x:{action:string})=>x.action==='transfer_requested').length;setMessage('Saved '+j.results.length+' row(s). '+(pending?pending+' transfer request(s) await review; current cells are unchanged.':'Home cell assignments are up to date.'));setPreview([]);setConfirmed(false);window.dispatchEvent(new Event('hco-transfer-updated'));await onSaved();}catch(e){setError(e instanceof Error?e.message:'Save failed.');}finally{setBusy(false);}}}>Save included rows</button>
 </>}
 </fieldset></section>;
}
