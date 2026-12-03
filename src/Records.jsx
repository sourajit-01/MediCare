import React, { useState } from 'react';
import { Download, FilePlus2, FileText, HeartPulse, Pill, Plus, Search, Sparkles, UploadCloud, UsersRound } from 'lucide-react';
import { api } from './api';
import { kinds } from './Dashboard';
import { Avatar, Badge, Button, DataState, ErrorMessage, Field, IconTile, Modal, PageHeading, Panel, formatDay, localDate, useData, useSubmit } from './ui';

const descriptors={
  records:['Medical records','Review your visits, notes, and shared documents.'],
  prescriptions:['Prescriptions','Read prescriptions and written directions from your care team.'],
  reports:['Medical reports','Find reports from your care team and upload your own documents.']
};
const types={history:['Visit note',HeartPulse,'teal'],prescription:['Prescription',Pill,'violet'],report:['Report',FileText,'blue']};

export function RecordList({ state,filter='',onSelect }) {
  const data=state.data?.filter((row)=>!filter || row.kind===filter);
  return <DataState state={{...state,data}} empty="No matching records yet.">{(items)=>items.map((row)=>{
    const [label,Icon,tone]=types[row.kind];
    return <button className="record-row record-button" type="button" key={row.id} onClick={()=>onSelect(row)}><IconTile icon={Icon} tone={tone}/><span className="record-main"><strong>{row.title}</strong><small>{row.author_name} · {formatDay(row.created_at)}</small></span><Badge tone={tone}>{label}</Badge></button>;
  })}</DataState>;
}

