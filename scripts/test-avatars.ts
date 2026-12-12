import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { genderOf, assignAvatars, AVATAR_COUNT, avatarFile, fallbackAvatar, type Gender } from '../src/lib/avatars';
for (const n of ['Alejandro De Castro', 'Agustín Casal', 'Fernando Villares', 'Ezequiel Sánchez', 'José Daniele', 'Leandro Castello', 'Luca Rossi', 'Dr. Juan Pérez', 'Nicolás Ruiz', 'Bautista Gómez']) assert.equal(genderOf(n), 'm', n);
for (const n of ['María Pérez', 'Ana Gómez', 'Lucía Fernández', 'Carolina Rossi', 'Belén Ruiz', 'Dra. Mercedes Paz', 'Marina Costa']) assert.equal(genderOf(n), 'f', n);
for (const n of ['Equipo de Nodolab', 'Universidad Nacional', '', 'X']) assert.equal(genderOf(n), 'n', n);
// every declared file exists
for (const g of ['f', 'm', 'n'] as Gender[]) for (let i = 1; i <= AVATAR_COUNT[g]; i++) assert.ok(existsSync(`public${avatarFile(g, i)}`), avatarFile(g, i));
// no repeats within a list while the pool lasts; reserved is skipped
const people = Array.from({ length: 10 }, (_, i) => ({ id: `id${i}`, name: 'Juan Pérez' }));
const a = assignAvatars(people, [avatarFile('m', 1)]); const vals = Object.values(a);
assert.equal(new Set(vals).size, 10); assert.ok(!vals.includes(avatarFile('m', 1))); assert.ok(vals.every(v => v.includes('/m-')));
assert.match(fallbackAvatar('x', 'María Pérez'), /\/f-\d\d\.webp$/);
console.log('test-avatars ok');
