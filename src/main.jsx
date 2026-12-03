import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Bell, CalendarDays, ChevronDown, Clock3, FileText, FlaskConical, FolderOpen, House, LayoutDashboard, LogOut, Menu, MessageCircleHeart, Moon, Pill, Search, Settings2, Shield, Stethoscope, Sun, UserRound, UsersRound, X } from 'lucide-react';
import { api } from './api';
import Dashboard from './Dashboard';
import { AppointmentDetails, Appointments, Availability, Booking, Doctors } from './Visits';
import { MetricDialog, Patients, RecordDialog, Records } from './Records';
import { Account, Admin, Profile } from './Account';
import Chat from './Chat';
import { Avatar, Badge, Brand, Button, DataState, ErrorMessage, IconButton, IconTile, Modal, Spinner, formatDay, useData } from './ui';
import '@fontsource-variable/dm-sans';
import './styles.css';
import './portal-shell.css';

const nav = {
  overview:['Overview',LayoutDashboard], appointments:['Appointments',CalendarDays], doctors:['Find a doctor',Stethoscope],
  records:['Medical records',FileText], prescriptions:['Prescriptions',Pill], reports:['Reports',FlaskConical],
  patients:['My patients',UsersRound], availability:['Availability',Clock3], admin:['Administration',Shield], profile:['Profile & settings',Settings2]
};
const access={patient:['overview','appointments','doctors','records','prescriptions','reports','profile'],doctor:['overview','appointments','patients','availability','profile'],admin:['admin','profile']};
const roleNames={patient:'Patient',doctor:'Doctor',admin:'Administrator'};
const bottomPages={
  patient:[['overview','Home',House],['appointments','Visits',CalendarDays],['records','Records',FolderOpen],['profile','Profile',UserRound]],
  doctor:[['overview','Home',House],['appointments','Visits',CalendarDays],['patients','Patients',UsersRound],['profile','Profile',UserRound]]
};
const getPage=(role)=>access[role].includes(location.hash.slice(1))?location.hash.slice(1):access[role][0];
const resetFromHash=()=>new URLSearchParams(location.hash.slice(1)).get('reset');
let startup;
function loadSession() {
  if (!startup) startup=(async ()=>{
    const config=await api('/config');
    if (resetFromHash()) return { config,user:null };
    const user=await api('/me').catch((e)=>{if(e.status===401)return null;throw e;});
    if (user || !config.demo || sessionStorage.getItem('medicare-demo-visited')) return {config,user};
    sessionStorage.setItem('medicare-demo-visited','1');
    return {config,user:await api('/auth/demo',{method:'POST',body:{role:'patient'}})};
  })();
  return startup;
}

