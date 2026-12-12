import assert from 'node:assert/strict';
import { messageStyle } from '../src/lib/style';
// Regression: a Rosario search drafted in English because the geo label ends in "AR", not "Argentina", and the UI language was English.
assert.deepEqual(messageStyle('Rosario Rosario, Santa Fe, AR', 'en'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle('Montevideo, UY', 'en'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle('Bogotá, Cundinamarca, CO', 'en'), { lang: 'es', treatment: 'tu' });
assert.deepEqual(messageStyle('Rosario, Argentina', 'en'), { lang: 'es', treatment: 'vos' });
assert.deepEqual(messageStyle('Austin, Texas, US', 'es'), { lang: 'en', treatment: 'en' }); // English-speaking search country (ISO code): English, whatever the UI language
assert.deepEqual(messageStyle('Tokyo, Tokyo, JP', 'es'), { lang: 'es', treatment: 'tu' }); // unknown country: UI language
assert.deepEqual(messageStyle('Austin, Texas, United States', 'es'), { lang: 'en', treatment: 'en' });
assert.deepEqual(messageStyle('London, UK', 'es'), { lang: 'en', treatment: 'en' });
console.log('test-message-style: ok');
import { checkDraft as _cd } from '../src/lib/style';
assert.ok(_cd('Café', 'Hola Ana,\n\nVi tu trabajo en procesos. Te ofrezco nuestros servicios de IA con un presupuesto a medida para tu equipo, seguro que te sirve y que nos podemos ver pronto para cerrar algo concreto esta semana.\n\nSaludos,\nJavi', 'email', 'es').includes('salesPitch'));
assert.ok(!_cd('Café', 'Hola Ana,\n\nTrabajás en automatización de procesos y yo en agentes de IA para los mismos clientes. Podríamos ver dónde se complementan nuestros proyectos, sin compromiso, en un café corto de media hora.\n\nSaludos,\nJavi', 'email', 'es').includes('salesPitch'));
import { humanSubject as _hs } from '../src/lib/style';
assert.equal(_hs('visión industrial y ot', []), 'Visión industrial y ot');
assert.equal(_hs('un café sobre IA y automatización en Rosario?', ['Rosario'], 'es'), '¿Un café sobre IA y automatización en Rosario?');
assert.equal(_hs('¿un café sobre agentes en Rosario?', ['Rosario'], 'es'), '¿Un café sobre agentes en Rosario?');
assert.equal(_hs('coffee about agents in rosario?', ['Rosario'], 'en'), 'Coffee about agents in Rosario?');
assert.equal(_hs('¿un café sobre agentes de ia en rosario?', ['rosario'], 'es'), '¿Un café sobre agentes de ia en Rosario?');
