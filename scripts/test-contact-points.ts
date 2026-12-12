// Run: NODE_OPTIONS="--conditions=react-server" npx tsx scripts/test-contact-points.ts
// Synthetic data only (fictional people and *.example domains). No network, no OpenAI.
import assert from 'node:assert/strict';
import { zodTextFormat } from 'openai/helpers/zod';
import {
  channelRank, intlDigits, profilePoint, recommendedOf, socialProfileKind, sortPoints, validatePoints, MAX_POINTS,
  type ContactPoint, type RawPoint,
} from '../src/lib/contact-points';
import { decide, type Source } from '../src/lib/opportunity-score';
import { BatchSchema, type Cand } from '../src/lib/ai';
import { msgChannelOf, polishDraft, checkDraft } from '../src/lib/style';
import { deriveChannels } from '../src/components/repme/channelActions';
import type { OpportunityView } from '../src/types/ui';

let passed = 0; const failed: string[] = [];
function test(name: string, fn: () => void) { try { fn(); passed++; } catch (e) { failed.push(`${name}: ${(e as Error).message}`); } }

// ---------- fixtures ----------
const SOURCES: Source[] = [
  { id: 's1', title: 'Equipo', url: 'https://estudionorte.example/equipo' },
  { id: 's2', title: 'LinkedIn', url: 'https://ar.linkedin.com/in/ana-perez-example' },
  { id: 's3', title: 'Evento', url: 'https://www.eventbrite.com/e/charla-123' },
  { id: 's4', title: 'Contacto', url: 'https://estudionorte.example/contacto' },
  { id: 's5', title: 'Agenda', url: 'https://calendly.com/ana-perez-example/30min' },
  { id: 's6', title: 'X', url: 'https://x.com/anaperez_ex' },
  { id: 's7', title: 'Instagram', url: 'https://www.instagram.com/ana.perez.example/' },
  { id: 's8', title: 'GitHub', url: 'https://github.com/ana-example' },
  { id: 's9', title: 'Sitio', url: 'https://anaperez.example/' },
  { id: 's10', title: 'Nota', url: 'https://diario.example/notas/estudio-norte' },
  { id: 's11', title: 'Post', url: 'https://www.linkedin.com/posts/ana-perez-example_activity-1' },
  { id: 's12', title: 'Http', url: 'http://viejo.example/contacto' },
  { id: 's13', title: 'Status', url: 'https://x.com/anaperez_ex/status/123' },
  { id: 's14', title: 'IG post', url: 'https://www.instagram.com/p/abc123/' },
  { id: 's15', title: 'Repo', url: 'https://github.com/ana-example/repo' },
  { id: 's16', title: 'Bruno LinkedIn', url: 'https://www.linkedin.com/in/bruno-sosa-example' },
  { id: 's17', title: 'Otra nota', url: 'https://diario.example/notas/carla-rios' },
];
const CAT = new Map(SOURCES.map(s => [s.id, s]));
const TEXT = `Ana Pérez dirige Estudio Norte. Email: Ana.Perez@EstudioNorte.example (https://estudionorte.example/equipo).
Contacto general: hola@estudionorte.example. WhatsApp: +54 9 341 555-0199. Tel. oficina 0054 341 444 0000.
Local: 341 555-0100. También https://wa.me/5493415550188. Charla: ana.charla@gmail.com en Eventbrite.
Personal: ana.personal@gmail.com en su sitio anaperez.example. Otro: info@estudionorte.example, ventas@estudionorte.example, ana@mailinator.com, noreply@estudionorte.example, ana@linkedin-sourced.example.`;
type ModelPoint = Cand['contact_channels'][number];
const rp = (kind: string, value: string, source_id: string, extra: Partial<RawPoint> = {}): ModelPoint => ({ kind, value, url: null, source_id, attribution: 'Publicado en la página', confidence: 'high', ...extra }) as ModelPoint;
const v = (raw: RawPoint[], opts: { researchText?: string; profileUrl?: string | null } = { researchText: TEXT }, why?: string[]) => validatePoints(raw, CAT, opts, why);
const one = (raw: RawPoint, opts?: { researchText?: string; profileUrl?: string | null }) => v([raw], opts ?? { researchText: TEXT });