function Portal({initialUser,config,onSignOut,themeButton}) {
  const [user,setUser]=useState(initialUser);
  const [page,setPage]=useState(()=>getPage(initialUser.role));
  const [revision,setRevision]=useState(0);
  const [notifyRevision,setNotifyRevision]=useState(0);
  const [mobile,setMobile]=useState(false);
  const [menu,setMenu]=useState(false);
  const [modal,setModal]=useState(null);
  const [chat,setChat]=useState(false);
  const chatLauncher=useRef(null);
  const [prompt,setPrompt]=useState('');
  const [toast,setToast]=useState('');
  const [navError,setNavError]=useState('');
  const patient=user.role==='patient';
  const admin=user.role==='admin';
  const appointments=useData(admin?null:'/appointments',revision);
  const records=useData(patient?'/records':null,revision);
  const metrics=useData(patient?'/metrics':null,revision);
  const notifications=useData('/notifications',revision+notifyRevision);
  const unread=notifications.data?.filter((row)=>!row.read_at).length??0;
  const focusedVisit=modal?.type==='visit' && appointments.data?.find((visit)=>visit.id===modal.visitId);
  const activeTab=['reports','prescriptions'].includes(page)?'records':page==='doctors'?'appointments':page;

  useEffect(()=>{
    const hash=()=>{setPage(getPage(user.role));setMobile(false);setMenu(false);};
    window.addEventListener('hashchange',hash);
    return ()=>window.removeEventListener('hashchange',hash);
  },[user.role]);
  useEffect(()=>{
    if (!mobile) return;
    function dismiss(event) { if(event.key==='Escape') setMobile(false); }
    document.addEventListener('keydown',dismiss);
    return ()=>document.removeEventListener('keydown',dismiss);
  },[mobile]);
  useEffect(()=>{
    if (!toast) return;
    const timer=setTimeout(()=>setToast(''),4500);
    return ()=>clearTimeout(timer);
  },[toast]);
  useEffect(()=>{
    const interval=setInterval(()=>{if(!document.hidden)setNotifyRevision((value)=>value+1);},60_000);
    return ()=>clearInterval(interval);
  },[]);
  function go(next) {
    if(!access[user.role].includes(next))return;
    if(location.hash!=='#'+next) history.pushState(null,'','#'+next);
    setPage(next);setMobile(false);setMenu(false);window.scrollTo({top:0});
  }
  function changed(message) {
    setModal(null);setRevision((value)=>value+1);setToast(message);
  }
  function closeChat() {
    setChat(false);setPrompt('');
    requestAnimationFrame(()=>chatLauncher.current?.focus({preventScroll:true}));
  }
  function openReportChat() {setModal(null);setPrompt('Could you explain the following terms from a de-identified report? ');setChat(true);}
  const selectRecord=(record)=>setModal({type:'view',record});
  const manageVisit=(visit)=>setModal({type:'visit',visitId:visit.id});
  const reschedule=(visit)=>setModal({type:'booking',appointment:visit,doctor:{id:visit.doctor_id,name:visit.doctor_name,specialty:visit.specialty}});
  const upload=(person)=>setModal({type:'upload',patient:person});
  function signOut() {
    setNavError('');
    api('/auth/logout',{method:'POST'}).then(onSignOut).catch((e)=>{setNavError(e.message);});
  }
  function openNotifications() {setModal({type:'notifications'});setNotifyRevision((value)=>value+1);}
  const sections=admin?[['WORKSPACE',['admin']]]:patient?[['WORKSPACE',['overview','appointments','doctors']],['MY HEALTH',['records','prescriptions','reports']]]:[['PRACTICE',['overview','appointments','patients','availability']]];
  let screen;
  switch(page) {
    case 'overview': screen=<Dashboard user={user} appointments={appointments} records={records} metrics={metrics} go={go} openChat={()=>setChat(true)} openMetric={(kind)=>setModal({type:'metric',kind})} onSelectRecord={selectRecord} onManageVisit={manageVisit}/>;break;
    case 'appointments': screen=<Appointments user={user} state={appointments} go={go} onChanged={changed} onReschedule={reschedule}/>;break;
    case 'doctors': screen=<Doctors revision={revision} onBook={(doctor)=>setModal({type:'booking',doctor})}/>;break;
    case 'records': case 'prescriptions': case 'reports': screen=<Records key={page} page={page} state={records} onUpload={upload} onSelect={selectRecord} onExplain={openReportChat}/>;break;
    case 'patients': screen=<Patients revision={revision} onUpload={upload} onSelect={selectRecord} onWrite={(patient,kind)=>setModal({type:'write',patient,kind})}/>;break;
    case 'availability': screen=<Availability user={user} revision={revision} onChanged={changed}/>;break;
    case 'admin': screen=<Admin user={user} revision={revision} onChanged={changed}/>;break;
    case 'profile': screen=<Profile user={user} onSave={(updated)=>{setUser(updated);changed('Profile saved.');}}/>;break;
  }

  const link=(id)=>{
    const [label,Icon]=nav[id];
    return <a key={id} href={'#'+id} aria-current={page===id?'page':undefined} onClick={(e)=>{e.preventDefault();go(id);}}><Icon size={19}/>{label}</a>;
  };
  return <div className={'app-shell '+(bottomPages[user.role]?'has-bottom-nav':'')}>
    <a className="skip-link" href="#main-content" onClick={(event)=>{event.preventDefault();document.getElementById('main-content')?.focus();}}>Skip to content</a>
    {mobile&&<button className="sidebar-overlay" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}
    <aside className={'sidebar '+(mobile?'is-open':'')} id="portal-navigation" aria-label="Primary sidebar">
      <div className="sidebar-brand"><button type="button" onClick={()=>go(access[user.role][0])} aria-label="MediCare AI home"><Brand/></button><button className="mobile-close icon-btn" aria-label="Close navigation" onClick={()=>setMobile(false)}><X size={20}/></button></div>
      <nav className="sidebar-nav" aria-label="Main menu">{sections.map(([label,ids])=><div key={label}><p>{label}</p>{ids.map(link)}</div>)}<div><p>ACCOUNT</p>{link('profile')}</div></nav>
      <div className="sidebar-foot"><span><span className="secure-dot"/>{config.demo?'Demo workspace':'MediCare care portal'}</span><IconButton icon={LogOut} label="Sign out" onClick={signOut}/></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-btn" type="button" aria-label="Open navigation" aria-controls="portal-navigation" aria-expanded={mobile} onClick={()=>setMobile(true)}><Menu size={22}/></button><button className="mobile-wordmark" type="button" onClick={()=>go(access[user.role][0])} aria-label="MediCare AI home"><Brand/></button><span className="breadcrumb-root">{roleNames[user.role]} portal</span><span className="breadcrumb-divider">/</span><strong className="breadcrumb-current">{nav[page][0]}</strong></div>
        <div className="topbar-actions"><button className="top-search" type="button" aria-label="Search portal" onClick={()=>setModal({type:'search'})}><Search size={17}/><span>Search portal</span></button>{themeButton}<IconButton icon={Bell} label="Notifications" onClick={openNotifications}>{unread>0&&<span className="notification-dot"/>}</IconButton><div className="topbar-separator"/><div className="account-control">
          <button className="account-button" type="button" aria-label="Account menu" aria-expanded={menu} onClick={()=>setMenu(!menu)}><Avatar name={user.name}/><span><strong>{user.name}</strong><small>{roleNames[user.role]}</small></span><ChevronDown size={16}/></button>
          {menu&&<div className="account-menu"><Button variant="text" icon={Settings2} onClick={()=>go('profile')}>Profile & settings</Button><Button variant="text" icon={LogOut} onClick={signOut}>{config.demo?'Sign out or switch demo':'Sign out'}</Button></div>}
        </div></div>
      </header>
      <main id="main-content" className="main-content" tabIndex={-1}>
        <ErrorMessage>{navError}</ErrorMessage>
        {appointments.error&&page==='overview'&&<ErrorMessage>{appointments.error}</ErrorMessage>}
        <AnimatePresence mode="wait" initial={false}><motion.div className="page" key={page} initial={{opacity:0,y:6}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-4}} transition={{duration:.16}}>{screen}</motion.div></AnimatePresence>
        <footer className="workspace-footer"><span>MediCare AI</span><span>{config.demo?'Synthetic demo data':'Care portal'}</span></footer>
      </main>
    </div>
    {bottomPages[user.role]&&!mobile&&<nav className="bottom-nav" aria-label="Quick navigation">{bottomPages[user.role].map(([id,label,Icon])=><a key={id} href={'#'+id} aria-current={activeTab===id?'page':undefined} onClick={(event)=>{event.preventDefault();go(id);}}><span className="bottom-nav-icon"><Icon size={20}/></span><span>{label}</span></a>)}</nav>}
    {!admin&&<><Chat open={chat} onClose={closeChat} onBook={patient?()=>{go('doctors');setChat(false);setPrompt('');}:null} config={config} prompt={prompt}/><button ref={chatLauncher} hidden={chat||mobile} type="button" className="care-launch" onClick={()=>setChat(true)} aria-label="Open care assistant" aria-expanded={chat} aria-controls={chat?'care-assistant-panel':undefined}><MessageCircleHeart size={20}/><span>Care assistant</span></button></>}
    {focusedVisit&&<AppointmentDetails item={focusedVisit} user={user} onClose={()=>setModal(null)} onReschedule={reschedule} onChanged={changed}/>}
    {modal?.type==='booking'&&<Booking selection={modal} onClose={()=>setModal(null)} onDone={(message)=>{changed(message);go('appointments');}}/>}
    {modal?.type==='metric'&&<MetricDialog initial={modal.kind} onClose={()=>setModal(null)} onDone={changed}/>}
    {['upload','write','view'].includes(modal?.type)&&<RecordDialog reportMaxMb={config.reportMaxMb} dialog={modal} onClose={()=>setModal(null)} onDone={changed} onExplain={openReportChat}/>}
    {modal?.type==='search'&&<SearchPortal pages={access[user.role]} onClose={()=>setModal(null)} go={(next)=>{go(next);setModal(null);}}/>}
    {modal?.type==='notifications'&&<Notifications state={notifications} unread={unread} onClose={()=>setModal(null)} onChanged={()=>setNotifyRevision((value)=>value+1)}/>}
    {toast&&<div className="toast" role="status"><span className="secure-dot"/>{toast}<IconButton icon={X} label="Dismiss message" onClick={()=>setToast('')}/></div>}
  </div>;
}