export function Records({ page,state,onUpload,onSelect,onExplain }) {
  const [title,description]=descriptors[page];
  const [q,setQ]=useState('');
  const filter={prescriptions:'prescription',reports:'report'}[page];
  const matches=state.data?.filter((row)=>[row.title,row.author_name].join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <PageHeading title={title} description={description} action={page==='reports'&&<Button icon={UploadCloud} onClick={()=>onUpload(null)}>Upload report</Button>}/>
    {page==='reports'&&<div className="info-strip"><IconTile icon={Sparkles} tone="violet"/><div><strong>Questions about a report?</strong><p>Ask the assistant about terminology in a de-identified excerpt.</p></div><Button variant="secondary" onClick={onExplain}>Open assistant</Button></div>}
    <div className="filter-row"><label className="search-field"><Search size={18}/><input aria-label="Search records" placeholder="Search by title or author" value={q} onChange={(e)=>setQ(e.target.value)}/></label></div>
    <Panel title={page==='records'?'Care history':title}><RecordList state={{...state,data:matches}} filter={filter} onSelect={onSelect}/></Panel>
  </>;
}

export function Patients({ revision,onUpload,onSelect,onWrite }) {
  const [patient,setPatient]=useState(null);
  const [search,setSearch]=useState('');
  const patients=useData('/patients?'+new URLSearchParams({q:search}),revision);
  const records=useData(patient?'/patients/'+patient.id+'/records':null,revision);
  return <>
    <PageHeading title="My patients" description="Review care history and add records for patients connected to your practice."/>
    <div className="filter-row"><label className="search-field"><Search size={18}/><input aria-label="Search patients" placeholder="Search patient name" maxLength={80} value={search} onChange={(e)=>setSearch(e.target.value)}/></label></div>
    <div className="dashboard-grid patients-grid">
      <Panel title="Patients"><DataState state={patients} empty="No matching patients.">{(items)=>items.map((item)=><button key={item.id} aria-pressed={patient?.id===item.id} className="record-row record-button" onClick={()=>setPatient(item)}><Avatar name={item.name}/><span className="record-main"><strong>{item.name}</strong><small>Open patient record</small></span></button>)}</DataState></Panel>
      <Panel title={patient?.name || 'Patient records'}>{patient?<><div className="record-actions"><Button icon={Pill} onClick={()=>onWrite(patient,'prescription')}>New prescription</Button><Button variant="secondary" icon={FilePlus2} onClick={()=>onWrite(patient,'history')}>Add visit note</Button><Button variant="secondary" icon={UploadCloud} onClick={()=>onUpload(patient)}>Upload report</Button></div><RecordList key={patient.id} state={records} onSelect={onSelect}/></>:<div className="empty"><IconTile icon={UsersRound}/><strong>Select a patient</strong></div>}</Panel>
    </div>
  </>;
}

export function RecordDialog({dialog,onClose,onDone,onExplain,reportMaxMb=8}) {
  const {type,record,patient}=dialog;
  const mutation=useSubmit(()=>onDone(type==='upload'?'Report uploaded.':'Record saved.'));
  if (type==='view') return <Modal label={record.title} onClose={onClose}>
    <p className="muted">{record.author_name} · {formatDay(record.created_at)}</p>
    <p className="record-detail">{record.detail || 'This record has no written notes.'}</p>
    <div className="dialog-actions">{record.kind==='report'&&<Button variant="secondary" icon={Sparkles} onClick={onExplain}>Ask about report terms</Button>}{record.file_name&&<a className="btn btn-primary" href={'/api/reports/'+record.id+'/download'} download><Download size={17}/>Download file</a>}</div>
  </Modal>;
  function save(e) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    if (type==='upload'&&patient) form.append('patientId',patient.id);
    const path=type==='upload'?'/reports':'/patients/'+patient.id+'/records';
    const body=type==='upload'?form:{kind:dialog.kind,title:form.get('title'),detail:form.get('detail')};
    mutation.submit(async ()=>{
      if (type === 'upload' && form.get('file')?.size > reportMaxMb * 1024 * 1024) {
        throw new Error('Choose a report file up to '+reportMaxMb+' MB.');
      }
      return api(path,{method:'POST',body});
    });
  }
  return <Modal label={type==='upload'?'Upload medical report':dialog.kind==='prescription'?'Create prescription':'Add visit note'} onClose={onClose}>
    <form className="form-stack" onSubmit={save}>
      {patient&&<p className="muted">Patient · {patient.name}</p>}
      <Field label={type==='upload'?'Report title':dialog.kind==='prescription'?'Medication or prescription title':'Visit title'}><input name="title" maxLength={140} required/></Field>
      <Field label={type==='upload'?'Notes (optional)':dialog.kind==='prescription'?'Dosage, frequency, duration and instructions':'Clinical notes'}><textarea rows={5} name="detail" maxLength={type==='upload'?1000:5000} required={type!=='upload'}/></Field>
      {type==='upload'&&<Field label="Report file" help={'PDF, PNG, or JPEG up to '+reportMaxMb+' MB.'}><input name="file" type="file" accept=".pdf,.png,.jpg,.jpeg" required/></Field>}
      <ErrorMessage>{mutation.error}</ErrorMessage><div className="dialog-actions"><Button variant="secondary" onClick={onClose}>Close</Button><Button type="submit" disabled={mutation.busy}>{mutation.busy?'Saving…':type==='upload'?'Upload report':'Save record'}</Button></div>
    </form>
  </Modal>;
}

export function MetricDialog({initial,onClose,onDone}) {
  const mutation=useSubmit(()=>onDone('Reading saved.'));
  function save(e) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    mutation.submit(()=>api('/metrics',{method:'POST',body:{kind:data.get('kind'),value:Number(data.get('value')),date:data.get('date')}}));
  }
  return <Modal label="Log a health reading" onClose={onClose}><form className="form-stack" onSubmit={save}>
    <Field label="Metric"><div className="select-wrap"><select name="kind" defaultValue={initial}>{kinds.map((kind)=><option key={kind.id} value={kind.id}>{kind.name} ({kind.unit})</option>)}</select></div></Field>
    <Field label="Reading"><input name="value" type="number" min="1" max="200000" step="1" required/></Field>
    <Field label="Reading date"><input name="date" type="date" max={localDate()} defaultValue={localDate()} required/></Field>
    <p className="muted">Saving the same metric and date replaces that day’s reading.</p>
    <ErrorMessage>{mutation.error}</ErrorMessage><div className="dialog-actions"><Button variant="secondary" onClick={onClose}>Close</Button><Button type="submit" icon={Plus} disabled={mutation.busy}>{mutation.busy?'Saving…':'Save reading'}</Button></div>
  </form></Modal>;
}