// ---------- email ----------
test('email: literal (case-insensitive) on own org page → high, sendable', () => {
  const [p] = one(rp('email', 'ana.perez@estudionorte.example', 's1'));
  assert.equal(p.value, 'ana.perez@estudionorte.example'); assert.equal(p.confidence, 'high'); assert.equal(p.sendable, true);
  assert.equal(p.url, null); assert.equal(p.source_url, 'https://estudionorte.example/equipo'); assert.equal(p.label, p.value);
});
test('email: not in the research text → dropped', () => {
  const why: string[] = [];
  assert.equal(v([rp('email', 'ana@estudionorte.example', 's1')], { researchText: TEXT }, why).length, 0);
  assert.match(why[0], /not published literally/);
});
test('email: deduced by pattern (model low) → dropped even if present', () => {
  assert.equal(one(rp('email', 'ana.perez@estudionorte.example', 's1', { confidence: 'low' })).length, 0);
});
test('email: obfuscated shapes → dropped', () => {
  const t = TEXT + ' ana[at]estudionorte.example ana(at)estudionorte(dot)example [email protected] /cdn-cgi/l/email-protection';
  for (const bad of ['ana[at]estudionorte.example', 'ana(at)estudionorte(dot)example', 'ana at estudionorte dot example', '[email protected]', 'https://estudionorte.example/cdn-cgi/l/email-protection#abc', 'ana@estudionorte.example.png']) {
    assert.equal(one(rp('email', bad, 's1'), { researchText: t }).length, 0, bad);
  }
});
test('email: sourced from LinkedIn → dropped', () => {
  assert.equal(one(rp('email', 'ana@linkedin-sourced.example', 's2')).length, 0);
});
test('email: generic mailbox → medium', () => {
  for (const g of ['hola@estudionorte.example', 'info@estudionorte.example', 'ventas@estudionorte.example']) {
    const [p] = one(rp('email', g, 's1')); assert.equal(p.confidence, 'medium', g); assert.equal(p.sendable, true);
  }
});
test('email: third-party page → medium; personal site (identity source) → high', () => {
  assert.equal(one(rp('email', 'ana.charla@gmail.com', 's3'))[0].confidence, 'medium');
  assert.equal(one(rp('email', 'ana.personal@gmail.com', 's9'))[0].confidence, 'medium');
  assert.equal(one(rp('email', 'ana.personal@gmail.com', 's9'), { researchText: TEXT, profileUrl: 'https://anaperez.example/' })[0].confidence, 'high');
});
test('email: model medium is never raised to high', () => {
  assert.equal(one(rp('email', 'ana.perez@estudionorte.example', 's1', { confidence: 'medium' }))[0].confidence, 'medium');
});
test('email: disposable / no-reply / malformed → dropped', () => {
  for (const bad of ['ana@mailinator.com', 'noreply@estudionorte.example', 'ana@', 'ana@@x.example', 'ana@x', 'ana x@estudionorte.example']) {
    assert.equal(one(rp('email', bad, 's1'), { researchText: TEXT + ' ' + bad }).length, 0, bad);
  }
});
test('every point: source outside the catalog, http source or empty attribution → dropped', () => {
  assert.equal(one(rp('email', 'hola@estudionorte.example', 's99')).length, 0);
  assert.equal(one(rp('contact_form', 'http://viejo.example/contacto', 's12', { url: 'http://viejo.example/contacto' })).length, 0);
  assert.equal(one(rp('email', 'hola@estudionorte.example', 's1', { attribution: '  ' })).length, 0);
  assert.equal(one(rp('fax', '+5493415550199', 's1')).length, 0);
});

