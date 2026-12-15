// FICTIONAL DATA. Recorded OpenAI Responses for the development mode without OpenAI (REPME_DEV_FIXTURES=1, src/lib/dev-fixtures.ts).
// People, organizations and sites are invented ("Ficticia/Ficticio (dev N)", *.example domains); no real person or address.
// Shapes follow what the code reads: research = web_search_call sources + output_text; evaluation = BatchSchema (src/lib/ai.ts);
// adapt = DraftSchema (src/lib/draft.ts); cv_import = Cv (src/app/api/profile/import-cv/route.ts). Usage is always zero.

type Kind = 'research' | 'evaluation' | 'cv_import' | 'adapt' | 'other';
type Meta = { kind: Kind; label?: string | null };

const ZERO_USAGE = { input_tokens: 0, output_tokens: 0, total_tokens: 0, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } };
const MARK = 'FIXTURE_DATA ';

type FxPerson = { first: string; last: string; role: string; org: string; goal: number; email: boolean; hook: string };
/** Per pass: ring 1 = core topic (one with a published email, one with only a site), ring 2 = adjacent, ring 3 = community connector. */
const SETS: Record<string, FxPerson[]> = {
  ring1: [
    { first: 'Ana', last: 'Ficticia', role: 'Directora técnica', org: 'Estudio Ficticio Norte', goal: 88, email: true, hook: 'Dio una charla ficticia sobre automatización con agentes' },
    { first: 'Bruno', last: 'Ficticio', role: 'Consultor', org: 'Laboratorio Ejemplo', goal: 84, email: false, hook: 'Publicó un artículo ficticio sobre evaluación de modelos' },
  ],
  ring2: [{ first: 'Carla', last: 'Ficticia', role: 'Gerenta de producto', org: 'Cooperativa Ejemplo', goal: 70, email: true, hook: 'Coordina un proyecto ficticio que usa automatización' }],
  ring3: [{ first: 'Diego', last: 'Ficticio', role: 'Organizador de comunidad', org: 'Meetup Ejemplo', goal: 50, email: true, hook: 'Organiza encuentros ficticios del sector' }],
};

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const fullName = (p: FxPerson, n: number) => `${p.first} ${p.last} (dev ${n})`;
const site = (p: FxPerson, n: number) => `https://${slug(`${p.first}-${p.last}-${n}`)}.example/`;
const emailOf = (p: FxPerson, n: number) => `${slug(p.first)}@${slug(`${p.first}-${p.last}-${n}`)}.example`;
const hookUrl = (p: FxPerson, n: number) => `${site(p, n)}charlas/1`;

const cityOf = (input: string): string => {
  const m = input.match(/Ciudad objetivo: ([^\n.]+)/) ?? input.match(/"city":"([^"]+)"/);
  return (m?.[1] ?? 'la ciudad').trim();
};

/** Smallest suffix whose names are not already in the input (the run excludes people already shown), so every search brings new people. */
export function pickSuffix(people: FxPerson[], input: string): number {
  for (let n = 1; n < 10_000; n++) if (!people.some(p => input.includes(fullName(p, n)))) return n;
  return 10_000;
}

