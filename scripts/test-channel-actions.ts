// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-channel-actions.ts
import assert from 'node:assert/strict';
import {
  actionFor, buildMailto, buildWaLink, deriveChannels, kindFromUrl, maskPhone, normalizeEmail, normalizePhone,
  normalizeUrl, shortUrl, stripSignoff, trimNote, hasUrl, limitFor, followUpDate, isLocked, LINKEDIN_NOTE_LIMIT, MAILTO_LIMIT,
} from '../src/components/repme/channelActions';
import { FX_EMAIL, FX_LINKEDIN, FX_NONE, FX_WHATSAPP } from './fixtures/contact-panel-fixtures';
import type { OpportunityView } from '../src/types/ui';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); }
}
const ch = (kind: string, value: string, source_url: string | null = null) => ({ kind, value, source_url, source_id: null, attribution: '', provenance: 'fixture' }) as unknown as OpportunityView['contact_channels'][number];
const opp = (channels: OpportunityView['contact_channels'], rec: OpportunityView['recommended_channel'] = null) => ({ contact_channels: channels, recommended_channel: rec });

// ---------- normal ----------
test('email fixture: email recommended and sendable, LinkedIn second', () => {
  const c = deriveChannels(FX_EMAIL);
  assert.equal(c.length, 2);
  assert.deepEqual(c.map(x => x.kind), ['email', 'linkedin']);
  assert.equal(c[0].recommended, true); assert.equal(c[0].sendable, true);
  assert.equal(c[1].recommended, false); assert.equal(c[1].sendable, false);
  assert.equal(c[0].source_url, 'https://estudionorte.example/equipo');
  assert.equal(c[1].url, 'https://www.linkedin.com/in/ana-perez-example');
});
test('linkedin fixture: profile → linkedin, http upgraded', () => {
  const [c] = deriveChannels(FX_LINKEDIN);
  assert.equal(c.kind, 'linkedin'); assert.equal(c.raw, 'profile'); assert.equal(c.recommended, true);
  assert.equal(c.url, 'https://linkedin.com/in/bruno-sosa-example'); assert.equal(c.sendable, false);
  assert.equal(c.label, 'linkedin.com/in/bruno-sosa-example');
});
test('whatsapp fixture: digits only, masked label', () => {
  const [c] = deriveChannels(FX_WHATSAPP);
  assert.equal(c.kind, 'whatsapp'); assert.equal(c.value, '5493415550199'); assert.equal(c.label, '+54 ••• ••99');
  assert.ok(!c.label.includes('555'));
});
test('host classification', () => {
  const k = (s: string) => kindFromUrl(normalizeUrl(s)!);
  assert.equal(k('https://github.com/ana'), 'github');
  assert.equal(k('https://twitter.com/ana'), 'x');
  assert.equal(k('https://x.com/ana'), 'x');
  assert.equal(k('https://www.instagram.com/ana/'), 'instagram');
  assert.equal(k('https://calendly.com/ana/30min'), 'calendar');
  assert.equal(k('https://estudio.example/contacto'), 'contact_form');
  assert.equal(k('https://estudio.example/'), 'website');
  assert.equal(k('https://ar.linkedin.com/in/ana'), 'linkedin');
  assert.equal(k('https://notlinkedin.com/in/ana'), 'website');
});
test('actions per channel', () => {
  assert.equal(actionFor('email', { gmailConnected: true }).id, 'send_gmail');
  assert.equal(actionFor('email', { gmailConnected: false }).id, 'copy_mail');
  assert.equal(actionFor('email', { gmailConnected: true, sendable: false }).id, 'copy_mail');
  assert.equal(actionFor('linkedin', { gmailConnected: true }).labelKey, 'cp.act.copyLinkedIn');
  const wa = actionFor('whatsapp', { gmailConnected: false });
  assert.equal(wa.id, 'open_wa'); assert.equal(wa.confirm, true); assert.equal(wa.external, true);
  assert.equal(actionFor('contact_form', { gmailConnected: false }).id, 'copy_form');
  for (const k of ['x', 'instagram', 'github'] as const) assert.equal(actionFor(k, { gmailConnected: false }).id, 'copy_profile');
  assert.equal(actionFor('calendar', { gmailConnected: false }).id, 'open_calendar');
  const ph = actionFor('phone', { gmailConnected: false }); assert.equal(ph.id, 'open_wa'); assert.equal(ph.external, true); assert.equal(ph.confirm, true);
  assert.equal(actionFor('other', { gmailConnected: false }).id, 'copy');
  assert.ok(['email', 'linkedin', 'x'].every(k => actionFor(k as never, { gmailConnected: true }).primary === true));
});
test('mailto with subject and body', () => {
  const m = buildMailto('Ana@Estudio.example', 'Hola Ana', 'Línea 1\nLínea 2 & más');
  assert.equal(m, 'mailto:ana@estudio.example?subject=Hola%20Ana&body=L%C3%ADnea%201%0D%0AL%C3%ADnea%202%20%26%20m%C3%A1s');
  assert.equal(buildMailto('ana@estudio.example', '', ''), 'mailto:ana@estudio.example');
});
test('wa.me link', () => {
  assert.equal(buildWaLink('+54 9 341 555-0199', 'Hola Carla, ¿cómo va?'), 'https://wa.me/5493415550199?text=Hola%20Carla%2C%20%C2%BFc%C3%B3mo%20va%3F');
  assert.equal(buildWaLink('5493415550199', ''), 'https://wa.me/5493415550199');
});
test('trimNote keeps short notes, drops sign-off and URLs', () => {
  const n = trimNote(FX_EMAIL.body);
  assert.ok(n.length <= LINKEDIN_NOTE_LIMIT, `len ${n.length}`);
  assert.ok(!/Saludos|Alex Rivera|alex\.example/.test(n), n);
  assert.ok(n.startsWith('Hola Ana,'));
});
test('trimNote cuts long text at a sentence, never mid-word, no URLs', () => {
  const n = trimNote(FX_LINKEDIN.body);
  assert.ok(n.length <= 300, `len ${n.length}`);
  assert.ok(!hasUrl(n) && !n.includes('http') && !n.includes('('), n);
  assert.ok(n.includes('Puerto Data. Trabajo'), n);
  assert.ok(/[.!?]$/.test(n), `ends at sentence: ${n}`);
  assert.ok(FX_LINKEDIN.body!.replace(/\s*\(https?:\S+\)/, '').startsWith(n.slice(0, 60)));
});
test('limits', () => {
  assert.equal(limitFor('linkedin'), 300); assert.equal(limitFor('linkedin', false), null);
  assert.equal(limitFor('x'), 280); assert.equal(limitFor('instagram'), 280); assert.equal(limitFor('email'), null);
});
test('follow-up date and locked states', () => {
  assert.equal(followUpDate('2026-12-18T10:00:00Z').toISOString(), '2026-12-18T10:00:00.000Z');
  assert.equal(followUpDate(null, new Date('2026-12-11T00:00:00Z')).toISOString(), '2026-12-18T00:00:00.000Z');
  assert.equal(isLocked('contacted'), true); assert.equal(isLocked('do_not_contact'), true);
  assert.equal(isLocked('approved'), false); assert.equal(isLocked('candidate'), false);
});

