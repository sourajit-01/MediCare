import React, { useState } from 'react';
import { CalendarDays, CircleCheck, HeartPulse, Search, ShieldCheck, Stethoscope, UserRound, UsersRound } from 'lucide-react';
import { api } from './api';
import { Avatar, Badge, Brand, Button, DataState, ErrorMessage, Field, IconTile, PageHeading, Panel, useData, useSubmit } from './ui';

export function Account({config,onLogin,resetToken,themeButton}) {
  const [screen,setScreen]=useState(resetToken?'reset':'login');
  const [role,setRole]=useState('patient');
  const [message,setMessage]=useState('');
  const [backendError,setBackendError]=useState('');
  const task=useSubmit((data)=>{
    if (data.id) onLogin(data);
    else {
      setMessage(data.message);
      if (screen==='reset') { window.history.replaceState(null,'',window.location.pathname);setScreen('login'); }
    }
  });
  const titles={login:'Welcome back',register:'Create your account',forgot:'Reset your password',reset:'Choose a new password'};
  const descriptions={login:'Sign in to your MediCare AI care portal.',register:'Create a patient or clinician account.',forgot:'We’ll send a reset link to your account email.',reset:'Use at least 12 characters for your new password.'};
  function send(e){
    e.preventDefault();setMessage('');
    const data=Object.fromEntries(new FormData(e.currentTarget));
    if(screen==='register') data.role=role;
    if(screen==='reset') data.token=resetToken;
    task.submit(()=>api('/auth/'+screen,{method:'POST',body:data}));
  }
  const go=(next)=>{setScreen(next);setMessage('');setBackendError('');};
  const demo=(role)=>{setBackendError('');api('/auth/demo',{method:'POST',body:{role}}).then(onLogin).catch((failure)=>setBackendError(failure.message));};
  return <div className="auth-layout"><div className="auth-visual"><Brand/><div><span className="hero-kicker"><HeartPulse size={16}/> MEDICARE AI</span><h2>Your health,<br/>in focus.</h2><p>Manage appointments and medical records in one care portal.</p></div><div className="auth-safe"><ShieldCheck size={18}/> Protected accounts and records</div></div>
  <main className="auth-main"><div className="auth-theme">{themeButton}</div><div className="auth-content"><div className="mobile-brand"><Brand/></div><h1>{titles[screen]}</h1><p className="muted">{descriptions[screen]}</p>
    <form className="form-stack" onSubmit={send} key={screen}>
      {screen==='register'&&<><div className="segmented">{[['patient','Patient'],['doctor','Doctor']].map(([key,label])=><button key={key} type="button" aria-pressed={role===key} onClick={()=>setRole(key)}>{label}</button>)}</div><Field label="Full name"><input name="name" required maxLength={100} autoComplete="name"/></Field>{role==='doctor'&&<Field label="Specialization"><input name="specialty" required maxLength={80}/></Field>}</>}
      {screen!=='reset'&&<Field label="Email address"><input name="email" required type="email" maxLength={254} autoComplete="email" placeholder="you@example.com"/></Field>}
      {screen!=='forgot'&&<Field label={screen==='reset'?'New password':'Password'}><input name="password" required type="password" autoComplete={screen==='login'?'current-password':'new-password'} maxLength={128} minLength={screen==='login'?1:12}/></Field>}
      {screen==='login'&&<button type="button" className="text-link align-end" onClick={()=>go('forgot')}>Forgot password?</button>}
      {message&&<div className="notice"><CircleCheck size={17}/>{message}</div>}<ErrorMessage>{backendError||task.error}</ErrorMessage>
      <Button type="submit" disabled={task.busy}>{task.busy?'Please wait…':{login:'Sign in',register:'Create account',forgot:'Send reset link',reset:'Update password'}[screen]}</Button>
    </form>
    {screen==='login'?<p className="auth-switch">New to MediCare AI? <button className="text-link" type="button" onClick={()=>go('register')}>Create an account</button></p>:<p className="auth-switch"><button type="button" className="text-link" onClick={()=>go('login')}>Back to sign in</button></p>}
    {config.demo&&screen==='login'&&<div className="demo-options"><p>Explore a demo account</p>{[['patient','Patient'],['doctor','Doctor'],['admin','Admin']].map(([key,label])=><Button key={key} variant="secondary" onClick={()=>demo(key)}>{label}</Button>)}</div>}
  </div></main></div>;
}

