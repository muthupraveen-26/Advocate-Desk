const BASE='http://localhost:3001/api/v1';
const PASSWORD='Phase5Test!2026';
const login=async()=>{const r=await fetch(BASE+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'phase3-advocate@example.test',password:PASSWORD})});const j=await r.json();return j.accessToken||j.access_token||j.token;};
const req=async(m,p,t,b)=>{const r=await fetch(BASE+p,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})},body:b?JSON.stringify(b):undefined});let d=null;try{d=await r.json()}catch{};return{status:r.status,data:d};};
const t=await login(); if(!t){console.log('LOGIN FAILED');process.exit(1)}
const today=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Kolkata'}));
const pad=n=>String(n).padStart(2,'0');
const ymd=`${today.getFullYear()}-${pad(today.getMonth()+1)}-${pad(today.getDate())}`;
let p=0,f=0; const rec=(n,ok,d='')=>{ok?p++:f++;console.log((ok?'PASS  ':'FAIL  ')+n+(d?' - '+d:''));};

const untimed=await req('POST','/tasks',t,{title:'p5-check untimed today',dueDate:ymd,status:'PENDING'});
rec('Create untimed task due today',untimed.status===201,String(untimed.status));
rec('Untimed task due today is NOT overdue',untimed.data?.isOverdue===false,JSON.stringify(untimed.data?.effectiveStatus));

const timed=await req('POST','/tasks',t,{title:'p5-check timed today',dueDate:ymd,dueTime:'00:01',status:'PENDING'});
rec('Create timed task due 00:01 today',timed.status===201,String(timed.status));
rec('Timed task past its time IS overdue',timed.data?.isOverdue===true,JSON.stringify(timed.data?.effectiveStatus));

const pastDate='2020-01-01';
const past=await req('POST','/tasks',t,{title:'p5-check past',dueDate:pastDate,status:'PENDING'});
rec('Untimed task from a past date is overdue',past.data?.isOverdue===true,JSON.stringify(past.data?.effectiveStatus));

const overdue=await req('GET','/tasks?filter=overdue&limit=100',t);
const titles=(overdue.data?.data||[]).map(x=>x.title);
rec('Overdue filter includes timed past-time task',titles.includes('p5-check timed today'));
rec('Overdue filter excludes untimed task due today',!titles.includes('p5-check untimed today'));

const dash=await req('GET','/dashboard/overdue-tasks',t);
const dashTitles=(dash.data||[]).map(x=>x.title);
rec('Dashboard overdue excludes untimed task due today',!dashTitles.includes('p5-check untimed today'));
rec('Dashboard overdue includes timed past-time task',dashTitles.includes('p5-check timed today'));

const badName=await req('POST','/clients',t,{phone:'9990001111'});
rec('Create client without name rejected',badName.status===400,String(badName.status));
const badPhone=await req('POST','/clients',t,{name:'No Phone Client'});
rec('Create client without mobile rejected',badPhone.status===400,String(badPhone.status));

const c=await req('POST','/clients',t,{name:'p5-check Client',phone:'9990002222'});
rec('Create client with name+mobile only',c.status===201,String(c.status));
const emptyName=await req('PUT','/clients/'+c.data.id,t,{name:'   '});
rec('Update client to blank name rejected',emptyName.status===400,String(emptyName.status));
const emptyPhone=await req('PUT','/clients/'+c.data.id,t,{phone:''});
rec('Update client to blank mobile rejected',emptyPhone.status===400,String(emptyPhone.status));
const fee=await req('PUT','/clients/'+c.data.id,t,{feeStatus:'PAID'});
rec('Fee status only accepts PENDING/RECEIVED',fee.status===404,String(fee.status));

for(const x of [untimed,timed,past]) await req('DELETE','/tasks/'+x.data.id,t);
await req('DELETE','/clients/'+c.data.id,t);
console.log(`\nRESULT ${p} passed, ${f} failed`);
process.exit(f?1:0);