// ---------- whatsapp / phone ----------
test('whatsapp: international and published → +digits and wa.me', () => {
  const [p] = one(rp('whatsapp', '+54 9 341 555-0199', 's1'));
  assert.equal(p.value, '+5493415550199'); assert.equal(p.url, 'https://wa.me/5493415550199'); assert.equal(p.sendable, false);
  const [q] = one(rp('whatsapp', 'https://wa.me/5493415550188', 's1'));
  assert.equal(q.value, '+5493415550188');
});
test('whatsapp: formats', () => {
  assert.equal(intlDigits('+54 9 (341) 555-0199'), '5493415550199');
  assert.equal(intlDigits('0054 9 341 555 0199'), '5493415550199');
  assert.equal(intlDigits('https://api.whatsapp.com/send?phone=5493415550199'), '5493415550199');
  assert.equal(intlDigits('341 555-0100'), null, 'national number is not international');
  for (const bad of ['123', '+54 abc 555', '+1234567890123456', '', '+0 341 555 0199']) assert.equal(intlDigits(bad), null, bad);
});
test('whatsapp: national-only, not published, or deduced → dropped', () => {
  assert.equal(one(rp('whatsapp', '341 555-0100', 's1')).length, 0);
  assert.equal(one(rp('whatsapp', '+54 9 341 555-0177', 's1')).length, 0);
  assert.equal(one(rp('whatsapp', '+54 9 341 555-0199', 's1', { confidence: 'low' })).length, 0);
});
test('phone: only when published', () => {
  const [p] = one(rp('phone', '+54 341 444 0000', 's1'));
  assert.equal(p.kind, 'phone'); assert.equal(p.url, null);
  assert.equal(one(rp('phone', '+54 341 444 9999', 's1')).length, 0);
});

// ---------- URLs ----------
test('linkedin: catalog profile (country subdomain matches www) → kept', () => {
  const [p] = one(rp('linkedin', 'https://www.linkedin.com/in/ana-perez-example', 's2', { url: 'https://www.linkedin.com/in/ana-perez-example/' }));
  assert.equal(p.kind, 'linkedin'); assert.equal(p.label, 'linkedin.com/in/ana-perez-example'); assert.equal(p.confidence, 'high');
});
test('linkedin: http, wrong host, feed/posts, or built (not in catalog) → dropped', () => {
  for (const u of ['http://www.linkedin.com/in/ana-perez-example', 'https://notlinkedin.com/in/ana-perez-example', 'https://www.linkedin.com/feed/', 'https://www.linkedin.com/posts/ana-perez-example_activity-1', 'https://www.linkedin.com/search/results/people/?keywords=ana', 'https://www.linkedin.com/in/ana-perez-built']) {
    assert.equal(one(rp('linkedin', u, 's2', { url: u })).length, 0, u);
  }
});
test('x / instagram / github: profile path only', () => {
  assert.equal(one(rp('x', 'https://x.com/anaperez_ex', 's6', { url: 'https://x.com/anaperez_ex' })).length, 1);
  assert.equal(one(rp('x', 'https://x.com/anaperez_ex/status/123', 's13', { url: 'https://x.com/anaperez_ex/status/123' })).length, 0);
  assert.equal(one(rp('x', 'https://x.com/search', 's6', { url: 'https://x.com/search' })).length, 0);
  assert.equal(one(rp('instagram', 'https://instagram.com/ana.perez.example', 's7', { url: 'https://instagram.com/ana.perez.example' })).length, 1);
  assert.equal(one(rp('instagram', 'https://www.instagram.com/p/abc123/', 's14', { url: 'https://www.instagram.com/p/abc123/' })).length, 0);
  assert.equal(one(rp('github', 'https://github.com/ana-example', 's8', { url: 'https://github.com/ana-example' })).length, 1);
  assert.equal(one(rp('github', 'https://github.com/ana-example/repo', 's15', { url: 'https://github.com/ana-example/repo' })).length, 0);
  assert.equal(one(rp('x', 'https://x.com/anaperez_ex', 's6', { url: 'https://instagram.com/ana.perez.example' })).length, 0, 'kind must match the host');
  assert.equal(socialProfileKind('https://www.linkedin.com/company/estudio'), null);
});
test('calendar / form / website: catalog https URLs on the right hosts', () => {
  assert.equal(one(rp('calendar', 'https://calendly.com/ana-perez-example/30min', 's5', { url: 'https://calendly.com/ana-perez-example/30min' }))[0].kind, 'calendar');
  assert.equal(one(rp('calendar', 'https://estudionorte.example/contacto', 's4', { url: 'https://estudionorte.example/contacto' })).length, 0, 'not a scheduling host');
  assert.equal(one(rp('contact_form', 'https://estudionorte.example/contacto', 's4', { url: 'https://estudionorte.example/contacto' }))[0].kind, 'contact_form');
  assert.equal(one(rp('contact_form', 'https://www.linkedin.com/in/ana-perez-example', 's2', { url: 'https://www.linkedin.com/in/ana-perez-example' })).length, 0, 'form on a social host');
  assert.equal(one(rp('website', 'https://anaperez.example', 's9', { url: 'https://anaperez.example' }))[0].kind, 'website');
  assert.equal(one(rp('website', 'https://anaperez.example/otra', 's9', { url: 'https://anaperez.example/otra' })).length, 0, 'URL not in catalog');
});

