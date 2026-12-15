// Run: npx tsx scripts/test-calendar-meetings.ts   (offline)
import assert from 'node:assert/strict';
import { eventStartIso, matchMeetings, pickCalendars, MAX_CALENDARS } from '../src/lib/calendar-meetings';

const sent = '2026-12-01T12:00:00Z';
const ev = (id: string, start: string, emails: string[], extra: Record<string, unknown> = {}) => ({ id, iCalUID: `${id}@g`, start: { dateTime: start }, attendees: emails.map(email => ({ email })), ...extra });
const cand = [{ id: 'ana', emails: ['Ana@X.com'], sentAt: sent }, { id: 'bob', emails: ['bob@y.com', 'bob.alt@y.com'], sentAt: sent }];

// varios calendarios: solo los visibles, sin feriados / cumpleaños, con tope
const picked = pickCalendars([
  { id: 'yo@devlabs.dev', summary: 'Trabajo', primary: true, accessRole: 'owner' },
  { id: 'personal@gmail.com', summary: 'Personal', selected: true, accessRole: 'reader' },       // compartido desde la otra cuenta
  { id: 'es.ar#holiday@group.v.calendar.google.com', summary: 'Feriados', selected: true, accessRole: 'reader' },
  { id: 'x#contacts@group.v.calendar.google.com', selected: true, accessRole: 'reader' },
  { id: 'oculto@x.com', summary: 'Oculto', selected: false, accessRole: 'owner' },
  { id: 'busy@x.com', summary: 'Solo ocupado', selected: true, accessRole: 'freeBusyReader' },
  { id: 'borrado@x.com', selected: true, deleted: true, accessRole: 'owner' },
  { summary: 'sin id', selected: true },
]);
assert.deepEqual(picked.map(c => c.id), ['yo@devlabs.dev', 'personal@gmail.com']);
assert.equal(picked[1].name, 'Personal');
assert.equal(pickCalendars(Array.from({ length: 20 }, (_, i) => ({ id: `c${i}@x.com`, selected: true, accessRole: 'owner' }))).length, MAX_CALENDARS);
assert.deepEqual(pickCalendars([]), []);

// una reunión: invitada, mayúsculas distintas, después del envío
let m = matchMeetings([ev('e1', '2026-12-17T18:00:00Z', ['yo@devlabs.dev', 'ana@x.com'])], cand);
assert.deepEqual(m.get('ana'), { kind: 'one', startIso: '2026-12-17T18:00:00.000Z' }); assert.equal(m.has('bob'), false);
// el mismo evento en los dos calendarios cuenta UNA vez
m = matchMeetings([ev('e1', '2026-12-17T18:00:00Z', ['ana@x.com']), ev('e1', '2026-12-17T18:00:00Z', ['ana@x.com'])], cand);
assert.equal(m.get('ana')?.kind, 'one');
// dos reuniones distintas: ambiguo, no se confirma sola
m = matchMeetings([ev('e1', '2026-12-17T18:00:00Z', ['ana@x.com']), ev('e2', '2026-12-20T18:00:00Z', ['ana@x.com'])], cand);
assert.deepEqual(m.get('ana'), { kind: 'many', count: 2 });
// cancelado, rechazado, anterior al envío, sin hora, sin invitados: no cuentan
m = matchMeetings([
  ev('c', '2026-12-17T18:00:00Z', ['ana@x.com'], { status: 'cancelled' }),
  { id: 'd', iCalUID: 'd@g', start: { dateTime: '2026-12-18T18:00:00Z' }, attendees: [{ email: 'ana@x.com', responseStatus: 'declined' }] },
  ev('old', '2026-11-20T18:00:00Z', ['ana@x.com']),
  { id: 'nostart', iCalUID: 'n@g', attendees: [{ email: 'ana@x.com' }] },
  { id: 'nogs', iCalUID: 'g@g', start: { dateTime: '2026-12-19T18:00:00Z' } },
], cand);
assert.equal(m.size, 0);
// el propio dueño como invitado no cuenta; email alternativo sí; evento de todo el día
m = matchMeetings([{ id: 'self', iCalUID: 's@g', start: { dateTime: '2026-12-18T18:00:00Z' }, attendees: [{ email: 'ana@x.com', self: true }] }, { id: 'allday', iCalUID: 'a@g', start: { date: '2026-12-22' }, attendees: [{ email: 'bob.alt@y.com' }] }], cand);
assert.equal(m.has('ana'), false); assert.equal(m.get('bob')?.kind, 'one');
assert.equal(eventStartIso({ start: { dateTime: 'basura' } }), null); assert.equal(eventStartIso({}), null);
// persona sin email: nunca coincide
assert.equal(matchMeetings([ev('e1', '2026-12-17T18:00:00Z', ['ana@x.com'])], [{ id: 'z', emails: [], sentAt: sent }]).size, 0);
console.log('test-calendar-meetings ok');
