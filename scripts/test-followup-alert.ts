// Run: npx tsx scripts/test-followup-alert.ts   (offline)
import assert from 'node:assert/strict';
import { ALERT_AFTER_HOURS, alertDayKey, alertEmail, dueAlerts, medianAnswerHours, shortName } from '../src/lib/followup-alert';

const now = Date.parse('2026-12-15T12:00:00Z'); const hAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
assert.equal(ALERT_AFTER_HOURS, 28);
const row = (id: string, state: string, received: string | null, name = 'Ana Pérez Gómez', fid: string | null = 'f' + id) => ({ opportunity_id: id, followup_id: fid, full_name: name, state, received_at: received });

// umbral de 28 h: 27 no avisa, 29 sí; solo "falta responder"
const d = dueAlerts([row('a', 'needs_reply', hAgo(27)), row('b', 'needs_reply', hAgo(29)), row('c', 'needs_reply', hAgo(60), 'Juan Ignacio Martinez'), row('d', 'waiting', hAgo(90)), row('e', 'meeting', hAgo(90)), row('f', 'needs_reply', null), row('g', 'needs_reply', 'basura')], now);
assert.deepEqual(d.map(x => x.opportunity_id), ['c', 'b']); // la que más espera, primero
assert.equal(d[0].hours, 60); assert.equal(d[1].hours, 29);
assert.equal(dueAlerts([row('x', 'needs_reply', hAgo(28))], now).length, 0); // justo 28 h: todavía no (más de 28)
assert.equal(dueAlerts([], now).length, 0);
// la clave identifica esa respuesta: si la persona vuelve a escribir, es otra
assert.notEqual(dueAlerts([row('a', 'needs_reply', hAgo(40))], now)[0].key, dueAlerts([row('a', 'needs_reply', hAgo(30))], now)[0].key);
assert.equal(dueAlerts([row('a', 'needs_reply', hAgo(40))], now)[0].key, dueAlerts([row('a', 'needs_reply', hAgo(40))], now)[0].key);
// nombres: solo nombre e inicial
assert.equal(shortName('Ana Pérez Gómez'), 'Ana G.'); assert.equal(shortName('Ana'), 'Ana'); assert.equal(shortName(''), ''); assert.equal(shortName('  juan   martinez '), 'juan M.');
// el mail: singular/plural, sin apellidos completos, con link, máximo 10 líneas
let m = alertEmail(d.slice(0, 1), 'https://x.app');
assert.match(m.subject, /una respuesta lleva más de 28 h/); assert.ok(m.body.includes('Juan M.: respondió hace 60 h')); assert.ok(!m.body.includes('Martinez')); assert.ok(m.body.includes('https://x.app'));
m = alertEmail(d, 'https://x.app'); assert.match(m.subject, /2 respuestas llevan/);
const many = dueAlerts(Array.from({ length: 13 }, (_, i) => row(String(i), 'needs_reply', hAgo(30 + i))), now);
assert.ok(alertEmail(many, 'u').body.includes('y 3 más')); assert.equal(alertEmail(many, 'u').body.split('\n').filter(l => l.startsWith('- ')).length, 11);
assert.equal(alertDayKey(now), 'fu_alert_day:2026-12-15');
// mediana de tiempo de respuesta
const p = (rh: number, ah: number | null) => ({ received_at: hAgo(rh), answered_at: ah === null ? null : hAgo(ah) });
assert.deepEqual(medianAnswerHours([p(10, 5), p(30, 6), p(50, 2)]), { hours: 24, n: 3 }); // 5 h, 24 h, 48 h
assert.deepEqual(medianAnswerHours([p(10, 5), p(30, 6)]), { hours: 14.5, n: 2 }); // par: promedio de los dos del medio
assert.deepEqual(medianAnswerHours([p(10, null), { received_at: null, answered_at: hAgo(1) }, p(5, 8)]), { hours: null, n: 0 }); // sin contestar, sin fecha o negativo: no cuentan
assert.deepEqual(medianAnswerHours([]), { hours: null, n: 0 });
console.log('test-followup-alert ok');