// ---------- edge ----------
test('recommended falls back to priority when recommended_channel is missing', () => {
  const c = deriveChannels(opp([ch('profile', 'https://github.com/ana'), ch('profile', 'https://linkedin.com/in/ana'), ch('whatsapp', '+5493415550100')]));
  assert.deepEqual(c.map(x => x.kind), ['whatsapp', 'linkedin', 'github']);
  assert.equal(c[0].recommended, true);
});
test('recommended channel invalid → next by priority is recommended', () => {
  const c = deriveChannels(opp([ch('email', 'not-an-email'), ch('profile', 'https://linkedin.com/in/ana')], 'email'));
  assert.equal(c.length, 1); assert.equal(c[0].kind, 'linkedin'); assert.equal(c[0].recommended, true); assert.equal(c[0].sendable, false);
});
test('email not recommended by server is not sendable', () => {
  const c = deriveChannels(opp([ch('email', 'ana@x.example'), ch('whatsapp', '+5493415550100')], 'whatsapp'));
  assert.equal(c[0].kind, 'whatsapp'); assert.equal(c.find(x => x.kind === 'email')!.sendable, false);
});
test('duplicates are removed', () => {
  const c = deriveChannels(opp([ch('email', 'Ana@X.example'), ch('email', 'ana@x.example'), ch('profile', 'https://linkedin.com/in/ana/'), ch('profile', 'https://linkedin.com/in/ana')]));
  assert.equal(c.length, 2);
});
test('mailto over ~1800 chars → null (copy only)', () => {
  assert.equal(buildMailto('ana@x.example', 'Asunto', 'palabra '.repeat(400)), null);
  const ok = buildMailto('ana@x.example', 'A', 'a'.repeat(1700));
  assert.ok(ok && ok.length <= MAILTO_LIMIT);
});
test('trimNote with a single long sentence cuts at a word with ellipsis', () => {
  const long = 'Hola ' + 'palabrasinespacio '.repeat(30);
  const n = trimNote(long);
  assert.ok(n.length <= 300); assert.ok(n.endsWith('…'));
  assert.ok(n.slice(0, -1).split(' ').every(w => w === 'Hola' || w === 'palabrasinespacio'), n);
});
test('trimNote exactly at the limit is untouched', () => {
  const s = 'a'.repeat(299) + '.';
  assert.equal(trimNote(s), s);
});
test('maskPhone shapes', () => {
  assert.equal(maskPhone('+1 (415) 555-0123'), '+14 ••• ••23');
  assert.equal(maskPhone(''), '•••');
});
test('shortUrl', () => {
  assert.equal(shortUrl('https://www.estudionorte.example/equipo/'), 'estudionorte.example/equipo');
  assert.equal(shortUrl('https://estudionorte.example/'), 'estudionorte.example');
  assert.equal(shortUrl('nope'), '');
});
test('stripSignoff only removes a real closing', () => {
  assert.equal(stripSignoff('Hola,\n\nTexto.\n\nSaludos,\nAlex'), 'Hola,\n\nTexto.');
  assert.equal(stripSignoff('Hola,\n\nGracias por la charla de ayer, me sirvió.'), 'Hola,\n\nGracias por la charla de ayer, me sirvió.');
});

