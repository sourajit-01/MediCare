import React, { lazy, Suspense, useState } from 'react';
import {
  Activity, CalendarDays, CalendarPlus, ClipboardList, Clock3,
  FlaskConical, Footprints, HeartPulse, MapPin, Pill, Plus, UsersRound, Video
} from 'lucide-react';
import { Avatar, Button, DataState, Empty, ErrorMessage, IconTile, Panel, Spinner, Status, formatDay, formatTime, localDate } from './ui';
import './dashboard.css';

const Trend = lazy(() => import('./Trend'));

const kinds = [
  { id: 'heart', name: 'Heart rate', unit: 'bpm', icon: HeartPulse, tone: 'rose' },
  { id: 'systolic', name: 'Systolic blood pressure', unit: 'mmHg', icon: Activity, tone: 'blue' },
  { id: 'steps', name: 'Daily steps', unit: 'steps', icon: Footprints, tone: 'teal' }
];

const recordTypes = {
  report: { label: 'Report', icon: FlaskConical, tone: 'blue' },
  prescription: { label: 'Prescription', icon: Pill, tone: 'violet' },
  history: { label: 'Care note', icon: ClipboardList, tone: 'teal' }
};

const appointmentLabels = {
  confirmed: 'Scheduled visit',
  cancelled: 'Cancelled visit',
  completed: 'Completed visit'
};

const shortDate = { month: 'short', day: 'numeric' };
const readingDate = (value) => value + 'T12:00:00';

function Metric({ def, reading, active, loading, onClick }) {
  return (
    <button type="button" className="panel care-metric" aria-pressed={active} onClick={onClick}>
      <div className="care-metric-title">
        <IconTile icon={def.icon} tone={def.tone} />
        <span>{def.name}</span>
      </div>
      <div className="care-metric-value">
        {reading ? reading.value.toLocaleString() : '—'}{reading && <span>{def.unit}</span>}
      </div>
      <p>{reading ? 'Recorded ' + formatDay(readingDate(reading.recorded_on), shortDate) : loading ? 'Loading…' : 'No readings yet'}</p>
    </button>
  );
}

function NextVisit({ state, visit, go, manage }) {
  return (
    <section className="panel care-next" aria-labelledby="next-visit-heading">
      <div className="care-next-heading">
        <h2 id="next-visit-heading">Next visit</h2>
        {visit && <Status status={visit.status} />}
      </div>
      {state.error ? <ErrorMessage>{state.error}</ErrorMessage> :
        state.loading && !state.data ? <Spinner label="Loading visits…" /> :
        visit ? <>
          <div className="care-next-doctor">
            <div className="care-date-tile" aria-hidden="true">
              <span>{formatDay(visit.starts_at, { month: 'short' })}</span>
              <strong>{formatDay(visit.starts_at, { day: 'numeric' })}</strong>
            </div>
            <div>
              <strong className="care-doctor-name">{visit.doctor_name}</strong>
              <p>{visit.specialty}</p>
            </div>
          </div>
          <div className="care-next-details">
            <p><Clock3 size={16} /> {formatDay(visit.starts_at, { weekday: 'short', ...shortDate })} at {formatTime(visit.starts_at)}</p>
            <p>{visit.mode === 'Video visit' ? <Video size={16} /> : <MapPin size={16} />} {visit.mode === 'Video visit' ? 'Video visit' : visit.clinic || 'In person'}</p>
          </div>
          <Button className="care-manage-button" variant="secondary" onClick={() => manage(visit)}>Manage visit</Button>
        </> : <Empty icon={CalendarDays} title="No upcoming visits">
          <Button variant="text" onClick={() => go('doctors')}>Find a doctor</Button>
        </Empty>}
    </section>
  );
}

