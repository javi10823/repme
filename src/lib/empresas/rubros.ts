/**
 * Fixed table: official activity codes → RepMe industries (docs/PLAN-LEADS-FUENTES-EMPRESA.md §4). Pure and deterministic.
 * The codes of the four countries follow ISIC rev. 4 at division level (2 digits): CLAE in Argentina, CIIU in Uruguay, the SII code
 * in Chile; SCIAN (Mexico) is mapped separately when Mexico is loaded. A buyer persona's industry words ("industria",
 * "logística"…) map to these keys, so the same rules filter any country.
 */
export type RubroKey =
  | 'agro' | 'mineria' | 'industria' | 'alimentos' | 'metalurgica' | 'energia' | 'construccion' | 'comercio' | 'logistica'
  | 'turismo' | 'gastronomia' | 'telecomunicaciones' | 'software' | 'finanzas' | 'inmobiliaria' | 'servicios_profesionales'
  | 'servicios_empresas' | 'publico' | 'educacion' | 'salud' | 'organizaciones';

type R = { label: string; divisions: [number, number][]; words: string[] };
export const RUBROS: Record<RubroKey, R> = {
  agro: { label: 'Agro', divisions: [[1, 3]], words: ['agro', 'agricultura', 'ganaderia', 'agropecuario', 'agropecuaria', 'campo'] },
  mineria: { label: 'Minería y petróleo', divisions: [[5, 9]], words: ['mineria', 'petroleo', 'oil', 'gas'] },
  industria: { label: 'Industria manufacturera', divisions: [[10, 33]], words: ['industria', 'industrial', 'fabricacion', 'fabrica', 'manufactura', 'manufacturing', 'produccion'] },
  alimentos: { label: 'Alimentos y bebidas', divisions: [[10, 12]], words: ['alimentos', 'alimenticia', 'bebidas', 'food'] },
  metalurgica: { label: 'Metalúrgica y maquinaria', divisions: [[24, 25], [28, 28]], words: ['metalurgica', 'metalurgia', 'maquinaria', 'metalmecanica'] },
  energia: { label: 'Energía', divisions: [[35, 35]], words: ['energia', 'electricidad'] },
  construccion: { label: 'Construcción', divisions: [[41, 43]], words: ['construccion', 'constructora', 'desarrolladora', 'obras'] },
  comercio: { label: 'Comercio', divisions: [[45, 47]], words: ['comercio', 'distribucion', 'distribuidora', 'mayorista', 'minorista', 'retail', 'retail'] },
  logistica: { label: 'Transporte y logística', divisions: [[49, 53]], words: ['logistica', 'transporte', 'almacenamiento', 'courier', 'logistics'] },
  turismo: { label: 'Turismo', divisions: [[55, 55], [79, 79]], words: ['turismo', 'hoteleria', 'hotel', 'agencia de viajes', 'viajes'] },
  gastronomia: { label: 'Gastronomía', divisions: [[56, 56]], words: ['gastronomia', 'restaurantes'] },
  telecomunicaciones: { label: 'Telecomunicaciones', divisions: [[61, 61]], words: ['telecomunicaciones', 'telecom'] },
  software: { label: 'Software e informática', divisions: [[62, 63]], words: ['software', 'informatica', 'sistemas', 'it', 'saas', 'tecnologia'] },
  finanzas: { label: 'Finanzas y seguros', divisions: [[64, 66]], words: ['finanzas', 'financiera', 'seguros', 'banca', 'fintech'] },
  inmobiliaria: { label: 'Inmobiliaria', divisions: [[68, 68]], words: ['inmobiliaria', 'inmobiliario', 'real estate'] },
  servicios_profesionales: { label: 'Servicios profesionales', divisions: [[69, 75]], words: ['servicios profesionales', 'consultoria', 'estudio contable', 'legal', 'arquitectura', 'publicidad', 'marketing'] },
  servicios_empresas: { label: 'Servicios a empresas', divisions: [[77, 82]], words: ['servicios a empresas', 'limpieza', 'seguridad', 'facility', 'call center', 'rrhh'] },
  publico: { label: 'Organismos públicos', divisions: [[84, 84]], words: ['organismos publicos', 'organismo publico', 'sector publico', 'gobierno', 'estado', 'ente publico'] },
  educacion: { label: 'Educación', divisions: [[85, 85]], words: ['educacion', 'colegio', 'universidad', 'capacitacion'] },
  salud: { label: 'Salud', divisions: [[86, 88]], words: ['salud', 'clinica', 'medicina', 'hospital', 'sanatorio'] },
  organizaciones: { label: 'Asociaciones y ONG', divisions: [[94, 94]], words: ['asociaciones', 'ong', 'camaras', 'sindicatos'] },
};

const norm = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** "11112" (leading zero lost) → "011112"; anything that is not 5–6 digits → null. */
export function normActivity(code: string | null | undefined): string | null {
  const c = String(code ?? '').trim(); if (!/^\d{5,6}$/.test(c)) return null;
  return c.padStart(6, '0');
}

/** Industries of one official activity code (ISIC division of its first 2 digits). */
export function rubrosOfActivity(code: string | null | undefined): RubroKey[] {
  const c = normActivity(code); if (!c) return [];
  const d = Number(c.slice(0, 2));
  return (Object.keys(RUBROS) as RubroKey[]).filter(k => RUBROS[k].divisions.some(([a, b]) => d >= a && d <= b));
}

/** Industries named by a word the owner wrote in a buyer persona's rules ("fabricación", "logística"). Unknown → []. "servicios"
 *  alone is ambiguous and maps to both service groups (the owner narrows it). */
export function rubrosOfWord(word: string): RubroKey[] {
  const w = norm(word); if (!w) return [];
  if (w === 'servicios') return ['servicios_profesionales', 'servicios_empresas'];
  const exact = (Object.keys(RUBROS) as RubroKey[]).filter(k => k === w || RUBROS[k].words.includes(w));
  if (exact.length) return exact;
  return (Object.keys(RUBROS) as RubroKey[]).filter(k => RUBROS[k].words.some(x => x.length >= 5 && (w.includes(x) || x.includes(w))));
}

/** Industries a list of words covers, deduplicated. */
export const rubrosOfWords = (ws: string[]): RubroKey[] => [...new Set(ws.flatMap(rubrosOfWord))];
