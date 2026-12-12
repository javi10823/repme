import assert from 'node:assert/strict';
import { goalHash, homeKmOf, isRemoteFor, neutralizeGoal, regionOf, searchCityOf, searchPlaceOf, startStep, type GeoRecord } from '../src/lib/geo-steps';
import { messageStyle } from '../src/lib/style';
import { braveLang } from '../src/lib/discovery/brave';
import { cityIs } from '../src/lib/discovery/github';
import { foreignHost } from '../src/lib/semantic-gates';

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
console.log('test-search-city ok');
