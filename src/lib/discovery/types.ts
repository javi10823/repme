/** Discovery sources (docs/PLAN-DESCUBRIMIENTO.md §E): they produce LEADS, never recommendations. A lead goes through the same gates as any candidate. */
export type JsonFetcher = (url: string, signal?: AbortSignal) => Promise<unknown | null>;
export type LeadEvidence = { url: string; title: string; claim: string; date: string | null; kind: 'identity' | 'location' | 'professional_hook' | 'own_site'; cityVerified?: boolean /* the page itself states the person's city and CODE checked it */ };
export type Lead = {
  source: string;               // catalog id, e.g. 'github'
  key: string;                  // identity-key compatible: host+path of the profile, lowercase
  name: string; org: string | null; bio: string | null; place: string | null; homepage: string | null;
  evidence: LeadEvidence[];
  score: number;                // deterministic prefilter score, not the model's
};
export type DiscoveryQuery = {
  city: string;                 // city name without province ("Rosario")
  country: string | null;       // "Argentina" when known
  region?: string[];            // words a profile location may use for the search region (state, country code and names), from the search area's label
  topics: string[];             // from specialties/skills/goal, WITHOUT place names
  excludeNames: Set<string>;    // normName of everyone already seen
  excludeKeys: Set<string>;     // identity keys already seen
  reopen?: Map<string, Set<string>>; // normName -> source URLs cited when the person was recently REJECTED (threshold/local); new verified evidence reopens them
  now: number;
  center?: { lat: number; lon: number; country?: string }; radiusKm?: number; // city centre (GeoNames) for map-based sources
};
/** Small key/value cache (7-day TTL in production: repme_geo_cache). */
export type Cache = { get<T>(key: string): Promise<T | null>; set(key: string, v: unknown): Promise<void> };
export type SourceStats = { id: string; requests: number; leads: number; after_prefilter: number; ms: number; error: string | null; truncated: boolean; meta?: Record<string, number> };
export type DiscoverySource = { id: string; discover(q: DiscoveryQuery, io: { json: JsonFetcher; signal?: AbortSignal; budgetMs: number; maxRequests: number; cache?: Cache }): Promise<{ leads: Lead[]; requests: number; error?: string | null; truncated?: boolean; meta?: Record<string, number> }> };