// ---------- duplicates, max, order ----------
const P = (kind: ContactPoint['kind'], confidence: ContactPoint['confidence'] = 'high', value = `${kind}-${confidence}`): ContactPoint =>
  ({ kind, value: kind === 'email' ? `${value}@x.example` : kind === 'whatsapp' || kind === 'phone' ? '+5493415550199' : `https://${value}.example/`, url: null, label: '', source_id: 's1', source_url: null, attribution: 'a', confidence, sendable: kind === 'email', provenance: 'fixture' });
test('duplicates are removed (email case, URL trailing slash, same number)', () => {
  const r = v([
    rp('email', 'ana.perez@estudionorte.example', 's1'), rp('email', 'ANA.PEREZ@estudionorte.example', 's1'),
    rp('linkedin', 'https://www.linkedin.com/in/ana-perez-example', 's2', { url: 'https://www.linkedin.com/in/ana-perez-example' }),
    rp('linkedin', 'https://ar.linkedin.com/in/ana-perez-example/', 's2', { url: 'https://ar.linkedin.com/in/ana-perez-example/' }),
    rp('whatsapp', '+54 9 341 555-0199', 's1'), rp('whatsapp', '005493415550199', 's1'),
  ]);
  assert.deepEqual(r.map(x => x.kind), ['email', 'whatsapp', 'linkedin']);
});
test(`at most ${MAX_POINTS} points, best kept`, () => {
  const r = v([
    rp('website', 'https://anaperez.example', 's9', { url: 'https://anaperez.example' }),
    rp('github', 'https://github.com/ana-example', 's8', { url: 'https://github.com/ana-example' }),
    rp('instagram', 'https://instagram.com/ana.perez.example', 's7', { url: 'https://instagram.com/ana.perez.example' }),
    rp('x', 'https://x.com/anaperez_ex', 's6', { url: 'https://x.com/anaperez_ex' }),
    rp('calendar', 'https://calendly.com/ana-perez-example/30min', 's5', { url: 'https://calendly.com/ana-perez-example/30min' }),
    rp('contact_form', 'https://estudionorte.example/contacto', 's4', { url: 'https://estudionorte.example/contacto' }),
    rp('email', 'hola@estudionorte.example', 's1'),
    rp('linkedin', 'https://www.linkedin.com/in/ana-perez-example', 's2', { url: 'https://www.linkedin.com/in/ana-perez-example' }),
    rp('whatsapp', '+54 9 341 555-0199', 's1'),
    rp('email', 'ana.perez@estudionorte.example', 's1'),
  ]);
  assert.equal(r.length, 6);
  assert.deepEqual(r.map(x => `${x.kind}:${x.confidence}`), ['email:high', 'whatsapp:high', 'linkedin:high', 'email:medium', 'contact_form:high', 'calendar:high']);
});
test('recommendation order: every relevant combination', () => {
  const rec = (...ps: ContactPoint[]) => recommendedOf(ps);
  assert.equal(rec(P('linkedin'), P('whatsapp'), P('email', 'high')), 'email');
  assert.equal(rec(P('linkedin'), P('whatsapp')), 'whatsapp');
  assert.equal(rec(P('email', 'medium'), P('whatsapp')), 'whatsapp');
  assert.equal(rec(P('email', 'medium'), P('linkedin', 'high')), 'linkedin');
  assert.equal(rec(P('email', 'medium'), P('linkedin', 'medium')), 'linkedin');
  assert.equal(rec(P('email', 'medium'), P('linkedin', 'low')), 'email', 'low LinkedIn loses to a generic email');
  assert.equal(rec(P('contact_form'), P('email', 'medium')), 'email');
  assert.equal(rec(P('calendar'), P('contact_form')), 'contact_form');
  assert.equal(rec(P('x'), P('calendar')), 'calendar');
  assert.equal(rec(P('instagram'), P('x')), 'x');
  assert.equal(rec(P('website'), P('instagram')), 'instagram');
  assert.equal(rec(P('linkedin', 'low'), P('instagram')), 'instagram');
  assert.equal(rec(P('github'), P('website')), 'website');
  assert.equal(rec(P('phone'), P('github')), 'github');
  assert.equal(rec(P('profile', 'medium'), P('phone')), 'phone');
  assert.equal(rec(P('profile', 'medium')), 'profile');
  assert.equal(rec(), null);
  const order = sortPoints([P('phone'), P('github'), P('website'), P('instagram'), P('x'), P('calendar')]).map(x => x.kind);
  assert.deepEqual(order, ['calendar', 'x', 'instagram', 'website', 'github', 'phone']);
  assert.equal(channelRank('email'), channelRank('email', 'high'), 'old rows without confidence count as high');
});
test('profilePoint: social profile typed, other pages legacy profile', () => {
  assert.equal(profilePoint('https://ar.linkedin.com/in/ana-perez-example', 's2')!.kind, 'linkedin');
  assert.equal(profilePoint('https://diario.example/notas/estudio-norte', 's10')!.kind, 'profile');
  assert.equal(profilePoint('http://diario.example/x', 's10'), null);
  assert.equal(profilePoint(null, null), null);
});

