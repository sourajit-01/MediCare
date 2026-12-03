import React, { useState } from 'react';
import { CalendarCheck2, CalendarDays, CalendarPlus, Clock3, MapPin, Search, Trash2, Video } from 'lucide-react';
import { api } from './api';
import { Avatar, Badge, Button, DataState, ErrorMessage, Field, Modal, PageHeading, Panel, Status, formatDay, formatTime, useData, useSubmit } from './ui';

export function Doctors({ onBook,revision }) {
  const [search,setSearch] = useState('');
  const [specialty,setSpecialty] = useState('');
  const all=useData('/doctors?'+new URLSearchParams({q:search,specialty}),revision);
  const specialties=useData('/doctors/specialties',revision);
  return <>
    <PageHeading title="Find a doctor" description="Find a clinician by name, specialty, or clinic."/>
    <div className="filter-row"><label className="search-field"><Search size={18}/><input aria-label="Search doctors" placeholder="Search doctors or clinics" maxLength={80} value={search} onChange={(e)=>setSearch(e.target.value)}/></label><div className="select-wrap"><select aria-label="Filter by specialty" value={specialty} onChange={(e)=>setSpecialty(e.target.value)}><option value="">All specialties</option>{specialties.data?.map((item)=><option key={item}>{item}</option>)}</select></div></div>
    <DataState state={all} empty="No doctors match your search.">{(doctors)=><div className="doctor-grid">{doctors.map((d,i)=><article className="panel doctor-card" key={d.id}><div className="practitioner"><Avatar name={d.name} tone={['teal','violet','blue'][i%3]}/><div><h2>{d.name}</h2><p>{d.specialty}</p></div></div><p className="doctor-bio">{d.bio || 'Schedule a consultation to discuss your care.'}</p><p className="meta"><MapPin size={16}/>{d.clinic || 'Clinic details available from the doctor'}</p><div className="doctor-footer"><span className="meta"><Clock3 size={16}/>{d.next_at?'From '+formatDay(d.next_at,{month:'short',day:'numeric'}):'No open times'}</span><Button icon={CalendarPlus} onClick={()=>onBook(d)} disabled={!d.next_at}>View times</Button></div></article>)}</div>}</DataState>
  </>;
}

export function Booking({ selection,onClose,onDone }) {
  const doctor=selection.doctor;
  const reschedule=selection.appointment;
  const slots=useData('/doctors/'+doctor.id+'/slots');
  const [chosen,setChosen]=useState('');
  const submit=useSubmit(()=>onDone(reschedule?'Appointment rescheduled.':'Appointment confirmed.'));
  function save(e) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    submit.submit(()=>api('/appointments'+(reschedule?'/'+reschedule.id:''),{
      method:reschedule?'PATCH':'POST',
      body:reschedule?{action:'reschedule',slotId:chosen}:{slotId:chosen,reason:data.get('reason'),mode:data.get('mode')}
    }));
  }
  return <Modal label={reschedule?'Reschedule appointment':'Book an appointment'} onClose={onClose}><div className="practitioner modal-practitioner"><Avatar name={doctor.name}/><div><strong>{doctor.name}</strong><p>{doctor.specialty}</p></div></div>
    <form className="form-stack" onSubmit={save}>
      <DataState state={slots} empty="There are no available times.">{(items)=><Field label="Available times" help="Times are displayed in your local time zone."><div className="select-wrap"><select value={chosen} onChange={(e)=>setChosen(e.target.value)} required><option value="">Choose a time</option>{items.map((item)=><option key={item.id} value={item.id}>{formatDay(item.starts_at)} · {formatTime(item.starts_at)}</option>)}</select></div></Field>}</DataState>
      {!reschedule && <><Field label="Reason for visit"><textarea name="reason" rows="3" required maxLength={500} placeholder="Share a short reason with your care team"/></Field><Field label="Visit type"><div className="select-wrap"><select name="mode"><option>In person</option><option>Video visit</option></select></div></Field></>}
      <ErrorMessage>{submit.error}</ErrorMessage><div className="dialog-actions"><Button variant="secondary" onClick={onClose}>Close</Button><Button disabled={!chosen || submit.busy} type="submit" icon={CalendarCheck2}>{submit.busy?'Saving…':reschedule?'Save new time':'Confirm appointment'}</Button></div>
    </form>
  </Modal>;
}

const isFuture=(item)=>new Date(item.starts_at)>new Date();

function VisitActions({ item,user,onReschedule,onConfirm }) {
  if (item.status!=='confirmed') return null;
  const upcoming=isFuture(item);
  if (user.role==='patient' && !upcoming) return null;
  return <>
    {user.role==='patient'&&<Button variant="secondary" onClick={()=>onReschedule(item)}>Reschedule</Button>}
    {user.role==='doctor'&&!upcoming&&<Button variant="secondary" onClick={()=>onConfirm('complete')}>Complete</Button>}
    <Button variant="text" onClick={()=>onConfirm('cancel')}>Cancel visit</Button>
  </>;
}

function ConfirmVisit({ selection,onClose,onChanged }) {
  const cancelling=selection.action==='cancel';
  const task=useSubmit(()=>{
    onClose();
    onChanged(cancelling?'Appointment cancelled.':'Appointment completed.');
  });
  return <Modal label={cancelling?'Cancel appointment?':'Complete appointment?'} onClose={onClose}>
    <p className="muted">{formatDay(selection.item.starts_at)} at {formatTime(selection.item.starts_at)}. The patient and doctor will see the update.</p>
    <ErrorMessage>{task.error}</ErrorMessage>
    <div className="dialog-actions">
      <Button variant="secondary" onClick={onClose}>{cancelling?'Keep appointment':'Go back'}</Button>
      <Button disabled={task.busy} variant={cancelling?'danger':'primary'} onClick={()=>task.submit(()=>api('/appointments/'+selection.item.id,{method:'PATCH',body:{action:selection.action}}))}>
        {task.busy?'Saving…':cancelling?'Cancel appointment':'Mark complete'}
      </Button>
    </div>
  </Modal>;
}

