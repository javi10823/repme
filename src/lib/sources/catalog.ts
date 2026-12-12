/** Single catalog of every data source RepMe uses or plans to use, free and paid (docs/PLAN-DESCUBRIMIENTO.md §J). Pure: no I/O, importable from client and server.
 *  The engine, the telemetry and the Settings screen read the same list, so what the user sees is what the engine can do. Texts live in the i18n sources dictionaries (keys src.ID.name and src.ID.what). */
export type SourceKind = 'search' | 'discovery' | 'enrichment' | 'contact' | 'geo';
export type SourceStatus = 'active' | 'shadow' | 'off' | 'planned' | 'needs_key';
export type SourceDef = {
  id: string; kind: SourceKind; paid: boolean;
  /** Environment variable that must exist for the source to run (only the OWNER ever sees this name; the value is never exposed). */
  env?: string;
  /** Status when nothing else changes it. */
  base: Extract<SourceStatus, 'active' | 'planned'>;
  /** Source of the status: a discovery source follows REPME_DISCOVERY (off / shadow / on). */
  follows?: 'discovery_mode';
  /** Documented terms position, shown to the owner only. */
  terms?: string;
};

export const SOURCES: SourceDef[] = [
  { id: 'web_search', kind: 'search', paid: true, base: 'active', terms: 'OpenAI API: usage billed per search; pricing confirmed in Admin → Controles' },
  { id: 'page_reader', kind: 'contact', paid: false, base: 'active', terms: 'Public pages only, robots.txt respected; never social networks' },
  { id: 'signals', kind: 'enrichment', paid: false, base: 'active', terms: 'GitHub, Wikidata, GDELT and OpenStreetMap public APIs; strict name matching' },
  { id: 'geonames', kind: 'geo', paid: false, env: 'GEONAMES_USERNAME', base: 'active', terms: 'GeoNames free web service; cached 30 days' },
  { id: 'github', kind: 'discovery', paid: false, env: 'GITHUB_TOKEN', base: 'active', follows: 'discovery_mode', terms: 'GitHub AUP: its data is never used to send unsolicited email; the contact comes from the person\'s own site' },
  { id: 'news_local', kind: 'discovery', paid: false, base: 'active', follows: 'discovery_mode', terms: 'Public feeds and articles of local media, robots.txt respected' },
  { id: 'directories', kind: 'discovery', paid: false, base: 'planned', terms: 'Public institutional directories, reviewed site by site' },
  { id: 'overpass', kind: 'discovery', paid: false, base: 'active', follows: 'discovery_mode', terms: 'OpenStreetMap Overpass, ODbL attribution' },
  { id: 'wikidata', kind: 'discovery', paid: false, base: 'planned', terms: 'Wikidata Query Service, CC0' },
  { id: 'openalex', kind: 'discovery', paid: false, env: 'OPENALEX_API_KEY', base: 'active', follows: 'discovery_mode', terms: 'OpenAlex (CC0 data); works without a key on a small shared daily budget, a free key gives its own; research goals only' },
  { id: 'brave', kind: 'search', paid: true, env: 'BRAVE_API_KEY', base: 'active', follows: 'discovery_mode', terms: 'Brave Search API; results are not stored, only pages the reader confirmed' },
  { id: 'email_verify', kind: 'contact', paid: true, env: 'ZEROBOUNCE_API_KEY', base: 'active', terms: 'ZeroBounce API: only the email address is sent, to check that the mailbox exists; cached 30 days; monthly cap in Admin → Fuentes' },
  { id: 'exa', kind: 'search', paid: true, env: 'EXA_API_KEY', base: 'planned', terms: 'Exa; only if Brave does not reach the target' },
  { id: 'places', kind: 'discovery', paid: true, env: 'GOOGLE_PLACES_API_KEY', base: 'planned', terms: 'Google Places, leads mode only' },
  { id: 'currents', kind: 'discovery', paid: false, env: 'CURRENTS_API_KEY', base: 'planned', terms: 'Currents API free tier, measured in shadow against GDELT' },
];

export type DiscoveryMode = 'off' | 'shadow' | 'on';
/** Resolve the effective status. `hasKey` is whether the env var exists (never its value). */
export function statusOf(def: SourceDef, ctx: { mode: DiscoveryMode; hasKey: boolean }): SourceStatus {
  if (def.base === 'planned') return 'planned';
  if (def.env && !ctx.hasKey && def.id !== 'github' && def.id !== 'openalex') return 'needs_key';
  if (def.follows === 'discovery_mode' && def.paid && ctx.mode === 'shadow') return 'off'; // paid sources never spend in measure-only mode
  if (def.follows === 'discovery_mode') return ctx.mode === 'off' ? 'off' : ctx.mode === 'shadow' ? 'shadow' : 'active';
  return 'active';
}
export const KIND_ORDER: SourceKind[] = ['search', 'discovery', 'enrichment', 'contact', 'geo'];