function SearchPortal({pages,onClose,go}) {
  const [query,setQuery]=useState('');
  const matches=pages.filter((id)=>nav[id][0].toLowerCase().includes(query.trim().toLowerCase()));
  return <Modal label="Search portal" onClose={onClose}><label className="search-field"><Search size={18}/><input aria-label="Search pages" placeholder="Search pages and tools" value={query} onChange={(e)=>setQuery(e.target.value)}/></label><div className="search-results">{matches.length?matches.map((id)=><button className="record-row record-button" key={id} onClick={()=>go(id)}><IconTile icon={nav[id][1]}/><strong>{nav[id][0]}</strong></button>):<p className="muted">No matching pages.</p>}</div></Modal>;
}
function Notifications({state,unread,onClose,onChanged}) {
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  function read() {
    setError('');setSaving(true);
    api('/notifications/read',{method:'POST'}).then(onChanged).catch((failure)=>setError(failure.message)).finally(()=>setSaving(false));
  }
  return <Modal label="Notifications" onClose={onClose}><ErrorMessage>{error}</ErrorMessage><DataState state={state} empty="You’re all caught up.">{(items)=>items.map((item)=><div key={item.id} className="record-row"><IconTile icon={Bell} tone={item.read_at?'blue':'teal'}/><div className="record-main"><strong>{item.title}</strong><small>{item.body}</small><small>{formatDay(item.created_at)}</small></div>{!item.read_at&&<Badge>New</Badge>}</div>)}</DataState>{unread>0&&<div className="dialog-actions"><Button variant="secondary" disabled={saving} onClick={read}>{saving?'Saving…':'Mark all as read'}</Button></div>}</Modal>;
}