// ---------- invalid ----------
test('no channel → empty list', () => {
  assert.deepEqual(deriveChannels(FX_NONE), []);
  assert.deepEqual(deriveChannels(opp([])), []);
  assert.deepEqual(deriveChannels({ contact_channels: undefined as never, recommended_channel: null }), []);
});
test('malformed emails are dropped', () => {
  for (const bad of ['ana@', '@x.example', 'ana@x', 'ana x@y.example', 'ana@@x.example', 'ana@x..example', 'ana@x.c0m', '']) {
    assert.equal(normalizeEmail(bad), null, bad);
  }
  assert.equal(normalizeEmail(' mailto:Ana@X.Example '), 'ana@x.example');
  assert.equal(buildMailto('ana@', 'a', 'b'), null);
});
test('URLs: http upgraded only for known hosts; bad schemes rejected', () => {
  const [site] = deriveChannels(opp([ch('profile', 'http://estudio.example/')]));
  assert.equal(site.kind, 'website'); assert.equal(site.url, 'http://estudio.example/');
  const [gh] = deriveChannels(opp([ch('profile', 'http://github.com/ana')]));
  assert.equal(gh.url, 'https://github.com/ana');
  for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://x.example/a', 'mailto:a@b.example', 'http://localhost', 'https://user:pw@x.example', 'not a url']) {
    assert.equal(deriveChannels(opp([ch('profile', bad)])).length, 0, bad);
  }
  assert.equal(normalizeUrl('linkedin.com/in/ana')?.toString(), 'https://linkedin.com/in/ana');
});
test('source_url that is not http(s) is dropped', () => {
  const [c] = deriveChannels(opp([ch('email', 'ana@x.example', 'javascript:alert(1)')]));
  assert.equal(c.source_url, undefined);
});
test('phone numbers with symbols; invalid numbers dropped', () => {
  assert.equal(normalizePhone('+54 9 (341) 555-0199'), '5493415550199');
  assert.equal(normalizePhone('0054 9 341 555 0199'), '5493415550199');
  assert.equal(normalizePhone('https://wa.me/5493415550199'), '5493415550199');
  for (const bad of ['123', '+54 abc 555', '1234567890123456', '', '---']) assert.equal(normalizePhone(bad), null, bad);
  assert.equal(buildWaLink('12', 'hola'), null);
  assert.equal(deriveChannels(opp([ch('whatsapp', 'llamame')])).length, 0);
});
test('wa.me URL inside a profile channel becomes whatsapp', () => {
  const [c] = deriveChannels(opp([ch('profile', 'https://wa.me/5493415550199')]));
  assert.equal(c.kind, 'whatsapp'); assert.equal(c.value, '5493415550199');
});
test('unknown raw kind is ignored', () => {
  assert.equal(deriveChannels(opp([ch('fax', '+5493415550199')])).length, 0);
});
test('trimNote on empty / only URL', () => {
  assert.equal(trimNote(''), ''); assert.equal(trimNote(null), '');
  assert.equal(trimNote('https://x.example/a'), '');
});
test('long message: trimNote never exceeds the limit for many shapes', () => {
  const shapes = ['x'.repeat(1000), 'Hola. ' + 'a '.repeat(500), 'Uno dos tres. '.repeat(60), ('palabra ' + 'https://a.example/' + 'b'.repeat(50) + ' ').repeat(20)];
  for (const s of shapes) { const n = trimNote(s); assert.ok(n.length <= 300, `len ${n.length}`); assert.ok(!/https?:/.test(n)); }
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