function research(meta: Meta, params: Record<string, unknown>) {
  const input = typeof params.input === 'string' ? params.input : '';
  const key = String(meta.label ?? 'ring1');
  const people = key.includes('enrich') ? [] : (SETS[key] ?? SETS.ring1);
  const n = pickSuffix(people, input);
  const city = cityOf(input);
  const sources = people.flatMap(p => [
    { url: site(p, n), title: `${fullName(p, n)} · sitio (ficticio)` },
    { url: hookUrl(p, n), title: `Charla de ${fullName(p, n)} (ficticia)` },
  ]);
  if (!sources.length) sources.push({ url: 'https://sin-resultados.example/', title: 'Sin resultados nuevos (ficticio)' });
  const data = people.map(p => ({ name: fullName(p, n), role: p.role, org: p.org, goal: p.goal, site: site(p, n), hook: p.hook, hookUrl: hookUrl(p, n), email: p.email ? emailOf(p, n) : null, city }));
  const text = [
    '[dev_fixture] Respuesta grabada: no se llamó a OpenAI ni se buscó en la web. Personas y sitios ficticios.',
    ...data.map(d => `- ${d.name}: ${d.role} en ${d.org}. Trabaja en ${d.city} (${d.site}). ${d.hook} (${d.hookUrl}). Canales: ${d.email ? `email ${d.email} publicado en ${d.site}` : `sitio ${d.site}`}.`),
    `${MARK}${JSON.stringify(data)}`,
  ].join('\n');
  return {
    id: 'resp_dev_fixture', status: 'completed', model: String(params.model ?? ''), usage: ZERO_USAGE, output_text: text,
    output: [
      { type: 'web_search_call', id: 'ws_dev_fixture', status: 'completed', action: { type: 'search', query: 'dev fixture', sources: sources.map(s => ({ type: 'url', ...s })) } },
      { type: 'message', id: 'msg_dev_fixture', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] },
    ],
  };
}

type Data = { name: string; role: string; org: string; goal: number; site: string; hook: string; hookUrl: string; email: string | null; city: string };

/** Evaluation: reads back the people of the research it is given and the real source ids of the catalog the server built. */
export function evaluationFor(input: string) {
  const research = input.split('<research untrusted="true">')[1] ?? '';
  const line = research.split('\n').find(l => l.startsWith(MARK));
  const data: Data[] = line ? JSON.parse(line.slice(MARK.length)) : [];
  const catRaw = input.match(/<source_catalog>\n([\s\S]*?)\n<\/source_catalog>/)?.[1];
  const catalog: { id: string; url: string }[] = catRaw ? JSON.parse(catRaw) : [];
  const idOf = (url: string) => catalog.find(s => s.url === url)?.id ?? 's0';
  const dim = (value: number) => ({ value, reason: 'Valor ficticio de desarrollo.' });
  return {
    candidates: data.map(d => {
      const s = idOf(d.site); const h = idOf(d.hookUrl); const first = d.name.split(' ')[0];
      const channels = d.email
        ? [{ kind: 'email' as const, value: d.email, url: null, source_id: s, attribution: 'Publicado en su sitio (dato ficticio)', confidence: 'high' as const }]
        : [{ kind: 'website' as const, value: d.site, url: d.site, source_id: s, attribution: 'Su sitio (dato ficticio)', confidence: 'medium' as const }];
      return {
        full_name: d.name, role: d.role, organization: d.org, profile_source_id: s, city_supported: true, place: null,
        contact_channels: channels, recommended_channel: channels[0].kind,
        evidence: [
          { id: 'e1', source_id: s, claim: `${d.name} es ${d.role} en ${d.org} (ficticio)`, date: null, relevance: 'Identidad', kind: 'identity' as const },
          { id: 'e2', source_id: s, claim: `Trabaja en ${d.city}`, date: null, relevance: 'Vínculo local', kind: 'location' as const },
          { id: 'e3', source_id: h, claim: d.hook, date: null, relevance: 'Motivo profesional', kind: 'professional_hook' as const },
        ],
        eligible: true, rejection_reason: null,
        dimensions: { goal: dim(d.goal), mutual: dim(80), evidence: dim(80), timing: { value: 50, reason: 'Sin contexto temporal específico.' }, feasibility: dim(75) },
        strategy: {
          key: 'shared_topic' as const, why_this_person: 'Persona ficticia de desarrollo.', value_we_offer: 'Valor ficticio.', value_for_user: 'Valor ficticio.',
          opening_angle: 'Ángulo ficticio.', uncertainty: 'Todo es ficticio.', desired_outcome: 'Probar la interfaz.', next_action: 'Revisar el borrador.',
          source_ids: [s, h], opening_evidence_id: 'e3', profile_basis: null, channel_reason: null,
        },
        subject: 'Prueba de desarrollo (ficticia)', greeting: `Hola ${first},`,
        paragraphs: [`[Borrador ficticio de desarrollo: no se llamó a OpenAI.] Vi tu charla: ${d.hook.toLowerCase()}.`, '¿Te sirve una charla corta la semana que viene?'],
      };
    }),
    summary: '[dev_fixture] Evaluación grabada: personas ficticias.',
  };
}

