import 'server-only';
import { zodTextFormat } from 'openai/helpers/zod';
import { admin } from './supabase-server';
import { ApiError } from './env.server';
import { AI, BatchSchema, withBody, type Cand } from './ai';
import { callAI } from './usage';
import { log as obsLog } from './log';
import { initialsOf } from './name-tokens';
import { complementBrief, complementOk, parsePrefs, type AffinityPrefs } from './complement';
import type { Area } from './prompts';
import { modeSpec } from './modes';
import type { ObjectiveMode } from '@/types/ui';
import { draftForOpportunity, meetCtxOf, schedulingForRow } from './draft';
import { identityKey, type decide, type Source } from './opportunity-score';
import { ringOf } from './affinity';
import { messageStyle, msgChannelOf, polishDraft, signatureFor } from './style';
import { createFetcher } from './safe-fetch';
import { checkEmailDomain, verifyMailbox, BAD_MAILBOX } from './email-verify';
import { mailboxStateOf } from './contact-points';
import { bouncedEmails, hasDirect, isGenericEmail, pointKey, sharedContactKeys } from './contact-points';
import { readPages, type ReadTarget } from './page-reader';
import { collectSignals, httpJson, type Signal } from './signals';
import { safePhotoUrl } from './page-extract';
import { isMissingColumn } from './contact-refresh';
import type { ObservedPoint } from './contact-points';
import type { Locale } from '@/i18n/core';
import { normName, cleanName } from './norm';
import { enrichUrls, maxWebCallsFor, trimForPersist, wave2Plan, webSearchTool } from './run-plan';
import { isDevFixtures } from './dev-fixtures';
import { cityCenter, expandArea, weeklyCache } from './geo';
import { orgTeamSource } from './discovery/orgs';
import { newsSource } from './discovery/news';
import { openAlexSource } from './discovery/openalex';
import { braveSource } from './discovery/brave';
import { isRunDate } from './semantic-gates';
import { relatedTopics } from './related-topics';
import { bumpSourceStats, recordOutcomes, sourceAllowed } from './source-control';
import { extractNewsPeople } from './discovery/news-extract';
import { safeFetchText, safeFetchXml } from './safe-fetch';
import { githubSource, topicsOf } from './discovery/github';
import { reopens, runDiscovery, toSeeds, type SourceStats } from './discovery';
import { discoveryJson } from './discovery/fetch';
import { ZONE_TOKEN, goalHash, neutralizeGoal, homeKmOf, isAbroad, isRemoteFor, regionOf, schedulingFor, searchCityOf, searchPlaceOf, saturation, shouldEscalate, startStep, type GeoRecord, type Step } from './geo-steps';

/** Page reader limits per search (docs/PLAN-SCRAPING-CONTACTO.md §3): wall budget and pages, shared by every call in one search. */
const PAGE_BUDGET_MS = 8_000;
const PAGE_MAX = 10;
/** Engine B: the evaluation does not write drafts; this marker lets `decide` treat the person as having one until the real draft is written for the selected ones. */
const DRAFT_PENDING = '__draft_pending__';
/** A search must leave at least this many viable people (recommended + reserve + pending contact); below it the second wave runs. */
const MIN_CANDIDATES = 5;
/** Never start the reader when less than this is left before the run deadline (persisting the rows still needs time). */
const PAGE_DEADLINE_MARGIN_MS = 20_000;

type Profile = Record<string, unknown> & { user_id: string; display_name: string; bio: string; city: string; goal: string; website: string | null; contact_url: string | null; professional_identity: Record<string, unknown>; batch_size: number };

const setStage = (runId: string, userId: string, stage: string) =>
  admin().from('repme_runs').update({ stage }).eq('id', runId).eq('user_id', userId);

/** Real source catalog from the web_search tool (never from free text). */
function buildCatalog(resp: any): Source[] {
  const seen = new Map<string, Source>();
  const add = (url: unknown, title: unknown) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return;
    let u: string; try { const x = new URL(url); x.hash = ''; ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(p => x.searchParams.delete(p)); u = x.toString(); } catch { return; }
    if (!seen.has(u)) seen.set(u, { id: `s${seen.size + 1}`, url: u, title: typeof title === 'string' && title ? title : new URL(u).hostname });
    else if (typeof title === 'string' && title && seen.get(u)!.title === new URL(u).hostname) seen.get(u)!.title = title;
  };
  for (const item of resp.output ?? []) {
    if (item.type === 'web_search_call') for (const s of item.action?.sources ?? []) add(s.url, s.title);
    if (item.type === 'message') for (const part of item.content ?? []) for (const a of part.annotations ?? []) if (a.type === 'url_citation') add(a.url, a.title);
  }
  return [...seen.values()];
}

type Pass = { funnel?: { sources: number; returned: number; dropped_name: number; dropped_identity: number; kept: number }; catalog: Source[]; research: string; scored: ReturnType<typeof decide>; catMap: Map<string, Source>; inTok: number; outTok: number; tResearchMs: number; tEvalMs: number; label: string };

/** The search city is far from where the user lives (>100 km): an in-person coffee is unrealistic, so the message proposes a short video call. */
const virtualNote = (p: object) => isRemoteFor(p)
  ? `MODALIDAD: el usuario vive a ${homeKmOf(p)} km de esa ciudad (más de 15 km: un café presencial no es realista). NO propongas un café presencial: proponé una videollamada de 30 minutos. En emails el asunto es "¿Una videollamada sobre <tema concreto>?" (inglés: "Video call about <topic>?"); en el cuerpo, "una videollamada de 30 minutos". No menciones la ciudad del usuario ni escribas ningún link: el servidor agrega el enlace para agendar.\n`
  : '';
const msgStyleOf = (profile: Profile) => messageStyle(searchPlaceOf(profile), (((profile as any).run_language as Locale) ?? 'es') as 'es' | 'en');
const signatureOf = (profile: Profile) => signatureFor(profile as never);

const areaOf = (profile: Profile): Area | null => {
  const g = profile.geo as { name?: string; label?: string; radius_km?: number; nearby?: Area['nearby']; escalated?: boolean } | null | undefined;
  return g && g.name && g.nearby?.length ? { name: g.name, label: g.label ?? g.name, radius_km: g.radius_km ?? 0, nearby: g.nearby, ...(g.escalated ? { escalated: true } : {}) } : null;
};

/** One EMAIL_NAME_MISMATCH warning per person and run when the "rest of the name" rule drops an email (initials only, never the address). */
const nameDropLogger = (runId: string | null, userId: string, label: string) => {
  const seen = new Set<string>();
  return (name: string) => { const k = initialsOf(name); if (seen.has(`${label}:${k}`)) return; seen.add(`${label}:${k}`); obsLog('warn', 'run', 'EMAIL_NAME_MISMATCH', 'Email dropped: it carries the name plus another given name', { run_id: runId, user_id: userId, label, reason: 'name_remainder', key: k }); };
};

