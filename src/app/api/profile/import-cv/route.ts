import { langFromReq, LANG_NAME_EN } from '@/lib/lang';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { zodTextFormat } from 'openai/helpers/zod';
import { handle, requireUser } from '@/lib/supabase-server';
import { guardCostly } from '@/lib/access';
import { inflateSync } from 'node:zlib';
import { ApiError } from '@/lib/env.server';
import { AI } from '@/lib/ai';
import { callAI } from '@/lib/usage';

export const runtime = 'nodejs';
export const maxDuration = 60;

const Cv = z.object({
  display_name: z.string().nullable(), headline: z.string().nullable(), city: z.string().nullable(),
  years_experience: z.number().nullable(), bio: z.string().nullable(), value_offer: z.string().nullable(),
  specialties: z.array(z.string()), skills: z.array(z.string()), industries: z.array(z.string()), experience: z.array(z.string()),
  linkedin_url: z.string().nullable(), github_url: z.string().nullable(), portfolio_url: z.string().nullable(), website: z.string().nullable(),
});
const https = (u: string | null) => (u && /^https:\/\/\S{3,280}$/.test(u) ? u : null);
const cut = (a: string[], n: number, m: number) => a.map(x => x.trim().slice(0, m)).filter(Boolean).slice(0, n);

/** Hyperlinks embedded as PDF annotations are not visible text: read /URI entries from the raw bytes and Flate streams. */
function pdfLinks(buf: Buffer): string[] {
  const out = new Set<string>();
  const scan = (b: Buffer) => { for (const m of b.toString('latin1').matchAll(/\/URI\s*\(([^)]{4,300})\)/g)) { const u = m[1].trim(); if (/^https:\/\/\S+$/.test(u)) out.add(u); } };
  scan(buf);
  const text = buf.toString('latin1');
  for (const m of text.matchAll(/stream\r?\n/g)) {
    const start = (m.index ?? 0) + m[0].length; const end = text.indexOf('endstream', start);
    if (end < 0 || end - start > 2_000_000) continue;
    try { scan(inflateSync(buf.subarray(start, end))); } catch { /* not a Flate stream */ }
  }
  return [...out].slice(0, 20);
}

const PROMPT = (lang: string) => `Extract a professional profile from the attached CV. Write all free-text fields (bio, headline, value_offer) in ${lang}; keep names, companies, skills and technologies as written in the CV.
Use ONLY facts that are written in the document. Never invent anything; use null or [] when a field is not present.
Do not include phone numbers or email addresses. headline: current title in a short phrase. bio: 2-3 first-person sentences built only from the CV, max 600 chars.
value_offer: one sentence on what this person can offer professional contacts, grounded in the CV. experience: up to 6 short lines "Role, Company (years)".
Links: only full https URLs that appear in the CV.`;

export const POST = handle(async (req: Request) => {
  const { user } = await requireUser(req);
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) throw new ApiError(422, 'INVALID_INPUT', 'Attach a PDF file');
  if (file.size > 5 * 1024 * 1024) throw new ApiError(422, 'INVALID_INPUT', 'The PDF must be 5 MB or less');
  const buf = Buffer.from(await file.arrayBuffer());
  if (file.type !== 'application/pdf' || buf.subarray(0, 4).toString('latin1') !== '%PDF') throw new ApiError(422, 'INVALID_INPUT', 'That file is not a PDF');

  const links = pdfLinks(buf);
  const guard = await guardCostly(user, 'cv');
  let parsed;
  try {
    parsed = await callAI({ kind: 'cv_import', userId: user.id, label: 'cv' }, {
      model: AI.model, instructions: PROMPT(LANG_NAME_EN[langFromReq(req)]), reasoning: { effort: 'none' }, store: false, max_output_tokens: 3000,
      input: [{ role: 'user', content: [
        { type: 'input_file', filename: 'cv.pdf', file_data: `data:application/pdf;base64,${buf.toString('base64')}` },
        { type: 'input_text', text: 'Extract the profile.' + (links.length ? ` Hyperlinks embedded in the PDF: ${links.join(' ')}` : '') },
      ] }],
      text: { format: zodTextFormat(Cv, 'cv') },
    }, { parse: true, signal: AbortSignal.timeout(45_000) });
  } catch { await guard.refund(); throw new ApiError(502, 'CV_FAILED', 'Could not read the CV. Try again or fill the profile by hand.'); }
  const c = parsed.output_parsed as z.infer<typeof Cv> | null;
  if (!c) { await guard.refund(); throw new ApiError(502, 'CV_INVALID', 'Could not read the CV. Try again or fill the profile by hand.'); }

  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const linkedin = https(c.linkedin_url) ?? links.find(u => host(u).endsWith('linkedin.com')) ?? null;
  const github = https(c.github_url) ?? links.find(u => host(u) === 'github.com') ?? null;
  const rest = links.filter(u => u !== linkedin && u !== github && !/^(mailto|tel):/.test(u));
  const site = https(c.website) ?? rest[0] ?? null;
  const portfolio = https(c.portfolio_url) ?? rest.find(u => u.replace(/\/$/, '') !== (site ?? '').replace(/\/$/, '')) ?? null;
  return NextResponse.json({ suggestion: {
    display_name: c.display_name?.trim().slice(0, 120) || null, bio: c.bio?.trim().slice(0, 4000) || null,
    city: c.city?.trim().slice(0, 160) || null, website: site, whatsapp_number: null,
    professional_identity: {
      headline: c.headline?.trim().slice(0, 200) || null,
      years_experience: c.years_experience != null ? Math.max(0, Math.min(70, Math.round(c.years_experience))) : null,
      specialties: cut(c.specialties, 20, 80), skills: cut(c.skills, 30, 80), industries: cut(c.industries, 20, 80), experience: cut(c.experience, 15, 300),
      value_offer: c.value_offer?.trim().slice(0, 600) || null,
      linkedin_url: linkedin, github_url: github, portfolio_url: portfolio, other_links: [],
    },
  } });
});