function CareTimeline({ appointments, records, onVisit, onRecord }) {
  const [visible, setVisible] = useState(5);
  const visitEvents = (appointments.data || []).map((item) => ({
    id: 'visit-' + item.id,
    date: item.starts_at,
    title: item.doctor_name,
    label: appointmentLabels[item.status] || 'Appointment',
    icon: CalendarDays,
    tone: item.status === 'cancelled' ? 'rose' : 'teal',
    open: () => onVisit(item)
  }));
  const recordEvents = (records.data || []).map((item) => ({
    ...recordTypes[item.kind],
    id: 'record-' + item.id,
    date: item.created_at,
    title: item.title,
    open: () => onRecord(item)
  }));
  const events = [...visitEvents, ...recordEvents].sort((a, b) => new Date(b.date) - new Date(a.date));
  const pending = [appointments, records].some((state) => state.loading && !state.data);
  const failed = [appointments, records].some((state) => state.error);

  return (
    <Panel title="Care timeline" className="care-timeline-panel">
      {failed && <ErrorMessage>{events.length ? 'Some care events could not be loaded.' : 'Your care timeline could not be loaded.'}</ErrorMessage>}
      {pending && <Spinner label="Loading care history…" />}
      {!pending && !failed && !events.length && <Empty icon={ClipboardList} title="No care events yet" description="Appointments and records will appear here." />}
      {events.length > 0 &&
        <ol className="care-timeline">
          {events.slice(0, visible).map((event) => (
            <li key={event.id}>
              <button type="button" onClick={event.open} className="care-event">
                <IconTile icon={event.icon} tone={event.tone} />
                <span className="care-event-info"><strong>{event.title}</strong><small>{event.label}</small></span>
                <time dateTime={event.date}>{formatDay(event.date, shortDate)}</time>
              </button>
            </li>
          ))}
        </ol>}
      {events.length > visible &&
        <Button className="care-timeline-more" variant="text" onClick={() => setVisible((count) => count + 5)}>Show more</Button>}
      {events.length > 5 && events.length <= visible &&
        <Button className="care-timeline-more" variant="text" onClick={() => setVisible(5)}>Show fewer</Button>}
    </Panel>
  );
}

function AppointmentPreview({ appointment, onOpen }) {
  return (
    <button type="button" className="appointment-preview care-practice-visit" onClick={() => onOpen(appointment)}>
      <div className="practitioner">
        <Avatar name={appointment.patient_name} />
        <div><strong>{appointment.patient_name}</strong><p>{appointment.reason}</p></div>
        <Status status={appointment.status} />
      </div>
      <div className="visit-date">
        <CalendarDays size={16} /><span>{formatDay(appointment.starts_at, { weekday: 'short', ...shortDate })}</span>
        <Clock3 size={16} /><span>{formatTime(appointment.starts_at)}</span>
      </div>
    </button>
  );
}

function TrendSummary({ latest, previous, def }) {
  if (!latest) return null;
  const delta = previous ? latest.value - previous.value : null;
  const change = delta === 0
    ? 'Same as previous reading'
    : delta === null ? 'First recorded reading'
      : (delta > 0 ? '+' : '−') + Math.abs(delta).toLocaleString() + ' ' + def.unit + ' vs previous reading';
  return (
    <div className="care-trend-summary">
      <div className="care-latest-value">{latest.value.toLocaleString()} <span>{def.unit}</span></div>
      <div className="care-trend-note">
        <span>Latest reading · {formatDay(readingDate(latest.recorded_on), shortDate)}</span>
        <span>{change}</span>
      </div>
    </div>
  );
}