export function Profile({user,onSave}) {
  const task=useSubmit(onSave);
  function save(e) {
    e.preventDefault();
    const body=Object.fromEntries(new FormData(e.currentTarget));
    task.submit(()=>api('/me',{method:'PATCH',body}));
  }
  return <><PageHeading title="Profile and settings" description="Manage your contact information and clinician profile."/><Panel title="Personal details" className="profile-panel">
    <div className="practitioner modal-practitioner"><Avatar name={user.name}/><div><strong>{user.name}</strong><p>{user.role==='doctor'?(user.verified?'Verified doctor':'Doctor · awaiting verification'):user.role==='admin'?'Administrator':'Patient'}</p></div></div>
    <form className="form-stack" onSubmit={save}><div className="form-grid">
      <Field label="Full name"><input name="name" required maxLength={100} defaultValue={user.name}/></Field>
      <Field label="Email address"><input value={user.email} type="email" readOnly/></Field>
      <Field label="Phone number"><input name="phone" type="tel" maxLength={40} defaultValue={user.phone}/></Field>
      {user.role==='doctor'&&<><Field label="Specialty"><input name="specialty" required maxLength={80} defaultValue={user.specialty}/></Field><Field label="Clinic"><input name="clinic" maxLength={100} defaultValue={user.clinic}/></Field><Field label="Professional bio"><textarea rows={4} name="bio" maxLength={1000} defaultValue={user.bio}/></Field></>}
      </div><ErrorMessage>{task.error}</ErrorMessage><div><Button type="submit" disabled={task.busy}>{task.busy?'Saving…':'Save profile'}</Button></div></form>
  </Panel></>;
}

export function Admin({revision,onChanged,user}) {
  const [search,setSearch]=useState('');
  const [role,setRole]=useState('');
  const state=useData('/admin/users?'+new URLSearchParams({q:search,role}),revision);
  const task=useSubmit(()=>onChanged('Account updated.'));
  function update(target, action, enabled) {
    task.submit(()=>api('/admin/users/'+target.id,{method:'PATCH',body:{action,enabled}}));
  }
  return <><PageHeading title="Administration" description="Manage patient and doctor accounts and verify clinician profiles."/>
    <div className="metric-grid">{[['patients','Patient accounts',UsersRound],['doctors','Doctor accounts',Stethoscope],['appointments','Confirmed appointments',CalendarDays]].map(([key,label,Icon])=><article className="panel metric" key={key}><div className="metric-top"><IconTile icon={Icon}/><span>{label}</span></div><div className="metric-value">{state.data?.totals[key]??'—'}</div></article>)}</div>
    <div className="filter-row"><label className="search-field"><Search size={18}/><input value={search} maxLength={80} onChange={(e)=>setSearch(e.target.value)} placeholder="Search names or email" aria-label="Search accounts"/></label><div className="select-wrap"><select aria-label="Filter by role" value={role} onChange={(e)=>setRole(e.target.value)}><option value="">All roles</option><option value="doctor">Doctors</option><option value="patient">Patients</option><option value="admin">Admins</option></select></div></div>
    <Panel title="Accounts"><ErrorMessage>{task.error}</ErrorMessage><DataState state={{...state,data:state.data?.users??null}} empty="No matching accounts.">{(users)=>users.map((item)=><div key={item.id} className="record-row admin-row"><Avatar name={item.name}/><div className="record-main"><strong>{item.name}{item.id===user.id?' (you)':''}</strong><small>{item.email}{item.specialty?' · '+item.specialty:''}</small></div><Badge tone={item.active?'teal':'rose'}>{item.role} · {item.active?'active':'inactive'}</Badge><div className="row-actions">{item.role==='doctor'&&<Button variant="secondary" disabled={task.busy} onClick={()=>update(item,'verify',!item.verified)}>{item.verified?'Revoke verification':'Verify doctor'}</Button>}{item.role!=='admin'&&<Button variant="text" disabled={task.busy} onClick={()=>update(item,'activate',!item.active)}>{item.active?'Deactivate':'Activate'}</Button>}</div></div>)}</DataState></Panel>
  </>;
}
