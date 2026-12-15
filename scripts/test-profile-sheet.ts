// Offline: the printable sheet model (src/lib/profile-sheet.ts). No network, no OpenAI, no Supabase.
import assert from 'node:assert/strict';
import { connectReasons, leaksContact, parseEvDate, radarPoint, radarPolygon, scrub, sheetDocTitle, sheetModel, sourceType, timeline, weightBars, MAX_SHEET_EVIDENCE } from '../src/lib/profile-sheet';
import { WEIGHTS } from '../src/lib/opportunity-score';
import type { EvidenceView, OpportunityView } from '../src/types/ui';

const ev = (id: string, kind: EvidenceView['kind'], claim: string, url: string | null, date: string | null = null): EvidenceView =>
  ({ id, kind, claim, date, relevance: null, source_id: `s-${id}`, source: url ? { id: `s-${id}`, title: 'Fuente', url } : null });

const base: OpportunityView = {
  id: 'o1', run_id: 'r1', identity_key: 'k', mode: 'networking', full_name: 'Camila Ríos', organization: 'Estudio Delta', role: 'Ingeniera de automatización',
  profile_url: 'https://estudiodelta.com.ar/equipo', email: 'camila@estudiodelta.com.ar', email_status: 'valid', photo_url: 'https://estudiodelta.com.ar/camila.jpg',
  contact_channels: [{ kind: 'whatsapp', value: '+54 9 341 555 1234', source_url: 'https://estudiodelta.com.ar/contacto', source_id: 's1', attribution: 'x', provenance: 'web' }],
  contact_status: 'available', recommended_channel: 'email', skipped: false, public_profile_links: [{ kind: 'linkedin', url: 'https://linkedin.com/in/x', source_id: null, source_url: null }],
  place: null, place_km: null, city: 'Rosario, Santa Fe', draft_trace_valid: true, own_whatsapp_snapshot: '+54 9 341 000 0000',
  gates: [{ key: 'identity', passed: true, reason: 'ok' }, { key: 'local', passed: true, reason: 'ok' }, { key: 'direct_channel', passed: true, reason: 'Published email + whatsapp', params: { kinds: 'email + whatsapp' } }],
  source_mode: 'web',
  evidence: [
    ev('e1', 'identity', 'Figura como socia en el equipo de Estudio Delta (ver https://estudiodelta.com.ar/equipo).', 'https://estudiodelta.com.ar/equipo'),
    ev('e2', 'location', 'Dio una charla en Rosario; escribile a camila@estudiodelta.com.ar o al +54 9 341 555-1234.', 'https://www.eventbrite.com/e/123', '2026-09-12'),
    ev('e3', 'professional_hook', 'Publicó un caso de automatización en 2019-2023 para una pyme de 15.000.000 de facturación, en estudiodelta.com.ar.', 'https://www.lacapital.com.ar/nota', '2026-11-03'),
    ev('e4', 'business_signal', 'La empresa abrió una sede nueva.', 'https://www.santafe.gob.ar/x', '2026-08'),
  ],
  dimensions: { goal: { value: 100, reason: 'Trabaja con pymes de Rosario (www.foo.com).' }, mutual: { value: 85, reason: 'r' }, evidence: { value: 100, reason: 'r' }, timing: { value: 50, reason: 'r' }, feasibility: { value: 90, reason: 'r' } },
  base_score: 88, feedback_adjustment: 0, final_score: 88,
  strategy: { key: 'complementary_expertise', why_this_person: 'Automatiza líneas para pymes. Más en https://estudiodelta.com.ar', value_we_offer: 'Tableros de planta.', value_for_user: 'Trato directo con pymes.', opening_angle: 'x', uncertainty: 'x', desired_outcome: 'x', next_action: 'x', source_ids: [], opening_evidence_id: null, profile_basis: null, channel_reason: null },
  strategy_key: 'complementary_expertise', decision: 'selected', decision_reason: 'x',
  subject: 'Asunto secreto', body: 'Hola Camila, te escribo por camila@estudiodelta.com.ar', review_status: 'ready', draft_version: 1, approved_version: 1,
  status: 'candidate', next_action: null, next_action_at: null, contacted_at: null, meeting_confirmed_at: null, created_at: '2026-12-01T00:00:00Z',
};

