import assert from 'node:assert/strict';
import { deriveChannels } from '../src/components/repme/channelActions';
import { bouncedEmails, hasDirect, needsOffSiteAck, pointKey, sharedContactKeys, validatePoints, type ContactPoint } from '../src/lib/contact-points';
import { tierOf, type Scored } from '../src/lib/opportunity-score';
import { filterForPerson, readPages, type Fetcher } from '../src/lib/page-reader';

let passed = 0; const failed: string[] = [];
const test = async (n: string, f: () => void | Promise<void>) => { try { await f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const pt = (kind: string, value: string, confidence: 'high' | 'medium' | 'low' = 'high'): ContactPoint => ({ kind, value, url: null, label: value, source_id: 's1', source_url: 'https://x.example/p', attribution: 'a', provenance: 'web', confidence, sendable: kind === 'email' } as ContactPoint);

(async () => {
  await test('un email de confianza media no cuenta como directo; alta o WhatsApp sí; sin confianza (fila vieja) cuenta como alta', () => {
    assert.equal(hasDirect([pt('email', 'a@x.com', 'medium')]), false);
    assert.equal(hasDirect([pt('email', 'a@x.com', 'high')]), true);
    assert.equal(hasDirect([pt('whatsapp', '+5493415550100', 'medium')]), true);
    assert.equal(hasDirect([{ ...pt('email', 'a@x.com'), confidence: undefined } as unknown as ContactPoint]), true);
    assert.equal(hasDirect([pt('email', 'info@x.com', 'high')]), false); // shared mailbox: unchanged
  });
  await test('el email de confianza media queda detrás del WhatsApp en el ranking', () => {
    const s = (channels: ContactPoint[]) => ({ channels, manual: false }) as unknown as Scored;
    assert.equal(tierOf(s([pt('email', 'a@x.com', 'high')])), 0);
    assert.equal(tierOf(s([pt('email', 'a@x.com', 'medium'), pt('whatsapp', '+5493415550100')])), 1);
    assert.equal(tierOf(s([pt('email', 'a@x.com', 'medium')])), 2);
  });
  await test('el mismo email o número para dos personas distintas se marca; misma persona o buzón genérico no', () => {
    const k = sharedContactKeys([
      { name: 'Juan Pérez', channels: [pt('email', 'jp@gmail.com'), pt('email', 'info@org.com'), pt('whatsapp', '+5493415550100')] },
      { name: 'Ana Gómez', channels: [pt('email', 'JP@gmail.com'), pt('email', 'info@org.com'), pt('whatsapp', '+54 9 341 555 0100')] },
      { name: 'Juan Pablo Pérez', channels: [pt('email', 'jp@gmail.com')] },
    ]);
    assert.ok(k.has(pointKey(pt('email', 'jp@gmail.com')))); assert.ok(k.has(pointKey(pt('whatsapp', '+5493415550100'))));
    assert.ok(!k.has(pointKey(pt('email', 'info@org.com'))));
    const same = sharedContactKeys([{ name: 'Juan Pérez', channels: [pt('email', 'jp@x.com')] }, { name: 'Juan Pablo Pérez', channels: [pt('email', 'jp@x.com')] }]);
    assert.equal(same.size, 0);
  });
  const catalog = new Map([['s1', { id: 's1', url: 'https://x.example/p' }]]);
  const raw = [{ kind: 'email', value: 'ana@x.example', url: null, source_id: 's1', attribution: 'a', confidence: 'high' }, { kind: 'whatsapp', value: '+5493415550100', url: null, source_id: 's1', attribution: 'a', confidence: 'high' }];
  const text = 'ana@x.example +5493415550100';
  await test('lo compartido se descarta en la validación y lo rebotado baja a medio sin descartarse', () => {
    const why: string[] = [];
    const out = validatePoints(raw, catalog, { researchText: text, shared: new Set([pointKey(pt('email', 'ana@x.example'))]) }, why);
    assert.deepEqual(out.map(p => p.kind), ['whatsapp']); assert.ok(why.some(w => w.includes('shared')) && !why.join(' ').includes('@'));
    const b = validatePoints(raw, catalog, { researchText: text, bounced: new Set(['ana@x.example']) }, []);
    const em = b.find(p => p.kind === 'email')!; assert.equal(em.confidence, 'medium');
    const none = validatePoints(raw, catalog, { researchText: text, bounced: new Set(), shared: new Set() }, []);
    assert.equal(none.find(p => p.kind === 'email')!.confidence, 'high');
  });
  await test('bouncedEmails lee solo los canales marcados', () => {
    const s = bouncedEmails([{ contact_channels: [{ kind: 'email', value: 'A@X.com', bounced: true }, { kind: 'email', value: 'b@x.com' }, { kind: 'whatsapp', value: '+1', bounced: true }] }, { contact_channels: null }]);
    assert.deepEqual([...s], ['a@x.com']);
  });
  await test('el lector sigue leyendo cuando solo halló un gmail en una página ajena y se detiene con uno propio', async () => {
    const fetcher: Fetcher = async url => ({ ok: true, url, html: url.includes('equipo') ? '<a href="mailto:jmartinez@gmail.com">x</a>' : '<a href="mailto:juan@martinez.example">x</a>' } as never);
    const t = { key: 'k', name: 'Juan Martinez', profileUrl: 'https://martinez.example/', urls: ['https://org.example/equipo', 'https://martinez.example/contacto'] };
    const r = await readPages([t], fetcher, { budgetMs: 5000 });
    assert.ok((r.observed.get('k') ?? []).some(p => p.value === 'juan@martinez.example'));
    assert.equal(filterForPerson([], 'x').length, 0);
  });

  await test('needsOffSiteAck: solo email personal de confianza media que no vino del sitio propio', () => {
    assert.equal(needsOffSiteAck({ kind: 'email', value: 'a@gmail.com', confidence: 'medium' }), true);
    assert.equal(needsOffSiteAck({ kind: 'email', value: 'a@gmail.com', confidence: 'medium', own_site: true }), false);
    assert.equal(needsOffSiteAck({ kind: 'email', value: 'a@gmail.com', confidence: 'high' }), false);
    assert.equal(needsOffSiteAck({ kind: 'email', value: 'info@x.com', confidence: 'medium' }), false); // the generic-mailbox box already covers it
    assert.equal(needsOffSiteAck({ kind: 'whatsapp', value: '+5493415550100', confidence: 'medium' }), false);
  });
  await test('el sitio propio se conserva al derivar los canales de la tarjeta; y el validador lo marca', () => {
    const d = deriveChannels({ recommended_channel: 'email', contact_channels: [{ kind: 'email', value: 'ana@x.example', confidence: 'medium', own_site: true, sendable: true }] as never });
    assert.equal(d[0].own_site, true);
    const cat = new Map([['s1', { id: 's1', url: 'https://x.example/p' }]]);
    const own = validatePoints([{ kind: 'email', value: 'ana@x.example', url: null, source_id: 's1', attribution: 'a', confidence: 'high' }], cat, { researchText: 'ana@x.example' }, []);
    assert.equal(own[0].own_site, true);
    const off = validatePoints([{ kind: 'email', value: 'ana@gmail.com', url: null, source_id: 's1', attribution: 'a', confidence: 'high' }], cat, { researchText: 'ana@gmail.com' }, []);
    assert.equal(off[0].own_site, undefined); assert.equal(off[0].confidence, 'medium');
  });

  if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
  console.log(`OK ${passed} contact-trust tests`);
})();