async function analyze(profile: Profile, provided: string[], deadline: AbortSignal, enrich: boolean, onStage: (s: string) => Promise<unknown>, blocked: Set<string>, exclude: string[] = [], ring: 1 | 2 | 3 = 1, runId: string | null = null, seen: Set<string> = new Set(), wide = false, seeds: { catalog: Source[]; text: string; cityUrls?: string[] } | null = null): Promise<Pass> {
  const label = seeds ? 'seeds' : wide ? 'wide' : `ring${ring}${enrich ? '+enrich' : ''}`;
  const pi = profile.professional_identity as Record<string, unknown>;
  const area = areaOf(profile);
  const nearbyBlock = area ? `<nearby_places radius_km="${area.radius_km}">\n${area.nearby.map(n => `${n.name}${n.admin1 ? ' (' + n.admin1 + ')' : ''}`).join('; ')}\n</nearby_places>\n` : '';
  const publicProfile = { name: profile.display_name, bio: profile.bio, city: profile.city, goal: profile.goal, website: profile.website, headline: pi.headline ?? null, specialties: pi.specialties ?? [], skills: pi.skills ?? [], industries: pi.industries ?? [], value_offer: pi.value_offer ?? null };
  const aff = parsePrefs((profile as any).affinity_prefs);
  // Complementary pass: 'complementary' = rings 1-2, 'both' = ring 2 only (ring 1 and 3 stay as they are). Never for seeds/wide (their own prompts).
  const compPass = !seeds && !wide && ((aff.mode === 'complementary' && ring <= 2) || (aff.mode === 'both' && ring === 2));
  const related = compPass ? [] : relatedTopics(`${profile.goal ?? ''} ${((pi as { specialties?: string[] }).specialties ?? []).join(' ')}`); // same-field vocabulary widens the pool
  const input = `<user_profile_data>\n${JSON.stringify(publicProfile)}\n</user_profile_data>\n` + nearbyBlock +
    (provided.length ? `<provided_profile_urls untrusted="true">\n${provided.join('\n')}\n</provided_profile_urls>\nInvestigá estos perfiles públicos con la herramienta de búsqueda.${enrich ? ' Para cada uno, buscá especialmente su página de contacto, sitio personal o de empresa para encontrar un email o WhatsApp profesional publicado, con la URL exacta de la fuente.' : ''}\n` : '') +
    `Ciudad objetivo: ${searchCityOf(profile)}. Objetivo: ${profile.goal}${compPass ? `\n${complementBrief(aff, (((profile as any).run_language as Locale) ?? 'es') === 'en' ? 'en' : 'es')}` : ''}${related.length ? `\nVocabulario del mismo campo (también cuenta como el mismo tema; buscá a quienes trabajan en cualquiera de estos temas, sin alejarte del campo): ${related.join(', ')}.` : ''}\nExclusiones: ${exclude.length ? 'no incluyas a estas personas ya evaluadas: ' + exclude.join(', ') + '. Mantené la afinidad temática con el objetivo; a igual afinidad, preferí quienes tengan canal publicado.' : 'ninguna.'}`;
  let research: any; const tR0 = Date.now();
  if (seeds) research = { output_text: seeds.text, output: [], usage: {} }; // seeds: facts from open APIs, no web search to pay for
  else try {
    research = await callAI({ kind: 'research', userId: profile.user_id, runId, label }, {
      model: AI.model, instructions: wide ? modeOf(profile).prompts.researchWide(area, ((profile as any).run_language as Locale) ?? 'es') : modeOf(profile).prompts.research(ring, area, ((profile as any).run_language as Locale) ?? 'es', compPass ? aff : null), input,
      reasoning: { effort: 'low' }, tools: [webSearchTool(ring, enrich, provided.length > 0)], tool_choice: 'required', // 'none' was tried 2026-12-12 and reverted: it halves the web searches (docs/MOTOR-LOG.md)
      max_tool_calls: wide ? AI.wideWebCalls : maxWebCallsFor(ring, enrich), include: ['web_search_call.action.sources'], store: false,
      max_output_tokens: wide ? AI.wideResearchMaxTokens : AI.researchMaxTokens,
    }, { signal: AbortSignal.any([deadline, AbortSignal.timeout(AI.researchTimeoutMs)]) });
  } catch { throw new ApiError(502, 'RESEARCH_FAILED', 'Research call failed or timed out'); }
  const tResearchMs = Date.now() - tR0;
  const catalog = seeds ? seeds.catalog : buildCatalog(research);
  const ranWeb = seeds ? true : (research.output ?? []).some((o: any) => o.type === 'web_search_call');
  let inTok = research.usage?.input_tokens ?? 0, outTok = research.usage?.output_tokens ?? 0;
  if (!ranWeb || !catalog.length) throw new ApiError(502, 'NO_WEB_SOURCES', 'Web search returned no sources');
  await onStage('evaluation');

  const evalInput = `<user_profile_data>\n${JSON.stringify(publicProfile)}\n</user_profile_data>\n` + nearbyBlock +
    `<source_catalog>\n${JSON.stringify(catalog.map(s => ({ id: s.id, title: s.title, url: s.url })))}\n</source_catalog>\n` +
    `<research untrusted="true">\n${research.output_text}\n</research>\n` +
    virtualNote(profile) +
    `contact_url aportada: ${profile.contact_url ?? 'ninguna'}. Máximo ${seeds ? 4 : wide ? AI.wideCandidates : 3} candidatos.` +
    (wide ? ' NO redactes correo: subject, greeting y paragraphs siempre null (el borrador se escribe después solo para los elegidos). Cada razón y cada campo de strategy, en UNA frase corta.' : '');
  let parsed; const tE0 = Date.now();
  try {
    parsed = await callAI({ kind: 'evaluation', userId: profile.user_id, runId, label }, {
      model: AI.model, instructions: modeOf(profile).prompts.evaluate(area, ((profile as any).run_language as Locale) ?? 'es', msgStyleOf(profile), parsePrefs((profile as any).affinity_prefs)), input: evalInput, reasoning: { effort: 'none' }, store: false,
      max_output_tokens: wide ? AI.wideDecisionMaxTokens : AI.decisionMaxTokens, text: { format: zodTextFormat(BatchSchema, 'batch') },
    }, { parse: true, signal: AbortSignal.any([deadline, AbortSignal.timeout(AI.decisionTimeoutMs)]) });
  } catch { throw new ApiError(502, 'EVALUATION_FAILED', 'Evaluation call failed or timed out'); }
  const tEvalMs = Date.now() - tE0;
  inTok += parsed.usage?.input_tokens ?? 0; outTok += parsed.usage?.output_tokens ?? 0;
  const batch = parsed.output_parsed as import('./ai').Batch | null;
  if (!batch || parsed.status === 'incomplete') throw new ApiError(502, 'EVALUATION_INVALID', 'Evaluation output was incomplete');
  await onStage('strategy');
  const catMap = new Map(catalog.map(s => [s.id, s]));
  const ex = new Set([...exclude, String(profile.display_name ?? '')].filter(Boolean).map(normName)); // never propose the user themself
  // The model can ignore "exclude these people": enforce it in code so every search surfaces new people.
  const funnel = { sources: catalog.length, returned: batch.candidates.length, dropped_name: 0, dropped_identity: 0, kept: 0 };
  const cands: Cand[] = (() => { const seenN = new Set<string>(); return batch.candidates.map(withBody).map(c => (wide && !c.body ? { ...c, body: DRAFT_PENDING } : c)).filter(c => { const n = normName(c.full_name); if (ex.has(n) || seenN.has(n) || seen.has(`name:${n}`) || (!seeds && seen.has(`recent:${n}`))) { funnel.dropped_name++; return false; } if (seen.has(identityKey(c, catMap))) { funnel.dropped_identity++; return false; } /* same person already proposed under another spelling */ seenN.add(n); return true; }); })().slice(0, seeds ? 4 : wide ? AI.wideCandidates : AI.maxResearchCandidates); // seeds ask for 4: keep them all (the 4th used to be paid for and thrown away)
  // Seeds: our adapter already verified, in code, that the GitHub profile itself declares this city (cityIs). The model tends to call a self-declared location "not documented",
  // which threw out people who passed every other threshold; so a location evidence that cites one of those verified profiles counts as the city link.
  if (seeds?.cityUrls?.length) { const ok = new Set(seeds.cityUrls); for (const c of cands) if (!c.city_supported && c.evidence.some(e => e.kind === 'location' && ok.has(catMap.get(e.source_id)?.url ?? ''))) c.city_supported = true; }
  funnel.kept = cands.length;
  return { catalog, research: String(research.output_text ?? ''), scored: modeOf(profile).scoring.decide(cands, catMap, blocked, Number(profile.batch_size) || 2, area, { researchText: String(research.output_text ?? ''), affinity: parsePrefs((profile as any).affinity_prefs), remote: isAbroad(profile), onNameDrop: c => nameDropLogger(runId, String(profile.user_id), 'model')(c.full_name), bounced: new Set([...seen].filter(k => k.startsWith('bounced:')).map(k => k.slice(8))) }), catMap, inTok, outTok, tResearchMs, tEvalMs, label, funnel };
}

