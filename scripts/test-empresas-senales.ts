import assert from 'node:assert/strict';
import { atsBoards, atsJobs, atsUrl, esSistemas, gdeltNews, getOnBoardJobs, jobPostingsIn, reciente, signalPages } from '../src/lib/empresas/senales';
import { cambiosPara, validarRegulacion } from '../src/lib/empresas/regulacion';

let passed = 0; const failed: string[] = [];
const test = (n: string, f: () => void) => { try { f(); passed++; } catch (e) { failed.push(`${n}: ${(e as Error).message}`); } };
const HOY = new Date('2026-12-15T12:00:00Z');

test('esSistemas: IT titles yes, others no', () => {
  for (const t of ['Analista de Sistemas Sr', 'Desarrollador Full Stack', 'Soporte técnico IT', 'DevOps Engineer', 'Analista funcional SAP']) assert.ok(esSistemas(t), t);
  for (const t of ['Operario de planta', 'Vendedor / Ejecutivo comercial', 'Analista de Recursos Humanos', 'Administrativo contable']) assert.ok(!esSistemas(t), t);
});
test('jobPostingsIn: JSON-LD (plain, @graph, array), date and title kept; broken JSON ignored', () => {
  const html = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Analista de Sistemas","datePosted":"2026-11-20","url":"https://x.example/j/1","description":"texto largo que no se guarda"}</script>
  <script type="application/ld+json">{"@graph":[{"@type":"Organization","name":"X"},{"@type":["JobPosting"],"title":"Operario","datePosted":"2026-10-01"}]}</script>
  <script type="application/ld+json">[{"@type":"JobPosting","title":"Developer","datePosted":"no es fecha"}]</script>
  <script type="application/ld+json">{ roto </script>`;
  const r = jobPostingsIn(html, 'https://x.example/trabaja');
  assert.deepEqual(r.map(x => [x.titulo, x.fecha, x.sistemas]), [['Analista de Sistemas', '2026-11-20', true], ['Operario', '2026-10-01', false], ['Developer', null, true]]);
  assert.equal(r[1].url, 'https://x.example/trabaja'); assert.ok(!JSON.stringify(r).includes('texto largo'));
});
test('atsBoards: public boards linked from the site, deduplicated, junk tokens dropped', () => {
  const html = '<a href="https://boards.greenhouse.io/acme">g</a><a href="https://boards.greenhouse.io/acme">g2</a><a href="https://jobs.lever.co/acme-ar">l</a><a href="https://apply.workable.com/acme/">w</a><a href="https://jobs.ashbyhq.com/acme">a</a><a href="https://boards.greenhouse.io/embed/job_board?for=otra">e</a><a href="https://jobs.lever.co/api">x</a>';
  const b = atsBoards(html);
  assert.deepEqual(b.map(x => `${x.ats}:${x.token}`).sort(), ['ashby:acme', 'greenhouse:acme', 'greenhouse:otra', 'lever:acme-ar', 'workable:acme']);
  assert.equal(atsUrl({ ats: 'lever', token: 'acme-ar' }), 'https://api.lever.co/v0/postings/acme-ar?mode=json');
});
test('atsJobs: each ATS shape; non-https links dropped', () => {
  const g = atsJobs({ ats: 'greenhouse', token: 'a' }, { jobs: [{ title: 'Developer', updated_at: '2026-12-01T10:00:00Z', absolute_url: 'https://boards.greenhouse.io/a/jobs/1' }, { title: 'X', absolute_url: 'http://insegura' }] });
  assert.deepEqual(g.map(x => [x.titulo, x.fecha, x.sistemas]), [['Developer', '2026-12-01', true]]);
  const l = atsJobs({ ats: 'lever', token: 'a' }, [{ text: 'Operario', createdAt: Date.parse('2026-11-05T00:00:00Z'), hostedUrl: 'https://jobs.lever.co/a/1' }]);
  assert.deepEqual(l.map(x => [x.titulo, x.fecha, x.sistemas]), [['Operario', '2026-11-05', false]]);
  assert.deepEqual(atsJobs({ ats: 'ashby', token: 'a' }, null), []);
});
test('signalPages: same-site jobs/news pages only, no query or hash, capped', () => {
  const html = '<a href="/trabaja-con-nosotros?x=1#a">t</a><a href="https://www.x.example/novedades">n</a><a href="https://otro.example/empleo">o</a><a href="/contacto">c</a><a href="/blog">b</a>';
  assert.deepEqual(signalPages(html, 'https://x.example/', 2), ['https://x.example/trabaja-con-nosotros', 'https://www.x.example/novedades']);
});
test('getOnBoardJobs: only this company (same domain, or same full name of 4+ letters)', () => {
  const j = { data: [
    { id: '1', attributes: { title: 'Backend Developer', published_at: 1764547200, company: { data: { attributes: { name: 'Otra', web: 'https://www.acme.com.ar' } } } } },
    { id: '2', attributes: { title: 'Dev', published_at: 1764547200, company: { data: { attributes: { name: 'Acme', web: 'https://otra.example' } } } } },
    { id: '3', attributes: { title: 'Dev', company: { data: { attributes: { name: 'Acme Corp', web: 'https://zzz.example' } } } } }] };
  const r = getOnBoardJobs(j, { nombre: 'Acme', dominio: 'acme.com.ar' });
  assert.deepEqual(r.map(x => x.url), ['https://www.getonbrd.com/jobs/1', 'https://www.getonbrd.com/jobs/2']);
  assert.equal(r[0].fecha, '2025-12-01');
  assert.deepEqual(getOnBoardJobs(j, { nombre: 'Ac', dominio: null }), []);
});
test('gdeltNews: only titles that name the company in full; short brands give nothing', () => {
  const j = { articles: [{ url: 'https://d.example/a', title: 'Tanques Ficticios inaugura planta', seendate: '20261201T000000Z', domain: 'd.example' }, { url: 'https://d.example/b', title: 'Otra noticia' }, { url: 'http://x', title: 'Tanques Ficticios' }] };
  const r = gdeltNews(j, 'Tanques Ficticios'); assert.equal(r.length, 1); assert.equal(r[0].fecha, '2026-12-01');
  assert.deepEqual(gdeltNews(j, 'Tanq'), []);
});
test('reciente: undated is never recent; window and future dates', () => {
  const s = (fecha: string | null) => ({ tipo: 'empleo' as const, titulo: 't', fecha, url: 'https://x', fuente: 'f' });
  assert.ok(reciente(s('2026-11-20'), 90, HOY)); assert.ok(!reciente(s('2026-01-01'), 90, HOY)); assert.ok(!reciente(s(null), 90, HOY)); assert.ok(!reciente(s('2027-06-01'), 90, HOY));
});
test('regulación: invalid entries dropped; recent or about to apply, by industry; empty catalogue gives nothing', () => {
  const cat = [
    { rubros: ['industria'], titulo: 'Cambio A', fecha: '2026-09-01', fuente_url: 'https://www.argentina.gob.ar/a' },
    { rubros: ['industria'], titulo: 'Viejo', fecha: '2024-01-01', fuente_url: 'https://www.argentina.gob.ar/b' },
    { rubros: ['industria'], titulo: 'Por empezar', fecha: '2025-01-01', vigencia: '2027-02-01', fuente_url: 'https://www.argentina.gob.ar/c' },
    { rubros: ['salud'], titulo: 'Otro rubro', fecha: '2026-09-01', fuente_url: 'https://www.argentina.gob.ar/d' },
    { rubros: ['industria'], titulo: 'Sin https', fecha: '2026-09-01', fuente_url: 'http://x' },
    { rubros: ['inventado'], titulo: 'Rubro raro', fecha: '2026-09-01', fuente_url: 'https://x.example' },
    { rubros: ['industria'], titulo: 'Fecha 31/02', fecha: '2026-02-31', fuente_url: 'https://x.example' }];
  assert.equal(validarRegulacion(cat).length, 4);
  assert.deepEqual(cambiosPara(validarRegulacion(cat), ['industria', 'metalurgica'], HOY).map(x => x.titulo), ['Cambio A', 'Por empezar']);
  assert.deepEqual(cambiosPara([], ['industria'], HOY), []);
});

if (failed.length) { console.error(`FAIL ${failed.length}/${passed + failed.length}\n- ${failed.join('\n- ')}`); process.exit(1); }
console.log(`OK ${passed} tests`);
