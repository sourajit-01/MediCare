import { hashPassword } from './security.js';

const clinicians = [
  ['sarah','Dr. Sarah Mitchell','Cardiology','Heart & Vascular Center','Preventive cardiology and heart health.'],
  ['james','Dr. James Patel','General Medicine','MediCare Family Clinic','Primary care and routine checkups.'],
  ['elena','Dr. Elena Reyes','Dermatology','Skin Health Clinic','Medical dermatology and skin checks.'],
  ['amina','Dr. Amina Hassan','Neurology','Neuroscience Center','Headache and neurological consultations.']
];
export const demoLogin = { patient: 'alex@demo.medicare.test', doctor: 'sarah@demo.medicare.test', admin: 'admin@demo.medicare.test' };
export const demoPassword = 'MediCare-demo-27!';

export async function seedDemo(db) {
  if ((await db.query('SELECT id FROM users LIMIT 1')).rows.length) return;
  const hash = await hashPassword(demoPassword);
  await db.transaction(async (tx) => {
    async function add(name, email, role) {
      return (await tx.query('INSERT INTO users(name,email,role,password_hash) VALUES($1,$2,$3,$4) RETURNING id', [name,email,role,hash])).rows[0].id;
    }
    const alex = await add('Alex Morgan', demoLogin.patient, 'patient');
    await add('Jordan Lee', 'jordan@demo.medicare.test', 'patient');
    await add('Casey Administrator', demoLogin.admin, 'admin');
    for (const [handle, name, specialty, clinic, bio] of clinicians) {
      const doctor = await add(name, handle + '@demo.medicare.test', 'doctor');
      await tx.query('INSERT INTO doctors VALUES($1,$2,$3,$4,true)', [doctor,specialty,bio,clinic]);
      const base = new Date();
      base.setHours(10, 30, 0, 0);
      const slotIds = [];
      for (const [day,hour] of [[2,0],[2,3],[3,0],[4,2],[8,0],[10,4],[15,0]]) {
        const time = new Date(base);
        time.setDate(base.getDate() + day);
        time.setHours(base.getHours() + hour);
        const slot = await tx.query('INSERT INTO slots(doctor_id,starts_at) VALUES($1,$2) RETURNING id', [doctor,time.toISOString()]);
        slotIds.push(slot.rows[0].id);
      }
      if (handle === 'sarah' || handle === 'james') {
        const reason = handle === 'sarah' ? 'Routine heart health follow-up' : 'Annual wellness visit';
        await tx.query('INSERT INTO appointments(slot_id,patient_id,reason,mode) VALUES($1,$2,$3,$4)', [slotIds[handle === 'sarah' ? 0 : 4],alex,reason,'In person']);
      }
      if (handle === 'sarah') {
        await tx.query(`INSERT INTO records(patient_id,author_id,kind,title,detail,created_at) VALUES
          ($1,$2,'history','Preventive health visit','Routine fictional consultation. Follow up as scheduled.',now()-interval '21 days'),
          ($1,$2,'prescription','Medication review','Fictional demo entry. Use your clinician’s written directions for any real medication.',now()-interval '11 days'),
          ($1,$2,'report','Complete blood count','Fictional example report. Ask your clinician which values are relevant to you.',now()-interval '6 days'),
          ($1,$2,'report','Lipid profile','Fictional example report for the care portal.',now()-interval '3 days'),
          ($1,$2,'report','Routine health screening','Fictional example screening result.',now()-interval '2 days')`, [alex,doctor]);
      }
    }
    const heart = [70,73,71,76,73,78,72,74,71,76,70,74,73,79,74,77,71,75,72,78,73,76,75,79,74,77,76,80,75,72];
    for (const [i, value] of heart.entries()) {
      await tx.query(`INSERT INTO metrics(patient_id,kind,value,recorded_on) VALUES
        ($1,'heart',$2,current_date-$5::int),($1,'systolic',$3,current_date-$5::int),($1,'steps',$4,current_date-$5::int)`,
      [alex,value,i % 7 + 114, i === 29 ? 8462 : 4800 + (i * 593) % 4200,29-i]);
    }
    await tx.query(`INSERT INTO notifications(user_id,title,body) VALUES
      ($1,'New lab report','Your latest lab report is available in Reports.'),
      ($1,'Welcome to MediCare AI','Your patient portal is ready to explore.')`, [alex]);
  });
}
