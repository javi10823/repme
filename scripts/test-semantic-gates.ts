import assert from 'node:assert/strict';
import { cityEvidenceOk, foreignHost, identityOk, isRunDate, surname } from '../src/lib/semantic-gates';

const loc = (claim: string, url: string | null) => [{ kind: 'location', claim, url }];
assert.equal(foreignHost('https://www.urosario.edu.co/x', 'ar'), true);
assert.equal(foreignHost('https://ugr.edu.ar/x', 'ar'), false);
assert.equal(foreignHost('https://foo.com/x', 'ar'), false);
assert.equal(foreignHost('https://foo.co/x', null), false);
// city named in the claim; other-country page only when the claim names the country
assert.equal(cityEvidenceOk(loc('La página lo nombra junto a Rosario', 'https://www.urosario.edu.co/p'), 'Rosario', 'ar', ['Santa Fe', 'Argentina']), false);
assert.equal(cityEvidenceOk(loc('Trabaja en Rosario, Argentina', 'https://www.urosario.edu.co/p'), 'Rosario', 'ar', ['Argentina']), true);
assert.equal(cityEvidenceOk(loc('Vive en Rosario', 'https://estudio.com.ar/equipo'), 'Rosario', 'ar'), true);
assert.equal(cityEvidenceOk(loc('Vive en Córdoba', 'https://estudio.com.ar/equipo'), 'Rosario', 'ar'), false);
assert.equal(cityEvidenceOk([{ kind: 'identity', claim: 'Rosario', url: null }], 'Rosario', 'ar'), false);
// identity: surname in claim, title or url slug; person != organization
assert.equal(surname('María Pérez'), 'perez');
assert.equal(identityOk([{ kind: 'identity', claim: 'Directora', url: 'https://www.linkedin.com/in/maria-perez-123' }], 'María Pérez', 'Estudio'), true);
assert.equal(identityOk([{ kind: 'identity', claim: 'Pérez dirige el estudio', url: null }], 'María Pérez', 'Estudio'), true);
assert.equal(identityOk([{ kind: 'identity', claim: 'La cita como directora', url: 'https://diario.com/nota-123' }], 'María Pérez', 'Estudio'), false);
assert.equal(identityOk([{ kind: 'identity', claim: 'Funes Tech Hub presenta el espacio', url: 'https://funesth.com.ar/' }], 'Funes Tech Hub', 'Funes Tech Hub'), false);
assert.equal(identityOk([], 'Madonna', null), true); // one token cannot be checked
// run-date evidence is not recency
assert.equal(isRunDate('2026-12-12', '2026-12-12T02:00:00Z'), true);
assert.equal(isRunDate('2026-12-11', '2026-12-12T02:00:00Z'), false);
assert.equal(isRunDate(null, '2026-12-12'), false);
console.log('test-semantic-gates: 14 passed');