// scrub: drops emails, URLs, domains and phones; keeps dates, year ranges and amounts
assert.equal(scrub('escribile a ana@x.com.ar ya'), 'escribile a ya');
assert.equal(scrub('ver https://a.com/b y www.c.org'), 'ver y');
assert.equal(scrub('su sitio estudiodelta.com.ar.'), 'su sitio.');
assert.equal(scrub('llamá al +54 9 341 555-1234 hoy'), 'llamá al hoy');
assert.equal(scrub('el 2026-09-12, entre 2019-2023, por 15.000.000'), 'el 2026-09-12, entre 2019-2023, por 15.000.000');
assert.equal(scrub('Node.js y S.A. de C.V.'), 'Node.js y S.A. de C.V.');
assert.equal(scrub(null), '');
assert.ok(leaksContact('a@b.co') && leaksContact('https://x') && leaksContact('foo.com.ar') && leaksContact('+54 341 5551234'));
assert.ok(!leaksContact('el 2026-09-12 en Rosario'));

// generic source type, never the host
assert.equal(sourceType('https://estudiodelta.com.ar/equipo', null, 'Estudio Delta'), 'own_site');
assert.equal(sourceType('https://www.eventbrite.com/e/1', null, 'Estudio Delta'), 'event');
assert.equal(sourceType('https://www.lacapital.com.ar/n', null, null), 'news');
assert.equal(sourceType('https://www.santafe.gob.ar/x', null, null), 'institution');
assert.equal(sourceType('https://github.com/x', null, null), 'code');
assert.equal(sourceType('https://www.linkedin.com/in/x', null, null), 'profile');
assert.equal(sourceType('https://www.youtube.com/watch?v=1', null, null), 'media');
assert.equal(sourceType('https://algo.com', null, null), 'web');
assert.equal(sourceType(null, null, null), 'web');
assert.equal(sourceType('no es url', null, null), 'web');

// dates
assert.equal(parseEvDate('2026-09-12')?.toISOString().slice(0, 10), '2026-09-12');
assert.equal(parseEvDate('2026-08')?.toISOString().slice(0, 10), '2026-08-01');
assert.equal(parseEvDate('septiembre'), null);
assert.equal(parseEvDate(null), null);

// radar: first axis straight up, full value on the radius, missing value at the centre
assert.deepEqual(radarPoint(0, 5, 1, 160, 148, 96), [160, 52]);
assert.deepEqual(radarPoint(0, 5, 0.5, 160, 148, 96), [160, 100]);
const poly = radarPolygon([100, null, 50, 0, 150], 0, 0, 100);
assert.deepEqual(poly[0], [0, -100]); assert.deepEqual(poly[1], [0, 0]); assert.deepEqual(poly[3], [0, 0]);
assert.ok(Math.abs(Math.hypot(...poly[4]) - 100) < 0.02, 'values above 100 are capped');

// weight bars follow WEIGHTS; track length relative to the heaviest criterion
const bars = weightBars(base);
assert.deepEqual(bars.map(b => b.weight), [WEIGHTS.goal, WEIGHTS.mutual, WEIGHTS.evidence, WEIGHTS.timing, WEIGHTS.feasibility]);
assert.deepEqual(bars.map(b => b.points), [30, 21.25, 20, 7.5, 9]);
assert.equal(Math.round(bars.reduce((s, b) => s + b.points, 0)), base.base_score);
assert.equal(bars[0].trackPct, 100); assert.equal(bars[4].trackPct, 33.3);
assert.equal(bars[0].reason, 'Trabaja con pymes de Rosario.');
const partial = weightBars({ dimensions: { goal: { value: 70, reason: '' } } });
assert.equal(partial[1].value, null); assert.equal(partial[1].points, 0);

