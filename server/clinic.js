import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { allow, audit, HttpError, id, line, optionalText } from './security.js';
import { accountQuery } from './auth.js';
import { validateFile } from './storage.js';

const downloadType = 'application/octet-stream';
const uploadLimit = rateLimit({ windowMs:60_000, limit:8, keyGenerator:(req)=>req.user.id, message:{error:'Too many uploads. Try again in a minute.'} });
const appointmentQuery = `SELECT a.id,a.patient_id,a.slot_id,a.reason,a.mode,a.status,s.starts_at,s.doctor_id,
  p.name AS patient_name,u.name AS doctor_name,d.specialty,d.clinic
  FROM appointments a JOIN slots s ON s.id=a.slot_id JOIN users p ON p.id=a.patient_id
  JOIN users u ON u.id=s.doctor_id JOIN doctors d ON d.user_id=u.id`;
const recordList = `SELECT r.id,r.patient_id,r.kind,r.title,r.detail,r.file_name,r.created_at,u.name AS author_name
  FROM records r JOIN users u ON u.id=r.author_id WHERE r.patient_id=$1 ORDER BY r.created_at DESC LIMIT 200`;

async function clinicianAccess(db, clinician, patient) {
  const { rowCount } = await db.query(`SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id
    JOIN doctors d ON d.user_id=s.doctor_id WHERE a.patient_id=$1 AND d.user_id=$2 AND d.verified AND a.status IN ('confirmed','completed') LIMIT 1`, [patient,clinician]);
  if (!rowCount) throw new HttpError(404,'Patient record not found.');
}

async function notify(db, user, title, body) {
  await db.query('INSERT INTO notifications(user_id,title,body) VALUES($1,$2,$3)', [user,title,body]);
}

async function verifyDoctor(db, doctor) {
  const { rowCount } = await db.query('SELECT 1 FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.user_id=$1 AND d.verified AND u.active', [doctor]);
  if (!rowCount) throw new HttpError(403,'A verified doctor account is required.');
}

async function bookableSlot(tx, slotId) {
  const { rows:[slot] } = await tx.query(`SELECT s.id,s.doctor_id,s.starts_at FROM slots s JOIN doctors d ON d.user_id=s.doctor_id
    JOIN users u ON u.id=d.user_id WHERE s.id=$1 AND s.is_open AND d.verified AND u.active AND s.starts_at>now() FOR UPDATE OF s`, [slotId]);
  if (!slot) throw new HttpError(409,'That appointment time is no longer available.');
  return slot;
}

async function noPatientOverlap(tx, patient, slot, exclude) {
  // Lock the patient's scheduling row to serialize bookings across providers.
  await tx.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [patient]);
  const { rowCount } = await tx.query(`SELECT 1 FROM appointments a JOIN slots s ON s.id=a.slot_id
    WHERE a.patient_id=$1 AND a.status='confirmed' AND ($3::uuid IS NULL OR a.id<>$3)
    AND s.starts_at>$2::timestamptz-interval '30 minutes' AND s.starts_at<$2::timestamptz+interval '30 minutes'`,
  [patient,slot.starts_at,exclude]);
  if (rowCount) throw new HttpError(409,'You already have an appointment around that time.');
}