function App() {
  const [session,setSession]=useState(null);
  const [error,setError]=useState('');
  const [theme,setTheme]=useState(()=>localStorage.getItem('medicare-theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
  const [reset,setReset]=useState(resetFromHash);
  useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('medicare-theme',theme);},[theme]);
  function bootstrap(){setError('');loadSession().then(setSession).catch((e)=>{startup=null;setError(e.message);});}
  useEffect(bootstrap,[]);
  const themeButton=<IconButton icon={theme==='light'?Moon:Sun} label={theme==='light'?'Switch to dark mode':'Switch to light mode'} onClick={()=>setTheme(theme==='light'?'dark':'light')}/>;
  function login(user){setReset(null);history.replaceState(null,'','#'+access[user.role][0]);setSession({...session,user});}
  function signOut(){history.replaceState(null,'',location.pathname);setSession({...session,user:null});}
  return <MotionConfig reducedMotion="user">{session?.user?<Portal initialUser={session.user} config={session.config} themeButton={themeButton} onSignOut={signOut}/>:session?<Account config={session.config} onLogin={login} resetToken={reset} themeButton={themeButton}/>:<div className="startup"><Brand/>{error?<><ErrorMessage>{error}</ErrorMessage><Button onClick={bootstrap}>Try again</Button></>:<Spinner label="Opening your care portal…"/>}</div>}</MotionConfig>;
}

createRoot(document.getElementById('root')).render(<App/>);