// ---------- UI compat (deriveChannels) ----------
const view = (contact_channels: unknown[], recommended_channel: OpportunityView['recommended_channel']) => ({ contact_channels: contact_channels as OpportunityView['contact_channels'], recommended_channel });
test('old row with profile channel still derives LinkedIn', () => {
  const [c] = deriveChannels(view([{ kind: 'profile', value: 'https://www.linkedin.com/in/bruno-sosa-example', source_url: 'https://www.linkedin.com/in/bruno-sosa-example', source_id: 's1', attribution: '', provenance: 'web' }], 'profile'));
  assert.equal(c.kind, 'linkedin'); assert.equal(c.raw, 'profile'); assert.equal(c.recommended, true); assert.equal(c.confidence, undefined);
});
test('new row: typed points, confidence kept, recommended from server, generic email not sendable when not recommended', () => {
  const pts = v([rp('email', 'hola@estudionorte.example', 's1'), rp('linkedin', 'https://www.linkedin.com/in/ana-perez-example', 's2', { url: 'https://www.linkedin.com/in/ana-perez-example' })]);
  const rec = recommendedOf(pts);
  assert.equal(rec, 'linkedin');
  const d = deriveChannels(view(pts, rec));
  assert.deepEqual(d.map(x => [x.kind, x.confidence, x.recommended, x.sendable]), [['linkedin', 'high', true, false], ['email', 'medium', false, false]]);
  assert.equal(d[0].url, 'https://www.linkedin.com/in/ana-perez-example');
  const noRec = deriveChannels(view(pts, null));
  assert.equal(noRec[0].kind, 'linkedin', 'client fallback uses the same order');
  const e = deriveChannels(view(v([rp('email', 'ana.perez@estudionorte.example', 's1')]), 'email'));
  assert.equal(e[0].sendable, true);
  const blocked = deriveChannels(view([{ ...e[0], kind: 'email', sendable: false, source_url: 'https://estudionorte.example/equipo' }], 'email'));
  assert.equal(blocked[0].sendable, false);
});