export function clinicRoutes({ db, storage, reportMaxMb = 8 }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: reportMaxMb * 1024 * 1024, files: 1, fields: 3, parts: 4 }
  });
  router.get('/me', (req,res) => res.json(req.user));
  router.patch('/me', async (req,res) => {
    const input = z.object({ name:line(100), phone:optionalText(40), specialty:optionalText(80), clinic:optionalText(100), bio:optionalText(1000) }).parse(req.body);
    const profile = await db.transaction(async (tx) => {
      await tx.query('UPDATE users SET name=$2,phone=$3 WHERE id=$1', [req.user.id,input.name,input.phone]);
      if (req.user.role === 'doctor') {
        if (!input.specialty) throw new HttpError(400,'Enter your specialization.');
        await tx.query('UPDATE doctors SET specialty=$2,clinic=$3,bio=$4 WHERE user_id=$1', [req.user.id,input.specialty,input.clinic,input.bio]);
      }
      return (await tx.query(accountQuery + ' WHERE u.id=$1', [req.user.id])).rows[0];
    });
    res.json(profile);
  });
  router.get('/doctors', allow('patient'), async (req,res) => {
    const { q, specialty } = z.object({ q:optionalText(80), specialty:optionalText(80) }).parse(req.query);
    const { rows } = await db.query(`SELECT u.id,u.name,d.specialty,d.clinic,d.bio,
      (SELECT min(s.starts_at) FROM slots s WHERE s.doctor_id=d.user_id AND s.is_open AND s.starts_at>now()
      AND NOT EXISTS(SELECT 1 FROM appointments a WHERE a.slot_id=s.id AND a.status<>'cancelled')) AS next_at
      FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.verified AND u.active
      AND ($1='' OR position(lower($1) in lower(u.name||' '||d.specialty||' '||d.clinic))>0)
      AND ($2='' OR lower(d.specialty)=lower($2)) ORDER BY u.name LIMIT 100`, [q,specialty]);
    res.json(rows);
  });
  router.get('/doctors/specialties', allow('patient'), async (req,res) => {
    const { rows } = await db.query('SELECT DISTINCT d.specialty FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.verified AND u.active ORDER BY d.specialty');
    res.json(rows.map((row)=>row.specialty));
  });
  router.get('/doctors/:id/slots', allow('patient'), async (req,res) => {
    const doctor = id.parse(req.params.id);
    await verifyDoctor(db, doctor);
    res.json((await db.query(`SELECT s.id,s.starts_at FROM slots s WHERE doctor_id=$1 AND is_open AND starts_at>now() AND
      NOT EXISTS (SELECT 1 FROM appointments a WHERE a.slot_id=s.id AND a.status<>'cancelled') ORDER BY starts_at LIMIT 80`, [doctor])).rows);
  });
  router.get('/availability', allow('doctor'), async (req,res) => {
    res.json((await db.query(`SELECT s.id,s.starts_at,EXISTS(SELECT 1 FROM appointments a WHERE a.slot_id=s.id AND a.status<>'cancelled') AS booked
      FROM slots s WHERE s.doctor_id=$1 AND s.is_open AND s.starts_at>now() ORDER BY starts_at LIMIT 150`, [req.user.id])).rows);
  });
  router.post('/availability', allow('doctor'), async (req,res) => {
    const { startsAt } = z.object({ startsAt:z.iso.datetime() }).parse(req.body);
    if (Date.parse(startsAt)<=Date.now() || Date.parse(startsAt)>Date.now()+180*86400000) throw new HttpError(400,'Choose a future time within six months.');
    const slot = await db.transaction(async (tx) => {
      await verifyDoctor(tx,req.user.id);
      await tx.query('SELECT user_id FROM doctors WHERE user_id=$1 FOR UPDATE', [req.user.id]);
      const { rowCount } = await tx.query(`SELECT 1 FROM slots WHERE doctor_id=$1 AND is_open AND
        starts_at>$2::timestamptz-interval '30 minutes' AND starts_at<$2::timestamptz+interval '30 minutes'`, [req.user.id,startsAt]);
      if (rowCount) throw new HttpError(409,'Availability cannot overlap an existing time.');
      return (await tx.query('INSERT INTO slots(doctor_id,starts_at) VALUES($1,$2) ON CONFLICT(doctor_id,starts_at) DO UPDATE SET is_open=true RETURNING id,starts_at', [req.user.id,startsAt])).rows[0];
    });
    res.status(201).json(slot);
  });
  router.delete('/availability/:id', allow('doctor'), async (req,res) => {
    const slot = id.parse(req.params.id);
    const { rowCount } = await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM slots WHERE id=$1 AND doctor_id=$2 FOR UPDATE', [slot,req.user.id]);
      return tx.query("UPDATE slots SET is_open=false WHERE id=$1 AND doctor_id=$2 AND is_open AND starts_at>now() AND NOT EXISTS (SELECT 1 FROM appointments WHERE slot_id=$1 AND status<>'cancelled')", [slot,req.user.id]);
    });
    if (!rowCount) throw new HttpError(409,'This time is already booked or unavailable.');
    res.status(204).end();
  });
  router.get('/appointments', allow('patient','doctor'), async (req,res) => {
    const where = req.user.role === 'patient' ? 'a.patient_id' : 's.doctor_id';
    res.json((await db.query(appointmentQuery + ` WHERE ${where}=$1 ORDER BY CASE WHEN a.status='confirmed' AND s.starts_at>now() THEN 0 ELSE 1 END, CASE WHEN a.status='confirmed' AND s.starts_at>now() THEN s.starts_at END, s.starts_at DESC LIMIT 200`, [req.user.id])).rows);
  });
  router.post('/appointments', allow('patient'), async (req,res) => {
    const input = z.object({ slotId:id, reason:line(500), mode:z.enum(['In person','Video visit']) }).parse(req.body);
    const item = await db.transaction(async (tx) => {
      const slot = await bookableSlot(tx,input.slotId);
      await noPatientOverlap(tx,req.user.id,slot,null);
      const { rows:[result] } = await tx.query('INSERT INTO appointments(slot_id,patient_id,reason,mode) VALUES($1,$2,$3,$4) RETURNING id', [slot.id,req.user.id,input.reason,input.mode]);
      await notify(tx,req.user.id,'Appointment confirmed','Your appointment is confirmed. Visit Appointments for details.');
      await notify(tx,slot.doctor_id,'New appointment','A new appointment was scheduled.');
      return result;
    });
    res.status(201).json(item);
  });
  router.patch('/appointments/:id', allow('patient','doctor'), async (req,res) => {
    const appointment = id.parse(req.params.id);
    const change = z.discriminatedUnion('action', [
      z.object({ action:z.literal('cancel') }),
      z.object({ action:z.literal('complete') }),
      z.object({ action:z.literal('reschedule'), slotId:id })
    ]).parse(req.body);
    await db.transaction(async (tx) => {
      const { rows:[current] } = await tx.query(appointmentQuery+' WHERE a.id=$1 AND '+(req.user.role==='patient'?'a.patient_id':'s.doctor_id')+'=$2 FOR UPDATE OF a', [appointment,req.user.id]);
      if (!current) throw new HttpError(404,'Appointment not found.');
      if (current.status !== 'confirmed') throw new HttpError(409,'This appointment cannot be changed.');
      if (change.action === 'reschedule') {
        if (req.user.role !== 'patient' || Date.parse(current.starts_at)<=Date.now()) throw new HttpError(403,'This appointment cannot be rescheduled.');
        const replacement = await bookableSlot(tx,change.slotId);
        if (replacement.doctor_id !== current.doctor_id) throw new HttpError(400,'Choose a time with the same doctor.');
        await noPatientOverlap(tx,current.patient_id,replacement,appointment);
        await tx.query('UPDATE appointments SET slot_id=$2 WHERE id=$1', [appointment,replacement.id]);
        await notify(tx,current.patient_id,'Appointment rescheduled','Your appointment was moved to a new time.');
        await notify(tx,current.doctor_id,'Appointment rescheduled','An appointment was moved to a new time.');
      } else {
        if (change.action==='complete' && (req.user.role!=='doctor' || Date.parse(current.starts_at)>Date.now())) throw new HttpError(403,'Only the doctor can complete an appointment after it starts.');
        if (change.action==='cancel' && req.user.role==='patient' && Date.parse(current.starts_at)<=Date.now()) throw new HttpError(403,'This appointment has already started.');
        const status = change.action==='complete' ? 'completed' : 'cancelled';
        await tx.query('UPDATE appointments SET status=$2 WHERE id=$1', [appointment,status]);
        const title = 'Appointment '+status;
        await notify(tx,current.patient_id,title,'This visit was updated. Check Appointments for details.');
        await notify(tx,current.doctor_id,title,'A visit on your schedule was updated.');
      }
    });
    res.json({ ok:true });
  });
  router.get('/patients', allow('doctor'), async (req,res) => {
    await verifyDoctor(db,req.user.id);
    const { q } = z.object({ q:optionalText(80) }).parse(req.query);
    res.json((await db.query(`SELECT u.id,u.name,max(s.starts_at) AS last_visit FROM users u JOIN appointments a ON a.patient_id=u.id
      JOIN slots s ON s.id=a.slot_id WHERE s.doctor_id=$1 AND a.status<>'cancelled'
      AND ($2='' OR position(lower($2) in lower(u.name))>0) GROUP BY u.id,u.name ORDER BY u.name LIMIT 100`, [req.user.id,q])).rows);
  });
  router.get('/records', allow('patient'), async (req,res) => {
    res.json((await db.query(recordList,[req.user.id])).rows);
  });
  router.get('/patients/:id/records', allow('doctor'), async (req,res) => {
    const patient = id.parse(req.params.id);
    await clinicianAccess(db,req.user.id,patient);
    await audit(db,req.user.id,'records.view',patient);
    res.json((await db.query(recordList,[patient])).rows);
  });
  router.post('/patients/:id/records', allow('doctor'), async (req,res) => {
    const patient = id.parse(req.params.id);
    const body = z.object({ kind:z.enum(['history','prescription']), title:line(140), detail:line(5000) }).parse(req.body);
    await db.transaction(async (tx) => {
      await clinicianAccess(tx,req.user.id,patient);
      const { rows:[record] } = await tx.query('INSERT INTO records(patient_id,author_id,kind,title,detail) VALUES($1,$2,$3,$4,$5) RETURNING id', [patient,req.user.id,body.kind,body.title,body.detail]);
      await audit(tx,req.user.id,'records.create',record.id);
      await notify(tx,patient,body.kind==='prescription'?'New prescription':'Medical history updated','A clinician added an item to your medical records.');
    });
    res.status(201).json({ ok:true });
  });
  router.post('/reports', allow('patient','doctor'), uploadLimit, upload.single('file'), async (req,res) => {
    const body = z.object({ title:line(140), detail:optionalText(1000), patientId:id.optional() }).parse(req.body);
    const patient = req.user.role==='patient' ? req.user.id : id.parse(body.patientId);
    if (req.user.role==='doctor') await clinicianAccess(db,req.user.id,patient);
    const mime = validateFile(req.file);
    const key = 'report-' + randomUUID();
    const fileName = req.file.originalname.replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,150) || 'report';
    await storage.put(key,req.file.buffer,mime);
    try {
      await db.transaction(async (tx) => {
        const { rows:[record] } = await tx.query(`INSERT INTO records(patient_id,author_id,kind,title,detail,object_key,file_name,mime)
          VALUES($1,$2,'report',$3,$4,$5,$6,$7) RETURNING id`, [patient,req.user.id,body.title,body.detail,key,fileName,mime]);
        await audit(tx,req.user.id,'reports.upload',record.id);
        if (req.user.role==='doctor') await notify(tx,patient,'A new report is ready','A clinician added a document to Reports.');
      });
    } catch (error) {
      await storage.remove(key).catch(() => console.error('An unlinked report could not be removed.'));
      throw error;
    }
    res.status(201).json({ ok:true });
  });
  router.get('/reports/:id/download', allow('patient','doctor'), async (req,res) => {
    const item = id.parse(req.params.id);
    const { rows:[record] } = await db.query('SELECT patient_id,object_key,file_name FROM records WHERE id=$1 AND object_key IS NOT NULL', [item]);
    if (!record || (req.user.role==='patient' && record.patient_id!==req.user.id)) throw new HttpError(404,'Report not found.');
    if (req.user.role==='doctor') await clinicianAccess(db,req.user.id,record.patient_id);
    await audit(db,req.user.id,'reports.download',item);
    const bytes = await storage.get(record.object_key);
    res.attachment(record.file_name).type(downloadType).send(bytes);
  });
  router.get('/metrics', allow('patient'), async (req,res) => {
    res.json((await db.query('SELECT kind,value,recorded_on::text FROM metrics WHERE patient_id=$1 AND recorded_on>=current_date-90 ORDER BY recorded_on', [req.user.id])).rows);
  });
  router.post('/metrics', allow('patient'), async (req,res) => {
    const input = z.object({ kind:z.enum(['heart','systolic','steps']), value:z.number().int().positive(), date:z.iso.date() }).parse(req.body);
    const max = { heart:300, systolic:350, steps:200000 };
    if (input.value>max[input.kind] || Date.parse(input.date)>Date.now()+86400000 || Date.parse(input.date)<Date.now()-91*86400000) throw new HttpError(400,'Check the measurement and choose a date within the last 90 days.');
    await db.query('INSERT INTO metrics(patient_id,kind,value,recorded_on) VALUES($1,$2,$3,$4) ON CONFLICT(patient_id,kind,recorded_on) DO UPDATE SET value=excluded.value', [req.user.id,input.kind,input.value,input.date]);
    res.status(201).json({ ok:true });
  });
  router.get('/notifications', async (req,res) => {
    await db.query(`INSERT INTO notifications(user_id,title,body,dedupe)
      SELECT $1,'Upcoming appointment','A confirmed appointment starts within 24 hours.','reminder-'||a.id||'-'||s.id
      FROM appointments a JOIN slots s ON s.id=a.slot_id WHERE (a.patient_id=$1 OR s.doctor_id=$1)
      AND a.status='confirmed' AND s.starts_at BETWEEN now() AND now()+interval '24 hours' ON CONFLICT (user_id,dedupe) DO NOTHING`, [req.user.id]);
    res.json((await db.query('SELECT id,title,body,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 40', [req.user.id])).rows);
  });
  router.post('/notifications/read', async (req,res) => {
    await db.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.user.id]);
    res.status(204).end();
  });
  router.get('/admin/users', allow('admin'), async (req,res) => {
    const { q,role } = z.object({ q:optionalText(80),role:z.enum(['','patient','doctor','admin']).default('') }).parse(req.query);
    const [{ rows }, { rows:[totals] }] = await Promise.all([
      db.query(`SELECT u.id,u.name,u.email,u.role,u.active,d.verified,d.specialty,u.created_at FROM users u
        LEFT JOIN doctors d ON d.user_id=u.id WHERE ($1='' OR position(lower($1) in lower(u.name||' '||u.email))>0)
        AND ($2='' OR u.role=$2) ORDER BY u.created_at DESC LIMIT 150`, [q,role]),
      db.query(`SELECT (SELECT count(*)::int FROM users WHERE role='patient') AS patients,
        (SELECT count(*)::int FROM users WHERE role='doctor') AS doctors,
        (SELECT count(*)::int FROM appointments WHERE status='confirmed') AS appointments`)
    ]);
    res.json({ users:rows, totals });
  });
  router.patch('/admin/users/:id', allow('admin'), async (req,res) => {
    const userId = id.parse(req.params.id);
    const body = z.discriminatedUnion('action', [
      z.object({ action:z.literal('verify'), enabled:z.boolean() }),
      z.object({ action:z.literal('activate'), enabled:z.boolean() })
    ]).parse(req.body);
    await db.transaction(async (tx) => {
      const { rows:[target] } = await tx.query("SELECT role FROM users WHERE id=$1 AND role<>'admin' FOR UPDATE", [userId]);
      if (!target) throw new HttpError(404,'User not found.');
      if (body.action==='verify') {
        if (target.role!=='doctor') throw new HttpError(400,'Only doctor accounts can be verified.');
        await tx.query('UPDATE doctors SET verified=$2 WHERE user_id=$1', [userId,body.enabled]);
      } else {
        await tx.query('UPDATE users SET active=$2 WHERE id=$1', [userId,body.enabled]);
        if (!body.enabled) await tx.query('DELETE FROM sessions WHERE user_id=$1', [userId]);
      }
      await audit(tx,req.user.id,'accounts.'+body.action+'.'+body.enabled,userId);
    });
    res.json({ ok:true });
  });
  return router;
}
