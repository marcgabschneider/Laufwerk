// Operator tool: npm run nutzer -- einladen <E-Mail>   (LAUFWERK_URL = public address, default http://127.0.0.1:3000)
import { createInvite } from '../lib/auth';

const [cmd, email] = process.argv.slice(2);
if (cmd !== 'einladen' || !email?.includes('@')) { console.error('Aufruf: npm run nutzer -- einladen <E-Mail>'); process.exit(1); }
console.log(`${process.env.LAUFWERK_URL || 'http://127.0.0.1:3000'}/einladung?token=${createInvite(email)}\n(7 Tage gültig, einmalig)`);