// ---------- decide() ----------
const dims = (n = 85, over: Partial<Record<'goal' | 'mutual' | 'evidence' | 'timing' | 'feasibility', number>> = {}) =>
  Object.fromEntries((['goal', 'mutual', 'evidence', 'timing', 'feasibility'] as const).map(k => [k, { value: over[k] ?? n, reason: 'r' }])) as Cand['dimensions'];
function cand(name: string, o: Partial<Cand> = {}): Cand {
  return {
    full_name: name, role: 'Directora', organization: 'Estudio Norte', profile_source_id: 's2', city_supported: true, place: null,
    contact_channels: [], recommended_channel: null,
    evidence: [
      { id: 'e1', source_id: 's2', claim: `${name}, directora de Estudio Norte`, date: null, relevance: 'r', kind: 'identity' },
      { id: 'e2', source_id: 's1', claim: 'Trabaja en Rosario', date: null, relevance: 'r', kind: 'location' },
      { id: 'e3', source_id: 's1', claim: 'Dio una charla sobre diseño de servicios', date: null, relevance: 'r', kind: 'professional_hook' },
    ],
    eligible: true, rejection_reason: null, dimensions: dims(),
    strategy: { key: 'shared_topic', why_this_person: 'w', value_we_offer: 'v', value_for_user: 'u', opening_angle: 'o', uncertainty: 'x', desired_outcome: 'd', next_action: 'n', source_ids: ['s1'], opening_evidence_id: 'e3', profile_basis: null, channel_reason: null },
    subject: 'diseño de servicios', greeting: 'Hola Ana,', paragraphs: ['Uno.', 'Dos.'], body: 'Hola Ana,\n\nUno.\n\nDos.',
    ...o,
  };
}
const LI_MODEL: ModelPoint = rp('linkedin', 'https://www.linkedin.com/in/ana-perez-example', 's2', { url: 'https://www.linkedin.com/in/ana-perez-example' });
const decideOne = (c: Cand) => decide([c], CAT, new Set(), 2, null, { researchText: TEXT })[0];