export default function Dashboard({ user, appointments, records, metrics, go, openMetric, onSelectRecord, onManageVisit }) {
  const [kind, setKind] = useState('heart');
  const [range, setRange] = useState(7);
  const def = kinds.find((item) => item.id === kind);
  const now = new Date();
  const upcoming = (appointments.data || [])
    .filter((item) => item.status === 'confirmed' && new Date(item.starts_at) > now)
    .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  const selectedReadings = (metrics.data || []).filter((item) => item.kind === kind);
  const dateFrom = new Date(now);
  dateFrom.setDate(dateFrom.getDate() - range + 1);
  const firstDay = localDate(dateFrom);
  const series = selectedReadings
    .filter((item) => item.recorded_on >= firstDay)
    .map((item) => ({ ...item, timestamp: Date.parse(item.recorded_on) }));
  const patient = user.role === 'patient';
  const greeting = patient ? user.name.trim().split(/\s+/)[0] : user.name;
  const manage = onManageVisit || (() => go('appointments'));
  const selectRecord = onSelectRecord || ((record) => go({ report: 'reports', prescription: 'prescriptions' }[record.kind] || 'records'));

  return (
    <div className="care-dashboard">
      <header className="care-welcome">
        <div>
          <h1>Welcome back, {greeting}.</h1>
          <p>{patient ? 'Find your appointments, health readings, and records in one place.' : 'Review upcoming visits and manage your practice.'}</p>
        </div>
        <time className="care-today" dateTime={localDate(now)}>
          <CalendarDays size={17} />{formatDay(now, { weekday: 'long', month: 'long', day: 'numeric' })}
        </time>
      </header>

      <div className={patient ? 'care-top-grid' : 'care-top-grid care-doctor-top'}>
        <section className="care-hero" aria-labelledby="care-hero-heading">
          <div className="care-hero-text">
            <h2 id="care-hero-heading">{patient ? 'Find care' : 'Your schedule'}</h2>
            <p>{patient ? 'Browse specialists and choose a time that works for you.' : 'See your visits and manage appointment details.'}</p>
            <Button icon={patient ? CalendarPlus : CalendarDays} className="care-hero-button" onClick={() => go(patient ? 'doctors' : 'appointments')}>
              {patient ? 'Book an appointment' : 'View my schedule'}
            </Button>
          </div>
        </section>
        {patient && <NextVisit state={appointments} visit={upcoming[0]} go={go} manage={manage} />}
      </div>

      {patient ? <>
        <section className="care-snapshot" aria-labelledby="health-snapshot">
          <div className="care-section-heading">
            <h2 id="health-snapshot">Health snapshot</h2>
            <Button variant="secondary" icon={Plus} onClick={() => openMetric(kind)}>Log a reading</Button>
          </div>
          <div className="care-metric-grid">
            {kinds.map((item) => (
              <Metric
                key={item.id}
                def={item}
                reading={metrics.data?.findLast((row) => row.kind === item.id)}
                active={kind === item.id}
                loading={metrics.loading}
                onClick={() => setKind(item.id)}
              />
            ))}
          </div>
        </section>

        <div className="care-detail-grid">
          <Panel title="Health trends" className="care-chart-panel" action={
            <div className="care-chart-controls">
              <div className="select-wrap">
                <select aria-label="Health metric" value={kind} onChange={(event) => setKind(event.target.value)}>
                  {kinds.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
              <div className="select-wrap">
                <select aria-label="Trend period" value={range} onChange={(event) => setRange(Number(event.target.value))}>
                  <option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option>
                </select>
              </div>
            </div>
          }>
            {metrics.error ? <ErrorMessage>{metrics.error}</ErrorMessage> :
              metrics.loading && !metrics.data ? <Spinner /> : <>
                <TrendSummary latest={selectedReadings.at(-1)} previous={selectedReadings.at(-2)} def={def} />
                {series.length ? <Suspense fallback={<Spinner />}><Trend series={series} def={def} /></Suspense> :
                  <Empty icon={Activity} title="No readings in this period" />}
              </>}
          </Panel>
          <CareTimeline appointments={appointments} records={records} onVisit={manage} onRecord={selectRecord} />
        </div>
      </> : <>
        {!user.verified && <div className="notice">An administrator must verify your profile before you can publish availability or access patient records.</div>}
        <div className="care-detail-grid">
          <Panel title="Upcoming appointments" subtitle={upcoming.length + ' confirmed visits'} className="care-practice-panel" action={
            <Button variant="text" onClick={() => go('appointments')}>View all</Button>
          }>
            <DataState state={appointments} empty="No upcoming visits">
              {() => upcoming.length ? upcoming.slice(0, 4).map((item) => (
                <AppointmentPreview key={item.id} appointment={item} onOpen={manage} />
              )) : <Empty title="No upcoming visits" />}
            </DataState>
          </Panel>
          <Panel title="Practice tools" className="care-practice-panel">
            <button type="button" className="shortcut-row" onClick={() => go('patients')}>
              <IconTile icon={UsersRound} /><span><strong>My patients</strong><small>Review records and care history</small></span>
            </button>
            <button type="button" className="shortcut-row" onClick={() => go('availability')}>
              <IconTile icon={Clock3} tone="blue" /><span><strong>Availability</strong><small>Publish appointment times</small></span>
            </button>
          </Panel>
        </div>
      </>}
    </div>
  );
}

export { kinds };