/** The spec of the mode this profile runs in (today always Networking; docs/PLAN-LEADS.md). */
const modeOf = (profile: unknown) => modeSpec(((profile as { mode?: string } | null)?.mode as ObjectiveMode | undefined) ?? 'networking');

export async function executeRun(opts: { runId: string; profile: Profile; provided: string[]; engine?: 'A' | 'B'; discovery?: 'off' | 'shadow' | 'on' }) {
  const { runId, profile, provided } = opts;
  const engineB = (opts.engine ?? (process.env.REPME_ENGINE === 'B' ? 'B' : 'A')) === 'B';
  const uid = profile.user_id;
  const runStart = Date.now();
  /** Development mode without OpenAI: recorded fictional answers; every row this run writes is marked (src/lib/dev-fixtures.ts). */
  const fx = isDevFixtures();
  const deadline = AbortSignal.timeout(AI.runDeadlineMs);
  let inTok = 0, outTok = 0;
  const fail = async (code: string, status: 'failed' | 'partial' = 'failed') => {
    await admin().from('repme_runs').update({ status, error_code: code, finished_at: new Date().toISOString(), input_tokens: inTok, output_tokens: outTok }).eq('id', runId).eq('user_id', uid);
    obsLog(status === 'failed' ? 'error' : 'warn', 'run', status === 'failed' ? 'RUN_FAILED' : 'RUN_PARTIAL', `Search ended ${status}`, { run_id: runId, user_id: uid, error_code: code, status, elapsed_ms: Date.now() - runStart });
  };
  const stage = async (st: string) => { await setStage(runId, uid, st); };
  const dropLog = (label: string) => nameDropLogger(runId, uid, label);
  // A pass that throws used to vanish: the run still ended 'completed'. Now each lost pass leaves a trace (code only, no user data).
  const lostPass = (r: PromiseSettledResult<unknown>, label: string) => { if (r.status === 'rejected') obsLog('warn', 'run', 'PASS_FAILED', `Search pass dropped: ${label}`, { run_id: runId, user_id: uid, label, error_code: (r.reason as { code?: string } | null)?.code ?? 'UNKNOWN' }); };
  try {
    const { data: dnc } = await admin().from('repme_opportunities').select('identity_key,full_name').eq('user_id', uid).eq('status', 'do_not_contact');
    const blocked = new Set((dnc ?? []).map(r => r.identity_key as string));
    // Soft list of bounced emails (last 90 days): they stay but drop to medium confidence. Open rows: their emails/numbers cannot be reused by another person of this run.
    const { data: bouncedRows } = await admin().from('repme_opportunities').select('contact_channels').eq('user_id', uid).contains('contact_channels', [{ bounced: true }]).gte('created_at', new Date(Date.now() - 90 * 86400_000).toISOString()).limit(300);
    const bouncedSet = bouncedEmails(bouncedRows ?? []);
    const { data: openRows } = await admin().from('repme_opportunities').select('full_name,contact_channels').eq('user_id', uid).in('decision', ['selected', 'reserve', 'pending_contact']).in('status', ['candidate', 'approved']).order('created_at', { ascending: false }).limit(500);
    const openGroups = (openRows ?? []).map(r => ({ name: String(r.full_name ?? ''), channels: ((r.contact_channels ?? []) as { kind: string; value: string }[]).filter(c => c && c.kind) }));

    // Every search should surface NEW people: exclude everyone already shown (selected/reserve) plus people evaluated and discarded or left pending in the last 7 days.
    // A rejection caused only by the identity gate is not excluded: that gate used to misfire on good candidates.
    const since = new Date(Date.now() - 7 * 86400_000).toISOString();
    const { data: hist } = await admin().from('repme_opportunities').select('identity_key,full_name').eq('user_id', uid).in('decision', ['selected', 'reserve', 'pending_contact']).order('created_at', { ascending: false }).limit(2000);
    const seen = new Set((hist ?? []).map(r => String(r.identity_key ?? '')).filter(k => k.includes('/') || k.includes('.'))); // URL-based keys
    // Every person already shown or marked do-not-contact is also excluded BY NAME, with no cap: the prompt only lists the latest 140, but the code check must cover the whole history (docs/audit MOTOR 2026-12-16).
    for (const r of [...(hist ?? []), ...(dnc ?? [])]) if (r.full_name) seen.add(`name:${normName(String(r.full_name))}`);
    const [{ data: prev }, { data: recent }] = await Promise.all([
      admin().from('repme_opportunities').select('full_name').eq('user_id', uid).in('decision', ['selected', 'reserve']).order('created_at', { ascending: false }).limit(150),
      admin().from('repme_opportunities').select('full_name,decision,reason_params,created_at,evidence').eq('user_id', uid).in('decision', ['rejected', 'pending_contact']).gte('created_at', since).order('created_at', { ascending: false }).limit(200),
    ]);
    const seenRecent = (recent ?? []).filter(r => !(r.decision === 'rejected' && (r.reason_params as { gate?: string } | null)?.gate === 'identity')).map(r => String(r.full_name));
    for (const r of recent ?? []) if (!(r.decision === 'rejected' && (r.reason_params as { gate?: string } | null)?.gate === 'identity')) seen.add(`recent:${normName(String(r.full_name))}`); // recently evaluated people (code-level, whole window)
    for (const e of bouncedSet) seen.add(`bounced:${e}`); // carried to analyze() through the same set (soft list: see validatePoints)
    // Recently rejected (not by identity) people may come back from a discovery source with NEW verified evidence (docs/MOTOR-LOG.md, owner decision): name -> URLs already cited.
    const reopen = new Map<string, Set<string>>();
    for (const r of recent ?? []) {
      if (r.decision !== 'rejected' || (r.reason_params as { gate?: string } | null)?.gate === 'identity' || Date.now() - new Date(String(r.created_at)).getTime() < 3600_000) continue;
      const urls = new Set(((r.evidence ?? []) as { source?: { url?: string } | null }[]).map(e => e.source?.url ?? '').filter(Boolean));
      reopen.set(normName(String(r.full_name)), new Set([...(reopen.get(normName(String(r.full_name))) ?? []), ...urls]));
    }
    const prior = [...new Set([...(prev ?? []).map(r => String(r.full_name)).slice(0, 120), ...seenRecent.slice(0, 30)])].slice(0, 140);
    const batch = Math.min(Number(profile.batch_size) || 2, 5);
    // Geographic escalation (docs/PLAN-DESCUBRIMIENTO.md §B): when the close zone is exhausted for this city+goal, start wider. `wp` is the profile the research model sees:
    // same person, but with the wider zone list and the goal stripped of place names (the zone decides WHERE; the goal only says WHO). The saved profile is untouched.
    const cityName = searchCityOf(profile).split(',')[0].trim();
    const homeName = String(profile.city ?? '').split(',')[0].trim(); const homeExtra = homeName && homeName !== cityName ? [homeName] : []; // the home city in the goal must not contradict another search city
    const affP = parsePrefs((profile as any).affinity_prefs);
    const gHash = goalHash(String(profile.goal ?? '') + (affP.mode === 'same' ? '' : ` #aff:${affP.mode}:${[...affP.topics].sort().join(',')}`));
    let step: Step = 0; let wp: Profile = profile;
    const widenTo = async (to: Step): Promise<boolean> => {
      const z = await expandArea(searchCityOf(profile), to, areaOf(profile)).catch(() => null);
      if (!z || z.nearby.length <= (areaOf(wp)?.nearby.length ?? 0)) return false;
      const g = neutralizeGoal(String(profile.goal ?? ''), cityName, [...z.nearby.map(n => n.name), ...homeExtra]);
      wp = { ...profile, goal: g.text, city: `localidades cercanas a ${cityName} (zona ampliada)`, search_city: null, geo: { ...z, escalated: true } } as Profile; step = to; return true;
    };
    if (!fx && provided.length === 0) {
      try {
        const { data: past } = await admin().from('repme_runs').select('strategy_snapshot,started_at').eq('user_id', uid).eq('status', 'completed').order('started_at', { ascending: false }).limit(9);
        const recs: GeoRecord[] = (past ?? []).map(r => (r.strategy_snapshot as { geo?: GeoRecord } | null)?.geo).filter((g): g is GeoRecord => !!g && typeof g.step === 'number');
        const want = startStep(recs, cityName, String(profile.goal ?? '') + (affP.mode === 'same' ? '' : ` #aff:${affP.mode}:${[...affP.topics].sort().join(',')}`));
        for (let t = 1; t <= want; t++) if (!(await widenTo(t as Step))) break;
      } catch { /* history unreadable: start close, as before */ }
    }
    // Discovery from open APIs (GitHub, plan §C2), concurrent with the web research and free. 'shadow' (default) measures what it would add but changes nothing for the user;
    // 'on' (owner tests, or REPME_DISCOVERY=on) evaluates the leads as seeds. Never fails the search.
    const discMode = opts.discovery ?? ((['off', 'shadow', 'on'] as string[]).includes(String(process.env.REPME_DISCOVERY)) ? (process.env.REPME_DISCOVERY as 'off' | 'shadow' | 'on') : 'shadow');
    type DiscOut = { leads: Awaited<ReturnType<typeof runDiscovery>>['leads']; stats: SourceStats[] };
    let discP: Promise<DiscOut | null> | null = null;
    const discBy = new Map<string, string[]>(); // normName -> discovery sources that proposed that person (for per-source outcomes)
    if (!fx && provided.length === 0 && discMode !== 'off' && cityName) {
      const pi0 = (profile.professional_identity ?? {}) as Record<string, unknown>;
      const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
      const topics = topicsOf({ specialties: strs(pi0.specialties), skills: strs(pi0.skills), headline: typeof pi0.headline === 'string' ? pi0.headline : null, goal: neutralizeGoal(String(profile.goal ?? ''), cityName, homeExtra).text.split(ZONE_TOKEN).join(' ') }, 3);
      const center = await cityCenter(searchCityOf(profile)).catch(() => null);
      const pageFn = createFetcher();
      const newsRobots = new Map<string, string | null>(); // robots cache shared by the feed fetches of this run
      const goalText = neutralizeGoal(String(profile.goal ?? ''), cityName, homeExtra).text.split(ZONE_TOKEN).join(' ');
      const pageAdapter = async (u: string, sg?: AbortSignal) => { const r = await pageFn(u, sg); return r.ok ? { ok: true as const, html: r.html, url: r.url } : { ok: false as const }; };
      const newsFeed = newsSource({
        text: async (u, sg) => { const r = u.endsWith('/robots.txt') ? await safeFetchText(u, { signal: sg }) : await safeFetchXml(u, { signal: sg, robots: newsRobots }); return r.ok ? r.html : null; },
        extract: discMode === 'on' ? items => extractNewsPeople(items, { userId: profile.user_id, runId, goal: goalText, signal: deadline }) : undefined,
      });
      const allowed = new Map<string, boolean>(); for (const id of ['github', 'openalex', 'news_local', 'brave', 'overpass']) allowed.set(id, (await sourceAllowed(id)).ok); // Admin → Fuentes: off / monthly cap
      const picked = [['github', githubSource()] as const, ['openalex', openAlexSource()] as const, ['news_local', newsFeed] as const, ...(discMode === 'on' && process.env.BRAVE_API_KEY && allowed.get('brave') ? [['brave', braveSource(pageAdapter)] as const] : []), ['overpass', orgTeamSource(pageAdapter)] as const].filter(([id]) => allowed.get(id) !== false).map(([, s]) => s);
      if (topics.length) discP = runDiscovery(picked, { city: cityName, country: null, region: regionOf((profile.geo as { label?: string } | null)?.label).tokens, center: center ?? undefined, radiusKm: Math.min(Math.max(Number((profile as { search_radius_km?: number }).search_radius_km) || 15, 10), 50), topics, excludeNames: new Set([...prior, String(profile.display_name ?? '')].filter(Boolean).map(normName)), excludeKeys: seen, reopen, now: Date.now() }, discoveryJson(), { signal: deadline, budgetMs: 14_000, maxRequests: 40, cache: weeklyCache }).catch(() => null);
    }
    const esc: { from: { sat: number; returned: number; dropped: number } | null } = { from: null };
    const w1: { sat: number | null; nv: number | null } = { sat: null, nv: null };
    const elapsed = () => Date.now() - runStart;
    type Item = ReturnType<typeof decide>[number] & { catMap: Map<string, Source>; viaProvided: boolean; research: string; observed?: ObservedPoint[]; pagesRead?: boolean; pagesOk?: boolean; photo?: string | null; signals?: Signal[]; draft?: { subject: string | null; body: string } };
    let items: Item[] = []; const catalogs: Source[] = []; let excerpt = '';
    const ingest = (p: Pass, viaProvided: boolean) => { for (const x of p.scored) items.push({ ...x, catMap: p.catMap, viaProvided, research: p.research }); catalogs.push(...p.catalog); inTok += p.inTok; outTok += p.outTok; };
    // Merge every pass: one row per person (best decision wins), then re-rank globally by affinity ring and score.
    const order: Record<string, number> = { reserve: 0, pending_contact: 1, rejected: 2 };
    const merge = () => {
      const byName = new Map<string, Item>();
      for (const it of items) {
        const k = normName(it.c.full_name); const cur = byName.get(k);
        const val = (x: Item) => (x.decision === 'selected' ? 0 : order[x.decision]);
        if (!cur || val(it) < val(cur) || (val(it) === val(cur) && it.base > cur.base)) byName.set(k, it);
      }
      items = [...byName.values()].map(x => ({ ...x, decision: x.decision === 'selected' ? 'reserve' : x.decision }) as Item);
      modeOf(profile).scoring.rank(items, batch);
    };
    const nSel = () => items.filter(x => x.decision === 'selected').length;
    /** Recommended people who have a published email/WhatsApp (not just a profile, site or form). */
    const nViable = () => items.filter(x => x.decision !== 'rejected').length;
    const nReal = () => items.filter(x => x.decision === 'selected' && x.direct).length;
    /** Last resort, only when nothing is recommendable: the closest near-miss (one threshold missed by <=5 points) is shown, clearly labelled. */
    const bestEffort = () => {
      if (nSel() > 0) return;
      const nm = items.filter(x => x.near_miss && x.decision === 'rejected')
        .sort((a, b) => (ringOf(a.c.dimensions.goal.value) ?? 9) - (ringOf(b.c.dimensions.goal.value) ?? 9) || b.base - a.base)[0];
      if (nm) { nm.decision = 'selected'; nm.reason = `Medium affinity (best effort): ${nm.reason}`; nm.reason_code = 'best_effort'; nm.reason_params = { ...(nm.reason_params ?? {}), base: nm.base }; }
    };

    const timings: ({ label: string; research_ms: number; eval_ms: number; at_ms: number; funnel?: Pass['funnel'] } & Partial<Record<'read_ms' | 'pages' | 'pages_ok' | 'found' | 'people' | 'blocked', number>>)[] = [];
    const log = (p: Pass) => { timings.push({ label: p.label, research_ms: p.tResearchMs, eval_ms: p.tEvalMs, at_ms: elapsed(), funnel: p.funnel }); console.log(`[run ${runId.slice(0, 8)}] ${p.label} research=${p.tResearchMs}ms eval=${p.tEvalMs}ms done@${elapsed()}ms funnel=${JSON.stringify(p.funnel ?? {})}`); };
    const take = (p: Pass, viaProvided: boolean) => { log(p); ingest(p, viaProvided); };

    // Page reader: reads the public pages of each person (own site, org contact/team page) to find the channel THEY published.
    // Deterministic, no tokens; observed points go through validateObserved and the person is re-decided. Never fails the search.
    let area = areaOf(wp);
    const fetcher = createFetcher();
    let pageMsUsed = 0, pagesUsed = 0;
    const homes = new Map<string, string>(); // identity key -> the lead's own site (GitHub "blog" field), for the page reader: the only source of contact
    const urlsOf = (x: Item) => [
      ...x.c.evidence.map(e => x.catMap.get(e.source_id)?.url),
      homes.get(x.key),
      ...x.channels.filter(ch => ch.kind === 'website' || ch.kind === 'contact_form' || ch.kind === 'other' || ch.kind === 'profile').flatMap(ch => [ch.url, ch.source_url]),
    ].filter((u): u is string => !!u);
    const enrichFromPages = async () => {
      if (fx) return; // fictional *.example sites: nothing to read, and no network in the development mode
      const budget = Math.min(PAGE_BUDGET_MS - pageMsUsed, AI.runDeadlineMs - elapsed() - PAGE_DEADLINE_MARGIN_MS);
      if (budget < 1_000 || pagesUsed >= PAGE_MAX || deadline.aborted) return;
      const prio: Record<string, number> = { selected: 0, pending_contact: 1, reserve: 2 };
      const cands = items.filter(x => x.decision !== 'rejected' && !x.direct && !x.pagesRead && x.c.profile_source_id && x.gates.find(g => g.key === 'identity')?.passed)
        .sort((a, b) => prio[a.decision] - prio[b.decision] || b.base - a.base);
      if (!cands.length) return;
      const targets: ReadTarget[] = cands.map(x => ({ key: normName(x.c.full_name), name: x.c.full_name, profileUrl: x.catMap.get(x.c.profile_source_id as string)?.url ?? null, urls: urlsOf(x), ...(homes.get(x.key) ? { declared: [homes.get(x.key)!] } : {}) }));
      try {
        const { observed, photos, stats, okKeys } = await readPages(targets, fetcher, { budgetMs: budget, maxPages: PAGE_MAX - pagesUsed, signal: deadline, onNameDrop: dropLog('page') });
        pageMsUsed += stats.ms; pagesUsed += stats.pages;
        const readKeys = new Set(targets.map(t => t.key));
        items = items.map(x => {
          const k = normName(x.c.full_name);
          if (!readKeys.has(k)) return x;
          const obs = observed.get(k);
          const photo = safePhotoUrl(photos.get(k)) ?? x.photo ?? null; // link only, from the person's own page; revalidated here
          const pagesOk = !!x.pagesOk || okKeys.has(k);
          if (!obs?.length) return { ...x, pagesRead: true, pagesOk, photo };
          const [s] = modeOf(profile).scoring.decide([x.c], x.catMap, blocked, batch, area, { researchText: x.research, observed: () => obs, affinity: affP, remote: isAbroad(profile), onNameDrop: c => dropLog('model')(c.full_name), bounced: bouncedSet });
          return { ...s, catMap: x.catMap, viaProvided: x.viaProvided, research: x.research, observed: obs, pagesRead: true, pagesOk, photo } as Item;
        });
        merge();
        timings.push({ label: 'page_reader', research_ms: 0, eval_ms: 0, read_ms: stats.ms, pages: stats.pages, pages_ok: stats.ok, blocked: stats.blocked, found: stats.found, people: stats.people, at_ms: elapsed() });
        console.log(`[run ${runId.slice(0, 8)}] page_reader people=${stats.people} pages=${stats.pages} ok=${stats.ok} blocked=${stats.blocked} found=${stats.found} ${stats.ms}ms done@${elapsed()}ms`);
        obsLog('info', 'run', 'PAGE_READER', 'Page reader finished', { run_id: runId, user_id: uid, people: stats.people, count: stats.pages, ok: stats.ok, failed: stats.failed + stats.blocked, duration_ms: stats.ms, truncated: stats.truncated_budget });
      } catch {
        obsLog('warn', 'run', 'PAGE_READER_FAILED', 'Page reader failed; search continues without it', { run_id: runId, user_id: uid });
      }
    };

    // Same email/number for two DIFFERENT people (this run or open rows): neither keeps it. Re-decides only the affected people; never touches stored rows.
    const applyShared = () => {
      const shared = sharedContactKeys([...items.filter(x => x.decision !== 'rejected').map(x => ({ name: x.c.full_name, channels: x.channels })), ...openGroups.filter(g => !items.some(x => normName(x.c.full_name) === normName(g.name)))]);
      if (!shared.size) return;
      const hit = (x: Item) => x.channels.some(ch => shared.has(pointKey(ch)));
      if (!items.some(hit)) return;
      items = items.map(x => {
        if (!hit(x)) return x;
        const [s] = modeOf(profile).scoring.decide([x.c], x.catMap, blocked, batch, area, { researchText: x.research, observed: () => x.observed, affinity: affP, remote: isAbroad(profile), shared, bounced: bouncedSet });
        obsLog('warn', 'run', 'CONTACT_SHARED', 'A contact shared by two different people was dropped from both', { run_id: runId, user_id: uid, key: initialsOf(x.c.full_name) });
        return { ...x, ...s, catMap: x.catMap, viaProvided: x.viaProvided, research: x.research, observed: x.observed } as Item;
      });
      merge();
    };

    // Wave 1, concurrent from t=0: circle 1 (core topic) and circle 2 (adjacent people). Merged afterwards; one row per person.
    if (provided.length > 0) {
      const p1 = await analyze(wp, provided, deadline, false, stage, blocked, [], 1, runId, seen);
      excerpt = p1.research; take(p1, true); merge();
      await enrichFromPages();
    } else {
      const wave1 = await Promise.allSettled(engineB
        ? [analyze(wp, [], deadline, false, stage, blocked, prior, 1, runId, seen, true)] // engine B: ONE wide pass, up to 8 people
        : [
          analyze(wp, [], deadline, false, stage, blocked, prior, 1, runId, seen),
          analyze(wp, [], deadline, false, stage, blocked, prior, 2, runId, seen),
        ]);
      wave1.forEach(r => lostPass(r, 'wave1'));
      const ok = wave1.filter((r): r is PromiseFulfilledResult<Pass> => r.status === 'fulfilled');
      if (!ok.length) throw (wave1[0] as PromiseRejectedResult).reason;
      excerpt = ok[0].value.research; ok.forEach(r => take(r.value, false)); merge();
      // Before deciding wave 2: a channel found on the person's own page can make the (token-costly) wave 2 unnecessary.
      // Runs even when wave 1 ended past the 45 s wave-2 cut: it is cheap and bounded by its own budget and the run deadline.
      await enrichFromPages();
      // Open-API leads: measured always; evaluated as seeds (no web search, ≈0.02 USD) only in 'on'.
      if (discP) {
        const d = await discP;
        if (d) {
          void bumpSourceStats(profile.user_id, d.stats as never);
          for (const st of d.stats) timings.push({ label: `disc:${st.id}`, research_ms: 0, eval_ms: 0, at_ms: elapsed(), disc: { ...st, mode: discMode, topics: undefined } } as never);
          console.log(`[run ${runId.slice(0, 8)}] discovery ${discMode} ${d.stats.map(st => `${st.id}: leads=${st.leads} kept=${st.after_prefilter} req=${st.requests} ${st.ms}ms${st.error ? ' err=' + st.error : ''}`).join('; ')}`);
          if (discMode === 'on' && d.leads.length && elapsed() < 55_000 && !deadline.aborted) {
            await stage('evaluation');
            for (const l of d.leads) { if (l.homepage) homes.set(l.key, l.homepage); const k = normName(l.name); discBy.set(k, [...new Set([...(discBy.get(k) ?? []), l.source])]); }
            const r = await Promise.allSettled([analyze(wp, [], deadline, false, stage, blocked, [...prior.filter(n => !d.leads.some(l => normName(l.name) === normName(n) && reopens(l, reopen.get(normName(n))))), ...items.map(x => x.c.full_name)], 1, runId, seen, false, toSeeds(d.leads))]);
            for (const x of r) { lostPass(x, 'extra'); if (x.status === 'fulfilled') take(x.value, false); }
            merge();
            await enrichFromPages();
          }
        }
      }
      // Exhaustion check (deterministic): mostly repeats and too few viable people => the next zone instead of the connector ring.
      const sat = saturation(ok.map(r => r.value.funnel));
      w1.sat = sat; w1.nv = nViable();
      let escalated = false;
      if (shouldEscalate(sat, nViable(), step) && elapsed() < 45_000 && !deadline.aborted) {
        const f = ok.map(r => r.value.funnel).filter(Boolean) as NonNullable<Pass['funnel']>[];
        const from = step;
        if (await widenTo((step + 1) as Step)) {
          escalated = true; area = areaOf(wp);
          esc.from = { sat, returned: f.reduce((a, x) => a + x.returned, 0), dropped: f.reduce((a, x) => a + x.dropped_name + x.dropped_identity, 0) };
          await stage('research');
          const r = await Promise.allSettled([analyze(wp, [], deadline, false, stage, blocked, [...prior, ...items.map(x => x.c.full_name)], 1, runId, seen)]);
          for (const x of r) { lostPass(x, 'extra'); if (x.status === 'fulfilled') take(x.value, false); }
          merge();
          await enrichFromPages();
          console.log(`[run ${runId.slice(0, 8)}] zone widened E${from} -> E${step} (sat=${sat})`);
        }
      }

      applyShared();
      // Wave 2 (rare, only if nobody is recommendable and there is real time left): contact enrichment of close matches + community connectors.
      if (engineB && !escalated && nViable() < MIN_CANDIDATES && elapsed() < 55_000 && !deadline.aborted) {
        // Engine B completion pass: only when the wide pass left fewer than MIN_CANDIDATES viable people; another angle (adjacent circle), no connectors, no enrichment.
        await stage('research');
        const r = await Promise.allSettled([analyze(wp, [], deadline, false, stage, blocked, [...prior, ...items.map(x => x.c.full_name)], 2, runId, seen)]);
        for (const x of r) { lostPass(x, 'extra'); if (x.status === 'fulfilled') take(x.value, false); }
        merge();
        await enrichFromPages();
      } else if (!engineB && !escalated && nReal() === 0 && elapsed() < 45_000 && !deadline.aborted) {
        await stage('research');
        const names = [...prior, ...items.map(x => x.c.full_name)];
        // Contact enrichment only for close matches whose pages the reader could NOT read: for the rest it would search the same pages (P3).
        const urls = enrichUrls(items.map(x => ({ decision: x.decision, direct: !!x.direct, pagesOk: !!x.pagesOk, identityPassed: !!x.gates.find(g => g.key === 'identity')?.passed,
          profileUrl: x.c.profile_source_id ? x.catMap.get(x.c.profile_source_id)?.url ?? null : null })), 3);
        const w2 = wave2Plan({ nSel: nSel(), batch });
        const jobs: Promise<[Pass, boolean]>[] = w2.ring3 ? [analyze(wp, [], deadline, false, stage, blocked, names, 3, runId, seen).then(p => [p, false] as [Pass, boolean])] : [];
        if (!w2.ring3) timings.push({ label: 'ring3_skipped', research_ms: 0, eval_ms: 0, at_ms: elapsed() });
        if (urls.length) jobs.push(analyze(wp, urls, deadline, true, stage, blocked, prior, 1, runId, seen).then(p => [p, true] as [Pass, boolean]));
        for (const r of await Promise.allSettled(jobs)) { lostPass(r, 'enrich'); if (r.status === 'fulfilled') take(r.value[0], r.value[1]); }
        merge();
        await enrichFromPages(); // new people from wave 2, with what is left of the page budget
      }
    }
    applyShared(); // after wave 2 and the page reader: the final check before saving
    // Public signals (GitHub, Wikidata, news, OpenStreetMap): dated evidence for the best few, strict name+corroboration matching, no keys, never fails the search.
    if (!fx && !deadline.aborted && AI.runDeadlineMs - elapsed() > 6_000) {
      try {
        const cityOf = searchCityOf(profile).split(',')[0].trim() || null;
        const prioS: Record<string, number> = { selected: 0, reserve: 1, pending_contact: 2 };
        const pick = items.filter(x => x.decision !== 'rejected' && x.gates.find(g => g.key === 'identity')?.passed).sort((a, b) => prioS[a.decision] - prioS[b.decision] || b.base - a.base).slice(0, 4);
        if (pick.length) {
          const { signals, stats } = await collectSignals(pick.map(x => ({ key: normName(x.c.full_name), name: x.c.full_name, org: x.c.organization ?? null, city: cityOf })), httpJson, { budgetMs: 6_000, signal: deadline });
          items = items.map(x => (signals.has(normName(x.c.full_name)) ? { ...x, signals: signals.get(normName(x.c.full_name)) } : x));
          timings.push({ label: 'signals', research_ms: 0, eval_ms: 0, read_ms: stats.ms, found: stats.found, people: stats.people, at_ms: elapsed() });
          obsLog('info', 'run', 'SIGNALS', 'Public signals collected', { run_id: runId, user_id: uid, people: stats.people, count: stats.requests, found: stats.found, duration_ms: stats.ms, truncated: stats.truncated_budget });
        }
      } catch {
        obsLog('warn', 'run', 'SIGNALS_FAILED', 'Public signals failed; search continues without them', { run_id: runId, user_id: uid });
      }
    }
    // Drafts for the selected people: engine B writes none during evaluation (and engine A can miss one): written now from the facts already saved, never invented.
    if (!fx && !deadline.aborted) {
      const need = items.filter(x => x.decision === 'selected' && (!x.c.body || x.c.body === DRAFT_PENDING));
      await Promise.all(need.map(async x => {
        try {
          const d = await draftForOpportunity({ ...(profile as Record<string, any>), user_id: uid } as never, { full_name: x.c.full_name, organization: x.c.organization, role: x.c.role, strategy: x.c.strategy, evidence: x.c.evidence, run_id: runId, place: (x as { place?: string | null }).place ?? null, city: searchCityOf(profile).split(',')[0].trim() || null, place_km: (x as { place_km?: number | null }).place_km ?? null }, x.channels[0]?.kind ?? null);
          if (d) x.draft = d;
        } catch { /* the panel offers "write the message" if it is still missing */ }
      }));
    }
    bestEffort();
    console.log(`[run ${runId.slice(0, 8)}] total=${elapsed()}ms people=${items.length} selected=${nSel()}`);
    if (elapsed() > 60_000) obsLog('warn', 'run', 'SLOW_SEARCH', 'Search took longer than 60 s', { run_id: runId, user_id: uid, elapsed_ms: elapsed(), passes: timings.length, people: items.length, selected: nSel() });

    const uniqCat = [...new Map(catalogs.map(c => [c.url ?? c.id, c])).values()];
    await admin().from('repme_runs').update({ sources: uniqCat, strategy_snapshot: { research_excerpt: excerpt.slice(0, 8000), timings, ...(fx || w1.sat === null ? {} : { geo: { step: (esc.from ? step - 1 : step) as Step, reached: step, city: cityName, goal_hash: gHash, sat: w1.sat, nv: w1.nv, at: new Date().toISOString(), ...(esc.from ? { escalated: esc.from, zone: (areaOf(wp)?.nearby ?? []).length } : {}) } }), ...(fx ? { dev_fixture: true } : {}) } }).eq('id', runId).eq('user_id', uid);
    // Keep the list focused: best decisions first, then affinity ring, then score; at most 6 people per search.
    const dOrder: Record<string, number> = { selected: 0, reserve: 1, pending_contact: 2, rejected: 3 };
    items = [...items].sort((a, b) => dOrder[a.decision] - dOrder[b.decision] || (ringOf(a.c.dimensions.goal.value) ?? 9) - (ringOf(b.c.dimensions.goal.value) ?? 9) || b.base - a.base)/* up to the chosen batch plus a few in reserve */;
    items = trimForPersist(items, Math.max(6, batch + 3)) as Item[]; // the rest is saved as rejected «trimmed», not dropped: it enters the exclusion and is not paid for again
    // Free domain check (docs/PLAN-VERIFICACION-EMAILS.md): an email whose domain has no mail server cannot be delivered: drop that channel (the mailbox itself cannot be checked without a paid SMTP verifier).
    if (!fx) await Promise.all(items.filter(s => s.decision !== 'rejected' && s.channels.some(x => x.kind === 'email')).map(async s => {
      const keep: typeof s.channels = [];
      for (const ch of s.channels) { if (ch.kind === 'email' && (await checkEmailDomain(ch.value)) === 'no_mx') { obsLog('warn', 'run', 'EMAIL_DOMAIN_NO_MX', 'Email dropped: its domain has no mail server', { run_id: runId, user_id: uid }); continue; } keep.push(ch); }
      if (keep.length !== s.channels.length) { s.channels = keep; s.direct = hasDirect(keep); }
    }));
    // Paid mailbox check (ZeroBounce) only for the people actually selected and only personal addresses (a shared mailbox is already marked). Off without a key; 'shadow'/'testing' only measure; 'on' drops dead mailboxes.
    if (!fx) {
      let billed = 0, checked = 0, bad = 0;
      for (const s of items.filter(x => x.decision === 'selected')) {
        const keep: typeof s.channels = [];
        for (const ch of s.channels) {
          if (ch.kind !== 'email' || isGenericEmail(ch)) { keep.push(ch); continue; }
          const v = await verifyMailbox(ch.value);
          if (v.status !== 'skipped') { checked++; if (v.billed) billed++; if (BAD_MAILBOX.has(v.status)) bad++; }
          // Never blocks: the verdict is stored on the channel and the UI shows "verified" / "could not confirm" / a warning; the user decides.
          const mailbox = v.status === 'skipped' ? null : mailboxStateOf(v.status);
          if (mailbox === 'bad') obsLog('warn', 'run', 'EMAIL_MAILBOX_INVALID', 'Mailbox verifier says this email cannot receive mail: kept with a warning', { run_id: runId, user_id: uid });
          keep.push(mailbox ? { ...ch, mailbox, ...(v.mode === 'on' && v.status === 'catch-all' ? { confidence: 'medium' as const } : {}) } : ch);
        }
        s.channels = keep;
      }
      if (checked) void bumpSourceStats(profile.user_id, [{ id: 'email_verify', leads: checked, after_prefilter: checked - bad, requests: billed, meta: { api_calls: billed } }]);
    }
    const rows = items.map(s => {
      const c = s.c; const catMap = s.catMap;
      const selected = s.decision === 'selected';
      // The server decides the channel (channels are already sorted by recommendation order); the model's pick is ignored.
      const rec = s.channels[0]?.kind ?? null;
      const email = s.channels.find(x => x.kind === 'email');
      const sigEv = (s.signals ?? []).map((g, i) => ({ id: `sig-${i + 1}`, source_id: `sig-src-${i + 1}`, claim: g.claim, date: g.date, relevance: 'public_signal', kind: g.kind, source: { id: `sig-src-${i + 1}`, title: g.source, url: g.url } }));
      const todayIso = new Date().toISOString(); // a model with no real date writes today's: that is not evidence of recency (audit M1)
      const evidence = [...c.evidence.map(e => ({ ...e, date: isRunDate((e as { date?: string | null }).date, todayIso) ? null : (e as { date?: string | null }).date ?? null, source: catMap.get(e.source_id) ?? null })), ...sigEv];
      const hasBody = !!(s.draft || (c.body && c.body !== DRAFT_PENDING));
      const openOk = !!c.strategy.opening_evidence_id && c.evidence.some(e => e.id === c.strategy.opening_evidence_id);
      return {
        user_id: uid, run_id: runId, identity_key: s.key, mode: 'networking',
        full_name: cleanName(c.full_name), organization: c.organization, role: c.role, place: s.place ?? null, place_km: s.place_km ?? null, city: searchCityOf(profile).split(',')[0].trim() || null,
        profile_url: c.profile_source_id ? catMap.get(c.profile_source_id)?.url ?? null : null,
        ...(safePhotoUrl(s.photo) ? { photo_url: safePhotoUrl(s.photo) } : {}), // only when found: rows insert fine before migration 012 if nobody has one
        email: email?.value ?? null, email_status: email ? 'published' : 'unavailable',
        contact_channels: s.channels, contact_status: s.channels.length ? 'available' : 'pending',
        recommended_channel: rec, gates: s.gates, source_mode: fx ? 'fixture' : s.viaProvided ? 'provided' : 'web',
        evidence, dimensions: s.dims ?? c.dimensions, base_score: s.base, feedback_adjustment: 0, final_score: s.base,
        discovery_sources: discBy.get(normName(cleanName(c.full_name)))?.length ? discBy.get(normName(cleanName(c.full_name))) : null,
        strategy: c.strategy, strategy_key: c.strategy.key, decision: s.decision, decision_reason: s.reason, reason_code: s.reason_code ?? null, reason_params: s.reason_params ?? null, refilled: false,
        ...((): { subject: string | null; body: string | null } => {
          if (s.draft) return { subject: rec === 'email' ? s.draft.subject : null, body: s.draft.body };
          const cb = c.body === DRAFT_PENDING ? null : c.body;
          if (!selected || !cb) return { subject: null, body: selected ? cb : null };
          const st = msgStyleOf(profile);
          const rowLoc = { place: s.place ?? null, city: searchCityOf(profile).split(',')[0].trim() || null, place_km: s.place_km ?? null };
          const p = polishDraft(c.subject, cb, { channel: msgChannelOf(rec), lang: st.lang, signature: signatureOf(profile), keep: [c.full_name, c.organization ?? '', s.place ?? '', String(profile.city ?? ''), searchCityOf(profile)], scheduling: schedulingForRow(profile as never, rowLoc), meet: meetCtxOf(profile as never, rowLoc) });
          return { subject: rec === 'email' ? p.subject : null, body: p.body };
        })(),
        review_status: 'needs_review', draft_version: 1, approved_version: null, status: 'candidate',
        draft_trace_valid: selected && openOk && hasBody,
        next_action: selected ? (hasBody ? 'Review and approve the outreach' : 'Draft missing: review pending') : null,
      };
    });
    // Never lose a whole search because of one bad row: dedupe by identity, then fall back to row-by-row.
    const uniq = rows.filter((r, i) => rows.findIndex(x => x.identity_key === r.identity_key) === i);
    if (uniq.length) {
      let { error } = await admin().from('repme_opportunities').insert(uniq);
      if (error && isMissingColumn(error) && uniq.some(r => 'photo_url' in r)) {
        // Migration 012 (photo_url) not applied yet: never lose the search for a photo link.
        obsLog('warn', 'db', 'PHOTO_COLUMN_MISSING', 'photo_url column missing; saving without photos', { run_id: runId, user_id: uid });
        for (const r of uniq) delete (r as Record<string, unknown>).photo_url;
        ({ error } = await admin().from('repme_opportunities').insert(uniq));
      }
      if (error) {
        // Postgres messages can quote row values (names): log only the error code.
        obsLog('error', 'db', 'PERSIST_BATCH_FAILED', 'Batch insert of opportunities failed; retrying row by row', { run_id: runId, user_id: uid, pg_code: error.code, rows: uniq.length });
        let ok = 0; let lastErr = error.message;
        for (const r of uniq) {
          const one = await admin().from('repme_opportunities').insert(r);
          if (one.error) { lastErr = one.error.message; obsLog('error', 'db', 'PERSIST_ROW_FAILED', 'Opportunity row insert failed', { run_id: runId, user_id: uid, pg_code: one.error.code }); } else ok++;
        }
        if (ok === 0) { await admin().from('repme_runs').update({ strategy_snapshot: { persist_error: lastErr, ...(fx ? { dev_fixture: true } : {}) } }).eq('id', runId).eq('user_id', uid); await fail('PERSIST_FAILED'); return; }
      }
    }
    if (discBy.size) void recordOutcomes(uid, items.filter(s => s.reason_code !== 'trimmed').map(s => ({ name: s.c.full_name, decision: s.decision })), discBy);
    await admin().from('repme_runs').update({ status: 'completed', stage: 'done', finished_at: new Date().toISOString(), input_tokens: inTok, output_tokens: outTok }).eq('id', runId).eq('user_id', uid).eq('status', 'running');
  } catch (e) {
    await fail(e instanceof ApiError ? e.code : 'RUN_FAILED', e instanceof ApiError && e.code === 'NO_WEB_SOURCES' ? 'partial' : 'failed');
    if (e instanceof ApiError) throw new ApiError(e.status, e.code, e.message, runId);
    throw e;
  }
}