test('decide: only LinkedIn (from the model) → selected, channel linkedin, not selected_manual', () => {
  const s = decideOne(cand('Ana Pérez', { contact_channels: [LI_MODEL] }));
  assert.equal(s.decision, 'selected'); assert.equal(s.reason_code, 'selected');
  assert.deepEqual(s.channels.map(x => x.kind), ['linkedin']);
  assert.equal(s.manual, false); assert.equal(s.direct, false);
  assert.equal(s.gates.find(g => g.key === 'direct_channel')!.code, 'ok');
});
test('decide: no model channel, LinkedIn identity source → typed linkedin channel, selected', () => {
  const s = decideOne(cand('Ana Pérez'));
  assert.equal(s.decision, 'selected'); assert.equal(s.reason_code, 'selected');
  assert.equal(s.channels[0].kind, 'linkedin'); assert.equal(s.channels[0].url, 'https://ar.linkedin.com/in/ana-perez-example');
});
test('decide: legacy fallback — identity source is an article → profile channel, selected_manual', () => {
  const c = cand('Ana Pérez', { profile_source_id: 's10', evidence: cand('Ana Pérez').evidence.map(e => (e.kind === 'identity' ? { ...e, source_id: 's10' } : e)) });
  const s = decideOne(c);
  assert.equal(s.decision, 'selected'); assert.equal(s.reason_code, 'selected_manual');
  assert.deepEqual(s.channels.map(x => x.kind), ['profile']); assert.equal(s.gates.find(g => g.key === 'direct_channel')!.code, 'profile');
});
test('decide: email in research beats LinkedIn; email not in research is dropped and LinkedIn remains', () => {
  const good = decideOne(cand('Ana Pérez', { contact_channels: [LI_MODEL, rp('email', 'ana.perez@estudionorte.example', 's1')] }));
  assert.deepEqual(good.channels.map(x => x.kind), ['email', 'linkedin']); assert.equal(good.direct, true);
  const bad = decideOne(cand('Ana Pérez', { contact_channels: [rp('email', 'ana@estudionorte.example', 's1')] }));
  assert.deepEqual(bad.channels.map(x => x.kind), ['linkedin']);
  assert.match(String(bad.gates.find(g => g.key === 'direct_channel')!.params!.why), /not published literally/);
});
test('decide: passes gates, no email/WhatsApp and no draft yet → NOT blocked: public profile as a hand channel, ranked last (owner rule)', () => {
  const s = decideOne(cand('Ana Pérez', { profile_source_id: 's10', body: null, subject: null, greeting: null, paragraphs: [], evidence: cand('Ana Pérez').evidence.map(e => (e.kind === 'identity' ? { ...e, source_id: 's10' } : e)) }));
  assert.notEqual(s.decision, 'pending_contact'); assert.equal(s.channels.length, 1); assert.equal(s.gates.find(g => g.key === 'direct_channel')!.passed, true); assert.equal(s.direct, false);
});
test('decide: no email, no site, no public profile at all → rejected (nothing to reach them with)', () => {
  const s = decideOne(cand('Ana Pérez', { profile_source_id: null, contact_channels: [], body: null, subject: null, greeting: null, paragraphs: [] }));
  assert.equal(s.channels.length, 0); assert.equal(s.decision, 'rejected');
});
test('decide: candidate with only location evidence → rejected (failed gate)', () => {
  const s = decideOne(cand('Ana Pérez', { contact_channels: [LI_MODEL], evidence: [{ id: 'e2', source_id: 's1', claim: 'Rosario', date: null, relevance: 'r', kind: 'location' }] }));
  assert.equal(s.decision, 'rejected'); assert.equal(s.reason_code, 'failed_gate');
});
test('decide: near miss keeps a channel from the identity source', () => {
  const s = decideOne(cand('Ana Pérez', { dimensions: dims(85, { evidence: 57 }) }));
  assert.equal(s.decision, 'rejected'); assert.equal(s.reason_code, 'near_miss'); assert.equal(s.near_miss, true);
  assert.equal(s.channels[0].kind, 'linkedin');
});
test('decide: real channel first in ranking, then LinkedIn-only, then hand-contact pages', () => {
  const withEmail = cand('Carla Ríos', { profile_source_id: 's17', dimensions: dims(80), contact_channels: [rp('email', 'ana.perez@estudionorte.example', 's1')], evidence: cand('Carla Ríos').evidence.map(e => (e.kind === 'identity' ? { ...e, source_id: 's17' } : e)) });
  const liOnly = cand('Ana Pérez', { dimensions: dims(95) });
  const manual = cand('Bruno Sosa', { profile_source_id: 's10', dimensions: dims(99), evidence: cand('Bruno Sosa').evidence.map(e => (e.kind === 'identity' ? { ...e, source_id: 's10' } : e)), organization: 'Otra' });
  const r = decide([manual, liOnly, withEmail], CAT, new Set(), 2, null, { researchText: TEXT });
  const by = (n: string) => r.find(x => x.c.full_name === n)!;
  assert.equal(by('Carla Ríos').decision, 'selected'); assert.equal(by('Carla Ríos').reason_params!.n, 1);
  assert.equal(by('Ana Pérez').decision, 'selected'); assert.equal(by('Ana Pérez').reason_params!.n, 2);
  assert.equal(by('Bruno Sosa').decision, 'reserve'); assert.equal(by('Bruno Sosa').reason_code, 'cap');
});