export function AppointmentDetails({ item,user,onClose,onReschedule,onChanged }) {
  const [confirm,setConfirm]=useState(null);
  if (confirm) return <ConfirmVisit selection={{item,action:confirm}} onClose={()=>setConfirm(null)} onChanged={onChanged}/>;
  const name=user.role==='patient'?item.doctor_name:item.patient_name;
  const video=item.mode==='Video visit';
  return <Modal label="Visit details" onClose={onClose}>
    <div className="practitioner visit-detail-heading">
      <Avatar name={name}/>
      <div><strong>{name}</strong><p>{item.specialty}</p></div>
      <Status status={item.status}/>
    </div>
    <dl className="visit-detail-list">
      <div><dt><CalendarDays size={17}/>Date</dt><dd>{formatDay(item.starts_at,{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</dd></div>
      <div><dt><Clock3 size={17}/>Time</dt><dd>{formatTime(item.starts_at)}</dd></div>
      <div><dt>{video?<Video size={17}/>:<MapPin size={17}/>}Location</dt><dd>{video?'Video visit · contact clinic for link':item.clinic||'In person'}</dd></div>
    </dl>
    {item.reason&&<div className="visit-detail-reason"><h3>Reason for visit</h3><p>{item.reason}</p></div>}
    <div className="dialog-actions">
      <VisitActions item={item} user={user} onReschedule={onReschedule} onConfirm={setConfirm}/>
      <Button onClick={onClose}>Done</Button>
    </div>
  </Modal>;
}

export function Appointments({ user,state,go,onReschedule,onChanged }) {
  const [filter,setFilter]=useState('upcoming');
  const [confirm,setConfirm]=useState(null);
  const data=state.data?.filter((item)=>filter==='all'||(filter==='upcoming'?item.status==='confirmed'&&isFuture(item):item.status!=='confirmed'||!isFuture(item)));
  return <>
    <PageHeading title="Appointments" description="Review upcoming visits and appointment history." action={user.role==='patient'&&<Button icon={CalendarPlus} onClick={()=>go('doctors')}>Book a visit</Button>}/>
    <div className="segmented" aria-label="Appointment filter">{[['upcoming','Upcoming'],['past','Past and cancelled'],['all','All visits']].map(([key,label])=><button key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}</button>)}</div>
    <DataState state={{...state,data}} empty="No appointments in this view.">{(items)=><div className="list-stack">{items.map((item)=>{
      const name=user.role==='patient'?item.doctor_name:item.patient_name;
      return <article className="panel visit-row" key={item.id}><div className="practitioner"><Avatar name={name}/><div><h2>{name}</h2><p>{item.specialty} · {item.reason}</p></div></div><div className="visit-row-date"><span className="meta"><CalendarDays size={16}/>{formatDay(item.starts_at)} · {formatTime(item.starts_at)}</span><span className="meta"><MapPin size={16}/>{item.mode==='In person'?(item.clinic||'In person'):'Video visit · contact clinic for link'}</span></div><div className="row-actions"><Status status={item.status}/><VisitActions item={item} user={user} onReschedule={onReschedule} onConfirm={(action)=>setConfirm({item,action})}/></div></article>;
    })}</div>}</DataState>
    {confirm&&<ConfirmVisit selection={confirm} onClose={()=>setConfirm(null)} onChanged={onChanged}/>}
  </>;
}

export function Availability({ user,revision,onChanged }) {
  const state=useData('/availability',revision);
  const mutation=useSubmit(()=>onChanged('Availability updated.'));
  function add(e){
    e.preventDefault();
    const form=e.currentTarget;
    const date=new Date(new FormData(form).get('time'));
    if (Number.isNaN(date.getTime())) return;
    mutation.submit(async ()=>{await api('/availability',{method:'POST',body:{startsAt:date.toISOString()}});form.reset();});
  }
  return <>
    <PageHeading title="Availability" description="Publish your 30-minute appointment times."/>
    <div className="dashboard-grid"><Panel title="Published times"><DataState state={state} empty="No future times published.">{(items)=>items.map((item)=><div className="record-row" key={item.id}><span className="meta"><Clock3 size={17}/>{formatDay(item.starts_at)} · {formatTime(item.starts_at)}</span>{item.booked?<Badge>Booked</Badge>:<Button icon={Trash2} variant="text" disabled={mutation.busy} onClick={()=>mutation.submit(()=>api('/availability/'+item.id,{method:'DELETE'}))}>Remove</Button>}</div>)}</DataState></Panel>
    <Panel title="Add a time"><form className="form-stack" onSubmit={add}><Field label="Date and time" help="Uses your device’s local time zone."><input type="datetime-local" name="time" required/></Field>{!user.verified&&<div className="notice">Verify your doctor profile with an administrator before publishing times.</div>}<ErrorMessage>{mutation.error}</ErrorMessage><Button icon={CalendarPlus} type="submit" disabled={!user.verified||mutation.busy}>{mutation.busy?'Saving…':'Publish time'}</Button></form></Panel></div>
  </>;
}
