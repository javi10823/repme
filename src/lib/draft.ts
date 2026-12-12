import 'server-only';
import { cityCenter, haversineKm, normPlace } from './geo';
import { isRemoteFor, schedulingFor, searchCityOf, searchPlaceOf } from './geo-steps';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { AI } from './ai';
import { callAI } from './usage';
import { personStyle, msgChannelOf, polishDraft, signatureFor, CHAR_LIMIT } from './style';
import { modeSpec } from './modes';
import type { ObjectiveMode } from '@/types/ui';
import type { Locale } from '@/i18n/core';

const DraftSchema = z.object({ subject: z.string().nullable(), greeting: z.string().nullable(), paragraphs: z.array(z.string()) });

type Profile = Record<string, any> & { user_id: string };
type Opp = Record<string, any>;

/** One short draft for ONE person the user chose to contact (e.g. promoted from reserve). Uses only facts already saved with the opportunity (strategy + cited evidence); nothing new is researched. */
/** The profile as it was for THIS person: if they were found in another city than the profile searches in today (the owner switched cities since), the place, language and distance come from their own city. */
export async function profileForRow(profile: Profile, o: Opp): Promise<Profile> {
  const rowCity = String(o.city ?? '').split(',')[0].trim();
  if (!rowCity || normPlace(rowCity) === normPlace(searchCityOf(profile as never).split(',')[0])) return profile;
  const [there, home] = await Promise.all([cityCenter(rowCity).catch(() => null), profile.device_lat != null && profile.device_lon != null ? Promise.resolve({ lat: Number(profile.device_lat), lon: Number(profile.device_lon) }) : cityCenter(String(profile.city ?? '')).catch(() => null)]);
  if (!there) return profile;
  const homeKm = home ? Math.round(haversineKm(home.lat, home.lon, there.lat, there.lon)) : 0;
  return { ...profile, search_city: rowCity, geo: { label: `${rowCity}, ${there.country}`, home_km: homeKm } };
}

export async function draftForOpportunity(profile0: Profile, o: Opp, channelKind: string | null): Promise<{ subject: string | null; body: string } | null> {
  const profile = await profileForRow(profile0, o);
  const ui = (((profile as any).run_language as Locale) ?? 'es') as 'es' | 'en';
  const st = personStyle(searchPlaceOf(profile as never), ui, { name: String(o.full_name ?? ''), role: o.role, organization: o.organization });
  const channel = msgChannelOf(channelKind);
  const s = (o.strategy ?? {}) as Record<string, any>;
  const evid = (Array.isArray(o.evidence) ? o.evidence : []) as { id: string; claim: string }[];
  const opening = evid.find(e => e.id === s.opening_evidence_id) ?? evid[0];
  if (!opening) return null; // nothing cited to base the message on: do not invent
  const pi = (profile.professional_identity ?? {}) as Record<string, any>;
  const limit = CHAR_LIMIT[channel];
  const instructions = `Redactá UN mensaje de primer contacto del usuario hacia la persona indicada. ${modeSpec(((profile as { mode?: string }).mode as ObjectiveMode | undefined) ?? 'networking').prompts.messageStyle(st.lang, st.treatment)}
Canal del mensaje: ${channel}${limit ? ` (máx. ${limit} caracteres en total)` : ''}. ${channel === 'email' ? 'Con asunto.' : 'Sin asunto: subject=null.'}
Usá SOLO los hechos de "persona.hechos_citados" y del perfil del usuario; no inventes nada. El servidor agrega la despedida y la firma.${s.key === 'complementary_expertise' ? `
ESTA PERSONA ES COMPLEMENTARIA: no hace lo mismo que el usuario. Proponé explorar cómo complementarse o trabajar en equipo (qué pone cada uno), en tono de colegas. Prohibido ofrecer servicios, precios, cotizaciones o propuestas comerciales; no la trates como cliente ni como proveedor.` : ''}`;
  const input = JSON.stringify({
    usuario: { nombre: profile.display_name, bio: String(profile.bio ?? '').slice(0, 600), titular: pi.headline ?? null, objetivo: profile.goal, ciudad: searchCityOf(profile as never), ...(isRemoteFor(profile as never, o.place_km) ? { modalidad: 'videollamada de 30 minutos (la persona queda a más de 15 km: un café presencial no es realista; no propongas café; asunto "¿Una videollamada sobre <tema>?" / "Video call about <topic>?"; NO escribas ningún link: el servidor agrega el enlace para agendar si existe)' } : {}) },
    persona: { nombre: o.full_name, cargo: o.role, organizacion: o.organization, afinidad: s.key === 'complementary_expertise' ? 'complementaria' : 'mismo_campo', por_que_encaja: s.why_this_person ?? null, angulo_de_apertura: s.opening_angle ?? null, hechos_citados: evid.slice(0, 4).map(e => e.claim), hecho_de_apertura: opening.claim },
  });
  const r = await callAI({ kind: 'adapt', userId: profile.user_id, runId: o.run_id ?? null, label: 'promote' }, {
    model: AI.model, instructions, input, reasoning: { effort: 'none' }, store: false, max_output_tokens: 700,
    text: { format: zodTextFormat(DraftSchema, 'draft') },
  }, { parse: true, signal: AbortSignal.timeout(25_000) });
  const d = r.output_parsed as z.infer<typeof DraftSchema> | null;
  if (!d || r.status === 'incomplete') return null;
  const raw = [d.greeting?.trim(), ...d.paragraphs.slice(0, 3).map(p => p.trim())].filter((x): x is string => !!x).join('\n\n');
  if (!raw) return null;
  const p = polishDraft(channel === 'email' ? d.subject : null, raw, { channel, lang: st.lang, signature: signatureFor(profile as never), keep: [o.full_name, o.organization ?? '', String(profile.city ?? ''), searchCityOf(profile as never)], scheduling: schedulingFor(profile as never, o.place_km) });
  return { subject: channel === 'email' ? p.subject : null, body: p.body };
}