// ---------- schema and draft channel ----------
test('BatchSchema is a strict structured-output schema (all fields required, nullable url, confidence enum)', () => {
  const f = zodTextFormat(BatchSchema, 'batch') as unknown as { schema: any; strict?: boolean };
  const ch = f.schema.properties.candidates.items.properties.contact_channels.items;
  assert.deepEqual([...ch.required].sort(), ['attribution', 'confidence', 'kind', 'source_id', 'url', 'value']);
  assert.equal(ch.additionalProperties, false);
  assert.deepEqual(ch.properties.confidence.enum, ['high', 'medium', 'low']);
  assert.ok(JSON.stringify(ch.properties.url).includes('null'));
  assert.equal(ch.properties.kind.enum.length, 11);
  const walk = (s: any) => { if (s && typeof s === 'object') { if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort()); } Object.values(s).forEach(walk); } };
  walk(f.schema);
});
test('draft channel per kind; limited channels trimmed by sentence; checkDraft flags over the limit', () => {
  assert.deepEqual(['email', 'whatsapp', 'phone', 'linkedin', 'x', 'instagram', 'contact_form', 'website', 'profile', null].map(msgChannelOf), ['email', 'whatsapp', 'whatsapp', 'linkedin', 'x', 'instagram', 'profile', 'profile', 'profile', 'profile']);
  const long = 'Hola Ana,\n\n' + 'Tu charla sobre diseño de servicios públicos en Rosario me sirvió para pensar un proyecto parecido. '.repeat(5);
  const p = polishDraft('asunto', long, { channel: 'x', lang: 'es', signature: 'Alex' });
  assert.ok(p.body.length <= 280, `len ${p.body.length}`); assert.equal(p.subject, null); assert.ok(p.body.startsWith('Hola Ana,'));
  assert.ok(checkDraft('', 'a '.repeat(150) + 'b'.repeat(10), 'linkedin', 'es').includes('tooLong'));
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);

// ---------- ranking tie-break by own site ----------
import { rank, hasOwnSite } from '../src/lib/opportunity-score';
const sc = (key: string, base: number, kinds: string[]) => ({ key, base, decision: 'reserve', manual: false, place_km: null, channels: kinds.map(kind => ({ kind })), c: { dimensions: { goal: { value: 90 }, evidence: { value: 60 } } } }) as never as Parameters<typeof rank>[0][number];
test('rank: similar score (same 5-point band) prefers the person with an own site; a clearly higher score still wins', () => {
  const a = sc('a', 73, ['linkedin']); const b = sc('b', 71, ['linkedin', 'website']);
  rank([a, b], 1); assert.equal(b.decision, 'selected'); assert.notEqual(a.decision, 'selected');
  const c = sc('c', 80, ['linkedin']); const d = sc('d', 71, ['linkedin', 'website']);
  rank([c, d], 1); assert.equal(c.decision, 'selected');
  assert.equal(hasOwnSite(sc('e', 1, ['email'])), false); assert.equal(hasOwnSite(sc('f', 1, ['contact_form'])), true);
});
test('rank: a real email still beats an own site (channel order is untouched)', () => {
  const e = sc('e', 60, ['email']); const w = sc('w', 90, ['linkedin', 'website']);
  rank([w, e], 1); assert.equal(e.decision, 'selected');
});
