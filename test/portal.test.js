import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connect, migrate } from '../server/db.js';
import { makeApp } from '../server/app.js';
import { seedDemo } from '../server/seed.js';
import { digest, token } from '../server/security.js';

test('MediCare portal API', async (t) => {
  const db = await connect({url:process.env.TEST_DATABASE_URL || '',local:'memory://'});
  await migrate(db);
  await migrate(db);
  await seedDemo(db);
  const objects = new Map();
  const storage = { put:async(k,v)=>objects.set(k,v), get:async(k)=>objects.get(k), remove:async(k)=>objects.delete(k) };
  const origin = 'https://medicare-ai-portal.vercel.app';
  const alias = 'https://medicare-ai-orpin.vercel.app';
  const server = createServer(makeApp({db,storage,demo:true,origin,additionalOrigins:alias})).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise((resolve)=>server.close(resolve));await db.close();});
  const base='http://127.0.0.1:'+server.address().port+'/api';
  function client() {
    let cookie='';
    return async (path,{method='GET',body,from=origin}={})=>{
      const form=body instanceof FormData;
      const response=await fetch(base+path,{method,headers:{Origin:from,Cookie:cookie,...(body&&!form?{'Content-Type':'application/json'}:{})},body:body&&!form?JSON.stringify(body):body});
      const newCookie=response.headers.get('set-cookie');
      if(newCookie) cookie=newCookie.split(';')[0];
      const output=response.headers.get('content-type')?.includes('json')?await response.json():await response.text();
      return {status:response.status,body:output,headers:response.headers};
    };
  }
  const patient=client(), clinician=client(), admin=client(), stranger=client(), applicant=client();
  let alex, doctor, jordan, appointment, report, doctorList;
  const post=(body)=>({method:'POST',body});
  const patch=(body)=>({method:'PATCH',body});

  await t.test('write origin checks accept canonical and alias origins only', async()=>{
    for (const from of [origin,alias,'http://localhost:3001']) {
      assert.equal((await stranger('/auth/register',{...post({}),from})).status,400);
    }
    for (const from of ['https://unrelated.invalid',alias+'.example.test',alias+':8443',alias+'/']) {
      assert.equal((await stranger('/auth/register',{...post({}),from})).status,403);
    }
    for (const additionalOrigins of ['http://example.test','https://*.example.test',alias+'/path',alias+'?',alias+'#','https://name@'+new URL(alias).hostname]) {
      assert.throws(()=>makeApp({db,storage,origin,additionalOrigins}),/ADDITIONAL_PUBLIC_ORIGINS/);
    }
  });

  await t.test('sessions, registration and role separation', async()=>{
    assert.equal((await patient('/records')).status,401);
    assert.equal((await patient('/auth/demo',{...post({role:'patient'}),from:'https://unrelated.invalid'})).status,403);
    const login=await patient('/auth/demo',post({role:'patient'}));
    assert.equal(login.status,200);
    assert.match(login.headers.get('set-cookie'),/HttpOnly.*SameSite=Lax/i);
    alex=login.body;
    doctor=(await clinician('/auth/demo',post({role:'doctor'}))).body;
    const staff=(await admin('/auth/demo',post({role:'admin'}))).body;
    assert.equal(staff.role,'admin');
    assert.equal((await admin('/records')).status,403);
    assert.equal((await patient('/admin/users')).status,403);
    const invalid=await stranger('/auth/register',post({name:'Sample',email:'invalid',password:'x',role:'patient'}));
    assert.equal(invalid.status,400);
    const signup=await stranger('/auth/register',post({name:'Sample Patient',email:'patient2@example.test',password:'Sample-patient-pass-21',role:'patient'}));
    assert.equal(signup.status,201);
    jordan=signup.body;
    const profile=await stranger('/me',patch({name:'Updated Sample',phone:'555 1234'}));
    assert.equal(profile.body.name,'Updated Sample');
    assert.equal((await clinician('/patients/'+jordan.id+'/records')).status,404);
  });

  await t.test('availability, concurrent booking, reschedule and cancellation', async()=>{
    doctorList=(await patient('/doctors?specialty=Cardiology')).body;
    assert.equal(doctorList.length,1);
    assert.equal(doctorList[0].id,doctor.id);
    const available=(await patient('/doctors/'+doctor.id+'/slots')).body;
    const startsAt=new Date(Date.now()+20*86400000).toISOString();
    const publication=await clinician('/availability',post({startsAt}));
    assert.equal(publication.status,201);
    assert.equal((await clinician('/availability',post({startsAt:new Date(Date.parse(startsAt)+600000).toISOString()}))).status,409);
    assert.equal((await clinician('/availability/'+publication.body.id,{method:'DELETE'})).status,204);
    const calls=await Promise.all([patient,stranger].map((user)=>user('/appointments',post({slotId:available[0].id,reason:'Fictional checkup',mode:'In person'}))));
    assert.deepEqual(calls.map((result)=>result.status).sort(),[201,409]);
    const winner=calls[0].status===201?patient:stranger;
    const other=winner===patient?stranger:patient;
    appointment=calls.find((result)=>result.status===201).body.id;
    assert.equal((await other('/appointments/'+appointment,patch({action:'cancel'}))).status,404);
    assert.equal((await winner('/appointments/'+appointment,patch({action:'reschedule',slotId:available[1].id}))).status,200);
    assert.equal((await winner('/appointments/'+appointment,patch({action:'cancel'}))).status,200);
    assert.equal((await clinician('/availability/'+available[1].id,{method:'DELETE'})).status,204);
    assert.equal((await winner('/appointments/'+appointment,patch({action:'cancel'}))).status,409);
    const [soon,past] = (await db.query(`INSERT INTO slots (doctor_id,starts_at) VALUES
      ($1,now()+interval '2 hours'),($1,now()-interval '2 hours') RETURNING id`,[doctor.id])).rows;
    await db.query("INSERT INTO appointments (slot_id,patient_id,reason,mode) VALUES ($1,$2,'Synthetic reminder','In person')",[soon.id,alex.id]);
    const completed=(await db.query("INSERT INTO appointments (slot_id,patient_id,reason,mode) VALUES ($1,$2,'Synthetic past visit','In person') RETURNING id",[past.id,alex.id])).rows[0];
    assert.equal((await clinician('/appointments/'+completed.id,patch({action:'complete'}))).status,200);
    assert.ok((await patient('/notifications')).body.some((item)=>item.title==='Upcoming appointment'));
    assert.ok((await winner('/notifications')).body.some((item)=>item.title==='Appointment rescheduled'));
    assert.equal((await winner('/notifications/read',post({}))).status,204);
    assert.ok((await winner('/notifications')).body.every((item)=>item.read_at));
  });

  await t.test('private files, clinical records, audit events and dashboard readings', async()=>{
    const forged=new FormData();
    forged.append('title','Test report');
    forged.append('file',new Blob(['not a PDF'],{type:'application/pdf'}),'test.pdf');
    assert.equal((await patient('/reports',post(forged))).status,415);
    const form=new FormData();
    form.append('title','Synthetic example report');
    form.append('file',new Blob(['%PDF-1.4\nSynthetic fixture\n%%EOF'],{type:'application/pdf'}),'fixture.pdf');
    assert.equal((await patient('/reports',post(form))).status,201);
    report=(await patient('/records')).body.find((record)=>record.title==='Synthetic example report');
    assert.ok(report?.id);
    assert.equal(report.object_key,undefined);
    assert.equal((await stranger('/reports/'+report.id+'/download')).status,404);
    assert.equal((await admin('/reports/'+report.id+'/download')).status,403);
    const download=await clinician('/reports/'+report.id+'/download');
    assert.equal(download.status,200);
    assert.match(download.headers.get('content-disposition'),/^attachment/);
    assert.match(download.body,/^%PDF/);
    assert.equal((await clinician('/patients/'+alex.id+'/records',post({kind:'prescription',title:'Synthetic medication review',detail:'Test entry for clinical workflow.'}))).status,201);
    assert.ok((await patient('/records')).body.some((item)=>item.title==='Synthetic medication review'));
    assert.equal((await patient('/metrics',post({kind:'heart',value:74,date:new Date().toISOString().slice(0,10)}))).status,201);
    assert.ok((await patient('/metrics')).body.some((item)=>item.kind==='heart'&&item.value===74));
    assert.ok((await db.query("SELECT 1 FROM audit_events WHERE action='reports.download'")).rowCount);
  });

  await t.test('doctor verification, password reset and emergency chat', async()=>{
    const signup=await applicant('/auth/register',post({name:'Dr. Sample',email:'doctor2@example.test',password:'Sample-doctor-pass-21',role:'doctor',specialty:'General Medicine'}));
    assert.equal(signup.status,201);
    const startsAt=new Date(Date.now()+10*86400000).toISOString();
    assert.equal((await applicant('/availability',post({startsAt}))).status,403);
    assert.equal((await admin('/admin/users/'+signup.body.id,patch({action:'verify',enabled:true}))).status,200);
    assert.equal((await applicant('/availability',post({startsAt}))).status,201);
    assert.equal((await admin('/admin/users/'+signup.body.id,patch({action:'activate',enabled:false}))).status,200);
    assert.equal((await applicant('/me')).status,401);
    const reset=token();
    await db.query("INSERT INTO reset_tokens VALUES ($1,$2,now()+interval '30 minutes')",[digest(reset),jordan.id]);
    assert.equal((await stranger('/auth/reset',post({token:reset,password:'New-strong-pass-21!'}))).status,200);
    assert.equal((await stranger('/auth/reset',post({token:reset,password:'Other-strong-pass-21!'}))).status,400);
    assert.equal((await stranger('/auth/login',post({email:'patient2@example.test',password:'New-strong-pass-21!'}))).status,200);
    const message=(content)=>({consent:true,messages:[{role:'user',content}]});
    const urgent=await patient('/chat',post(message('I have severe chest pain now')));
    assert.equal(urgent.body.emergency,true);
    assert.match(urgent.body.reply,/emergency number immediately/);
    assert.equal((await patient('/chat',post(message('Send this to private@example.test')))).status,400);
    if(!process.env.OPENAI_API_KEY) {
      const report=await patient('/chat',post(message('What does CBC mean on a report?')));
      assert.equal(report.body.demo,true);
      assert.match(report.body.reply,/complete blood count/i);
      const visit=await patient('/chat',post({
        consent:true,
        messages:[
          { role:'user',content:'What does CBC mean on a report?' },
          { role:'assistant',content:report.body.reply },
          { role:'user',content:'What questions should I bring to my next visit?' }
        ]
      }));
      assert.match(visit.body.reply,/main concerns/);
    }
  });
});