// reasons: deterministic, omitted when data is missing
assert.deepEqual(connectReasons(base), [{ kind: 'local', place: 'Rosario' }, { kind: 'affinity', ring: 1, value: 100 }, { kind: 'strategy', key: 'complementary_expertise' }]);
assert.deepEqual(connectReasons({ ...base, evidence: [], dimensions: { goal: { value: 45, reason: '' } }, strategy_key: 'shared_topic' }), [{ kind: 'strategy', key: 'shared_topic' }]);
assert.deepEqual(connectReasons({ ...base, city: null, place: 'Funes' }).map(r => r.kind), ['local', 'affinity', 'strategy']);
assert.equal(connectReasons({ ...base, city: null, place: null })[0].kind, 'affinity');
assert.equal(connectReasons({ ...base, gates: [{ key: 'local', passed: false, reason: '' }] })[0].kind, 'affinity', 'no local reason when the local gate failed');

// timeline
const today = new Date(Date.UTC(2026, 11, 15));
const tl = timeline([new Date(Date.UTC(2026, 10, 3)), new Date(Date.UTC(2026, 8, 12))], today);
assert.equal(tl.lastDays, 42); assert.equal(tl.points.length, 2); assert.ok(tl.points[0] < tl.points[1] && tl.points[1] < tl.today && tl.windowStart < tl.today && tl.today < 1);
assert.equal(tl.months[0].month, 7, 'axis starts at least ~4 months back (August)');
assert.equal(timeline([], today).lastDays, null);
assert.equal(timeline([new Date(Date.UTC(2027, 5, 1))], today).points.length, 0, 'future dates are not drawn as past facts');

// whole model: real data only, never contact data
const m = sheetModel(base, 116, today);
assert.equal(m.name, 'Camila Ríos'); assert.equal(m.place, 'Rosario, Santa Fe'); assert.equal(m.score, 88); assert.equal(m.ring, 1);
assert.equal(m.nEvidence, 4); assert.equal(m.nSources, 116); assert.ok(m.identityOk);
assert.equal(m.hook, 'Automatiza líneas para pymes. Más en');
assert.deepEqual(m.evidence.map(e => e.kind), ['identity', 'professional_hook', 'location', 'business_signal']);
assert.deepEqual(m.evidence.map(e => e.source), ['own_site', 'news', 'event', 'institution']);
assert.equal(m.confidence.aboutPerson, 3); assert.equal(m.confidence.dated, 3); assert.equal(m.confidence.sourceTypes, 4); assert.equal(m.confidence.level, 'high');
assert.equal(m.timing, 50);
const json = JSON.stringify(m);
assert.ok(!leaksContact(json), `contact data leaked into the sheet model: ${json}`);
for (const bad of ['@', 'http', 'www.', 'estudiodelta', 'eventbrite', 'lacapital', 'gob.ar', '341', 'whatsapp', 'Asunto secreto', 'Hola Camila', 'linkedin', 'camila.jpg']) assert.ok(!json.toLowerCase().includes(bad.toLowerCase()), `sheet model must not contain "${bad}"`);
assert.deepEqual(Object.keys(m.gates[2]).sort(), ['key', 'passed'], 'gate reasons/params (channel kinds) are not carried');

// many findings: capped on the sheet; missing strategy leaves the texts empty (omitted, not invented)
const many = sheetModel({ ...base, strategy: null, evidence: Array.from({ length: 9 }, (_, i) => ev(`x${i}`, 'professional_hook', `Hecho ${i}`, null)) }, 0, today);
assert.equal(many.evidence.length, MAX_SHEET_EVIDENCE); assert.equal(many.nEvidence, 9);
assert.equal(many.hook, ''); assert.equal(many.youBring, ''); assert.equal(many.theyBring, '');
const empty = sheetModel({ ...base, dimensions: {}, gates: [], evidence: [] }, 0, today);
assert.equal(empty.ring, null); assert.equal(empty.confidence.level, null); assert.equal(empty.timeline.lastDays, null); assert.equal(empty.identityOk, false);

// suggested PDF name
assert.equal(sheetDocTitle('Ficha', 'Camila Ríos'), 'Ficha - Camila Ríos');
assert.equal(sheetDocTitle('Ficha', 'A/B: "C"'), 'Ficha - A B C');
assert.equal(sheetDocTitle('Ficha', '  '), 'Ficha');

console.log('test-profile-sheet ok');
