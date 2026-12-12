import assert from 'node:assert/strict';
import { messageStyle } from '../src/lib/style';
// Regression: a Rosario search drafted in English because the geo label ends in "AR", not "Argentina", and the UI language was English.
assert.deepEqual(messageStyle('Rosario Rosario, Santa Fe, AR', 'en'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle('Montevideo, UY', 'en'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle('Bogotá, Cundinamarca, CO', 'en'), { lang: 'es', treatment: 'tu' });
assert.deepEqual(messageStyle('Rosario, Argentina', 'en'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle('Austin, Texas, US', 'es'), { lang: 'es', treatment: 'tu' }); // unknown country: UI language
assert.deepEqual(messageStyle('Austin, Texas, United States', 'es'), { lang: 'en', treatment: 'en' });
assert.deepEqual(messageStyle('London, UK', 'es'), { lang: 'en', treatment: 'en' });
console.log('test-message-style: ok');
