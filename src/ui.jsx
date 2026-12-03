import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, FileText, HeartPulse, LoaderCircle, X } from 'lucide-react';
import { api } from './api';

export const formatDay = (date, options = { month:'short',day:'numeric',year:'numeric' }) =>
  date ? new Intl.DateTimeFormat(undefined,options).format(new Date(date)) : '—';
export const formatTime = (date) => formatDay(date,{ hour:'numeric',minute:'2-digit' });
export const initials = (name='') => name.trim().replace(/^Dr\.\s*/i,'').split(/\s+/).filter(Boolean).slice(0,2).map((word)=>word[0]).join('').toUpperCase();
export const localDate = (value=new Date()) => new Date(value.getTime()-value.getTimezoneOffset()*60000).toISOString().slice(0,10);

export function useData(path, revision=0) {
  const initial = { path,data:null,error:'',loading:true };
  const [state,setState] = useState(initial);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setState((previous)=>previous.path===path?{...previous,loading:true,error:''}:initial);
    api(path,{ signal:controller.signal }).then((data)=>setState({path,data,error:'',loading:false})).catch((error)=>{
      if (!controller.signal.aborted) setState({path,data:null,error:error.message,loading:false});
    });
    return () => controller.abort();
  },[path,revision]);
  return state.path===path ? state : initial;
}

export function Brand() {
  return <div className="brand"><span className="brand-mark"><HeartPulse size={22}/></span><span>MediCare<span className="brand-ai"> AI</span><small>Care portal</small></span></div>;
}
export function Button({ children,variant='primary',icon:Icon,type='button',className='',...props }) {
  return <button type={type} className={'btn btn-'+variant+' '+className} {...props}>{Icon && <Icon size={17}/>}<span>{children}</span></button>;
}
export function IconButton({ icon:Icon,label,children,...props }) {
  return <button type="button" className="icon-btn" aria-label={label} title={label} {...props}><Icon size={19}/>{children}</button>;
}
export function Avatar({ name,tone='teal',className='' }) {
  return <span className={'avatar tone-'+tone+' '+className} aria-hidden="true">{initials(name)}</span>;
}
export function IconTile({ icon:Icon,tone='teal' }) {
  return <span className={'icon-tile tone-'+tone}><Icon size={20}/></span>;
}
export function Badge({ children,tone='teal' }) { return <span className={'badge tone-'+tone}>{children}</span>; }
export function Status({ status }) {
  return <Badge tone={status==='cancelled'?'rose':status==='completed'?'blue':'teal'}>{status[0].toUpperCase()+status.slice(1)}</Badge>;
}
export function ErrorMessage({ children }) { return children ? <div role="alert" className="error"><CircleAlert size={17}/><span>{children}</span></div> : null; }
export function Spinner({ label='Loading…' }) { return <div role="status" className="loading"><LoaderCircle size={21}/>{label}</div>; }
export function Empty({ icon:Icon=FileText,title,description,children }) {
  return <div className="empty"><IconTile icon={Icon}/><strong>{title}</strong>{description && <p>{description}</p>}{children}</div>;
}
export function Panel({ title,subtitle,action,children,className='' }) {
  return <section className={'panel '+className}><div className="panel-header"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>{children}</section>;
}
export function Field({ label,children,help }) { return <label className="field"><span>{label}</span>{children}{help && <small>{help}</small>}</label>; }
export function DataState({ state,children,empty='Nothing to show yet.' }) {
  if (state.error) return <ErrorMessage>{state.error}</ErrorMessage>;
  if (state.loading && state.data===null) return <Spinner/>;
  if (!state.data || (Array.isArray(state.data) && !state.data.length)) return <Empty title={empty}/>;
  return children(state.data);
}
export function Modal({ label,onClose,children,wide=false }) {
  const node = useRef(null);
  const titleId=useId();
  useEffect(()=>{
    const el=node.current;
    el.showModal();
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{ document.body.style.overflow=overflow; if(el.open) el.close(); };
  },[]);
  return createPortal(<dialog ref={node} className={'modal '+(wide?'wide':'')} aria-labelledby={titleId} onCancel={(event)=>{event.preventDefault();onClose();}} onClick={(event)=>{if(event.target===event.currentTarget) onClose();}}>
    <div className="modal-inner"><header><h2 id={titleId}>{label}</h2><IconButton icon={X} label="Close" onClick={onClose}/></header>{children}</div>
  </dialog>,document.body);
}
export function PageHeading({ title,description,action }) {
  return <div className="page-heading"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>;
}
export function useSubmit(after) {
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(operation) {
    if (busy) return;
    setBusy(true);setError('');
    try { const result=await operation(); after?.(result); }
    catch (problem) { setError(problem.message); }
    finally { setBusy(false); }
  }
  return { submit,error,busy };
}
