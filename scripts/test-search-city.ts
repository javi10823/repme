import assert from 'node:assert/strict';
import { goalHash, homeKmOf, isRemoteFor, neutralizeGoal, regionOf, searchCityOf, searchPlaceOf, startStep, type GeoRecord } from '../src/lib/geo-steps';
import { messageStyle } from '../src/lib/style';
import { braveLang } from '../src/lib/discovery/brave';
import { cityIs } from '../src/lib/discovery/github';
import { foreignHost } from '../src/lib/semantic-gates';
import { professionalGates } from '../src/lib/opportunity-score';
import { isAbroad, schedulingFor } from '../src/lib/geo-steps';
import { polishDraft, humanSubject, personStyle } from '../src/lib/style';
import { looksHispanic } from '../src/lib/hispanic';
import { rank } from '../src/lib/opportunity-score';

// search city: empty falls back to the home city (existing profiles behave exactly as before)
assert.equal(searchCityOf({ city: 'Rosario, Santa Fe', search_city: null }), 'Rosario, Santa Fe');
assert.equal(searchCityOf({ city: 'Rosario', search_city: '  Miami, Florida, US ' }), 'Miami, Florida, US');
// message language and treatment follow the SEARCH place, not where the user lives
const home = { city: 'Rosario', search_city: null, geo: { label: 'Rosario, Santa Fe, AR' } };
const away = { city: 'Rosario', search_city: 'Miami', geo: { label: 'Miami, Florida, US' } };
assert.deepEqual(messageStyle(searchPlaceOf(home), 'es'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle(searchPlaceOf(away), 'es'), { lang: 'en', treatment: 'en' });
assert.deepEqual(messageStyle(searchPlaceOf({ city: 'Rosario', search_city: 'Madrid', geo: { label: 'Madrid, Madrid, ES' } }), 'en'), { lang: 'es', treatment: 'tu' });
assert.deepEqual(messageStyle(searchPlaceOf({ city: 'Rosario', search_city: 'Montevideo', geo: { label: 'Montevideo, Montevideo, UY' } }), 'en'), { lang: 'es', treatment: 'vos' });
// region words for the location checks
assert.deepEqual(regionOf('Miami, Florida, US').cc, 'us'); assert.ok(regionOf('Miami, Florida, US').tokens.includes('florida') && regionOf('Miami, Florida, US').tokens.includes('united states'));
assert.equal(regionOf(null).cc, null);
// GitHub location check: Miami works with its own region; Rosario unchanged
const us = regionOf('Miami, Florida, US').tokens;
assert.equal(cityIs('Miami, FL', 'Miami', [...us, 'fl']), true); assert.equal(cityIs('Miami, Florida, USA', 'Miami', us), true); assert.equal(cityIs('Miami, Argentina', 'Miami', us), false);
assert.equal(cityIs('Rosario, Santa Fe', 'Rosario'), true); assert.equal(cityIs('Rosario, Colombia', 'Rosario'), false);
// foreign hosts for a US search
assert.equal(foreignHost('https://x.com.ar/a', 'us'), true); assert.equal(foreignHost('https://x.com/a', 'us'), false); assert.equal(foreignHost('https://x.com.co/a', 'ar'), true);
// Brave language
assert.equal(braveLang('US'), 'en'); assert.equal(braveLang('AR'), 'es'); assert.equal(braveLang(undefined), 'es');
// the home city in the goal must not contradict another search city
const g = neutralizeGoal('Conocer gente de IA en Rosario', 'Miami', ['Rosario']);
assert.ok(!/Rosario/.test(g.text));
// history is separated by search city: Miami runs do not count as Rosario runs
const rec = (city: string, step: 0 | 1 | 2, nv: number): GeoRecord => ({ step, city, goal_hash: goalHash('ia'), sat: 0.9, nv, at: new Date().toISOString() });
assert.equal(startStep([rec('Rosario', 0, 0), rec('Rosario', 0, 0), rec('Rosario', 0, 0)], 'Miami', 'ia'), 0);
assert.equal(startStep([rec('Rosario', 0, 0), rec('Rosario', 0, 0), rec('Rosario', 0, 0)], 'Rosario', 'ia'), 1);
// virtual modality threshold input
assert.equal(homeKmOf({ geo: { home_km: 7100 } }), 7100); assert.equal(homeKmOf({ geo: null }), 0); assert.equal(homeKmOf({}), 0);
// coffee only within ~15 km of where the user lives; farther (other city, or a far town) = video call
assert.equal(isRemoteFor({ geo: null }, null), false); assert.equal(isRemoteFor({ geo: null }, 10), false); assert.equal(isRemoteFor({ geo: null }, 20), true);
assert.equal(isRemoteFor({ geo: { home_km: 6850 } }, 5), true); assert.equal(isRemoteFor({ geo: { home_km: 12 } }, 3), false); assert.equal(isRemoteFor({ geo: { home_km: 12 } }, 16), true);
// abroad (>1000 km): the local gate accepts a cited location source naming the city even if the evaluator did not flag it local; with no location source it still fails
assert.equal(isAbroad({ geo: { home_km: 6850 } }), true); assert.equal(isAbroad({ geo: { home_km: 300 } }), false); assert.equal(isAbroad({}), false);
const area = { name: 'Miami', label: 'Miami, Florida, US', radius_km: 25, nearby: [{ name: 'Miami Beach', admin1: 'Florida', km: 5 }] };
const cat = new Map([['s1', { id: 's1', url: 'https://acme.example/about', title: 'About' }]]) as never;
const cand = (place: string | null, withLoc: boolean, supported = false) => ({ full_name: 'Ana Perez', organization: 'Acme', place, city_supported: supported, eligible: true, profile_source_id: 's1',
  evidence: [{ id: 'e1', kind: 'identity', claim: 'Ana Perez lidera Acme', source_id: 's1', relevance: 'x', date: null }, ...(withLoc ? [{ id: 'e2', kind: 'location', claim: 'La organización está ubicada en Miami, Florida.', source_id: 's1', relevance: 'x', date: null }] : [])],
  strategy: { source_ids: ['s1'], value_we_offer: 'a', value_for_user: 'b', opening_evidence_id: 'e1' }, dimensions: {} }) as never;
const local = (c: never, remote: boolean) => professionalGates(c, cat, false, area, remote).find(g => g.key === 'local')!.passed;
assert.equal(local(cand(null, true), false), false);   // at home the strict rule stays (evaluator must support the local link)
assert.equal(local(cand(null, true), true), true);     // abroad: a cited location naming Miami is enough
assert.equal(local(cand(null, false), true), false);   // never without a source
assert.equal(local(cand('Miami Beach', true), true), true);
assert.equal(local(cand('Fort Lauderdale', true), true), false); // outside the listed area stays out
// booking link: only for video calls (person >15 km away) and only when the user has one; added by the server
const cal = 'https://calendly.com/javi-devlabs/30min';
assert.equal(schedulingFor({ scheduling_url: cal, geo: { home_km: 6850 } }, null), cal);
assert.equal(schedulingFor({ scheduling_url: cal, geo: null }, 5), null);          // coffee distance: no link
assert.equal(schedulingFor({ scheduling_url: cal, geo: null }, 22), cal);          // far town: video call
assert.equal(schedulingFor({ scheduling_url: '', geo: { home_km: 6850 } }, null), null);
assert.equal(schedulingFor({ scheduling_url: 'http://insecure.example/x', geo: { home_km: 6850 } }, null), null);
const body = 'Hi Ana,\n\nI saw your work on agents. I build production AI systems and would like to compare notes.\n\nWould you be open to a 30-minute video call?';
const pe = polishDraft('Video call about agents?', body, { channel: 'email', lang: 'en', signature: 'Javier', scheduling: cal });
assert.ok(pe.body.includes(`pick a time here: ${cal}`)); assert.ok(pe.body.indexOf('pick a time') < pe.body.indexOf('Best,'));
assert.ok(!polishDraft('x', body, { channel: 'email', lang: 'en', signature: 'Javier' }).body.includes('calendly'));
assert.ok(polishDraft('x', body, { channel: 'email', lang: 'es', signature: 'Javier', scheduling: cal }).body.includes(`podés elegir un horario acá: ${cal}`));
// proper nouns with punctuation in the profile ("Miami, Florida, US") keep their capital in subjects
assert.equal(humanSubject('video call about agentic ai in miami?', ['Miami, Florida, US'], 'en'), 'Video call about agentic ai in Miami?');
// the "how many to select" setting really goes up to 5 (it used to be capped at 2 inside rank)
const mk = (i: number) => ({ key: 'k' + i, decision: 'reserve', base: 80 - i, channels: [{ kind: 'email', value: `p${i}@x${i}.com` }], manual: false, place_km: null, c: { dimensions: { goal: { value: 100 }, evidence: { value: 50 } } }, gates: [] }) as never;
for (const [batch, want] of [[1, 1], [2, 2], [3, 3], [5, 5], [9, 5]] as const) {
  const arr = [1, 2, 3, 4, 5, 6, 7].map(mk); rank(arr, batch);
  assert.equal(arr.filter((x: { decision: string }) => x.decision === 'selected').length, want, `batch ${batch}`);
}
// Spanish for Spanish-speaking people even when the search place is English-speaking (Miami)
for (const n of ['Edgardo Reales', 'Fernando Rivero', 'Juan Balbusso', 'Maria Gonzalez', 'Ana Pérez', 'John Rodriguez']) assert.equal(looksHispanic({ name: n }), true, n);
for (const n of ['Klaus Barkhausen', 'Georg Chimion', 'Roli Bosch', 'Fabrice Camus', 'Daniel Smith', 'Alex Chen', 'Julia Brown']) assert.equal(looksHispanic({ name: n, role: 'AI Engineer', organization: 'Acme Labs' }), false, n);
assert.equal(looksHispanic({ name: 'Sam Lee', role: 'Consultor de automatización', organization: 'Soluciones con IA' }), true);   // publishes in Spanish
assert.equal(looksHispanic({ name: 'Sam Lee', role: 'Head of AI and automation for enterprises' }), false);
const mia = 'Miami Miami, Florida, US';
assert.deepEqual(personStyle(mia, 'es', { name: 'Edgardo Reales' }), { lang: 'es', treatment: 'tu' });
assert.deepEqual(personStyle(mia, 'es', { name: 'Klaus Barkhausen' }), { lang: 'en', treatment: 'en' });
assert.deepEqual(personStyle('Rosario Rosario, Santa Fe, AR', 'es', { name: 'Klaus Barkhausen' }), { lang: 'es', treatment: 'vos' }); // unchanged where Spanish already applies
console.log('test-search-city ok');
