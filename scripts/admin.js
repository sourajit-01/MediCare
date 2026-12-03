import { connect, migrate } from '../server/db.js';
import { email, hashPassword, line, password } from '../server/security.js';

const address = email.parse(process.env.ADMIN_EMAIL);
const name = line(100).parse(process.env.ADMIN_NAME);
const hash = await hashPassword(password.parse(process.env.ADMIN_PASSWORD));
const db = await connect();
try {
  await migrate(db);
  await db.query("INSERT INTO users(email,name,password_hash,role) VALUES($1,$2,$3,'admin')", [address,name,hash]);
  console.log('Administrator created.');
} finally { await db.close(); }