const DRAFT = { subject: 'Prueba de desarrollo (ficticia)', greeting: 'Hola,', paragraphs: ['[Borrador ficticio de desarrollo: no se llamó a OpenAI.]'] };
const CV = {
  display_name: 'Persona Ficticia (dev)', headline: 'Perfil ficticio de desarrollo', city: null, years_experience: null,
  bio: '[dev_fixture] CV no leído: respuesta grabada, no se llamó a OpenAI.', value_offer: null,
  specialties: [], skills: [], industries: [], experience: [], linkedin_url: null, github_url: null, portfolio_url: null, website: null,
};

/**
 * Buyer persona extraction (src/lib/persona/extract.ts), recorded: one `dato` quoting the first 60 characters of page s1 (so the
 * real validator keeps it), one owner claim if p1/d1 exist, one plain inference, and one invented number the validator must drop.
 */
export function personaFor(input: string) {
  const c = (valor: string, tipo: 'dato' | 'dueño' | 'inferencia', fuente_ids: string[], cita: string | null = null) => ({ valor, tipo, fuente_ids, cita, confianza: 'media' as const });
  const s1 = /<datos_no_confiables id="[^"]*" fuente="s1[^"]*">\n([\s\S]*?)\n<\/datos_no_confiables/.exec(input)?.[1] ?? '';
  const quote = s1.replace(/\s+/g, ' ').slice(0, 60).replace(/\s\S*$/, '');
  const owner = /fuente="p1/.test(input) ? 'p1' : /fuente="d1/.test(input) ? 'd1' : null;
  return {
    empresa: { rubro: quote.length >= 25 ? c('rubro ficticio (dev)', 'dato', ['s1'], quote) : null, pais: null, modelo: null, etapa: null, tamano: null, financiacion: [], eventos: [], busquedas: [] },
    decisor: { abre: owner ? c('rol ficticio (dev)', 'dueño', [owner]) : null, evalua: null, firma: null },
    dolores: [c('[dev_fixture] hipótesis ficticia de desarrollo', 'inferencia', [])],
    disparadores: [c('Creció 300 % en 2025', 'inferencia', [])],
    senales: [], objeciones: [], por_que_compro: [], vocabulario: [], anti_patrones: [], angulo: [],
  };
}

const parsedResponse =(model: unknown, value: unknown) => ({
  id: 'resp_dev_fixture', status: 'completed', model: String(model ?? ''), usage: ZERO_USAGE, output_text: JSON.stringify(value), output_parsed: value,
  output: [{ type: 'message', id: 'msg_dev_fixture', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: JSON.stringify(value), annotations: [] }] }],
});

/** Responses-like client that answers from the recordings above. Never touches the network. */
export function fixtureResponses(meta: Meta) {
  return {
    async create(params: Record<string, unknown>) {
      if (meta.kind === 'research') return research(meta, params);
      throw Object.assign(new Error(`dev fixture: no recorded create() response for kind ${meta.kind}`), { code: 'dev_fixture_missing' });
    },
    async parse(params: Record<string, unknown>) {
      const input = typeof params.input === 'string' ? params.input : '';
      if (meta.kind === 'evaluation') return parsedResponse(params.model, evaluationFor(input));
      if (meta.kind === 'adapt') return parsedResponse(params.model, DRAFT);
      if (meta.kind === 'cv_import') return parsedResponse(params.model, CV);
      if (meta.kind === 'other' && meta.label === 'persona:extract') return parsedResponse(params.model, personaFor(input));
      throw Object.assign(new Error(`dev fixture: no recorded parse() response for kind ${meta.kind}`), { code: 'dev_fixture_missing' });
    },
  };
}
