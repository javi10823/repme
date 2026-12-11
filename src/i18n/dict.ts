import { auth as esAuth } from './es/auth';
import { common as esCommon } from './es/common';
import { editor as esEditor } from './es/editor';
import { mission as esMission } from './es/mission';
import { opps as esOpps } from './es/opps';
import { shell as esShell } from './es/shell';
import { reasons as esReasons } from './es/reasons';
import { settings as esSettings } from './es/settings';
import { contacts as esContacts } from './es/contacts';
import { searching as esSearching } from './es/searching';
import { gate as esGate } from './es/gate';
import { legal as esLegal } from './es/legal';
import { account as esAccount } from './es/account';
import { onboarding as esOnboarding } from './es/onboarding';
import { auth as enAuth } from './en/auth';
import { common as enCommon } from './en/common';
import { editor as enEditor } from './en/editor';
import { mission as enMission } from './en/mission';
import { opps as enOpps } from './en/opps';
import { shell as enShell } from './en/shell';
import { reasons as enReasons } from './en/reasons';
import { settings as enSettings } from './en/settings';
import { contacts as enContacts } from './en/contacts';
import { searching as enSearching } from './en/searching';
import { gate as enGate } from './en/gate';
import { legal as enLegal } from './en/legal';
import { account as enAccount } from './en/account';
import { onboarding as enOnboarding } from './en/onboarding';
import type { Locale } from './core';

export const es = { ...esCommon, ...esAuth, ...esShell, ...esOpps, ...esEditor, ...esMission, ...esReasons, ...esSettings, ...esOnboarding, ...esAccount, ...esLegal, ...esGate, ...esSearching, ...esContacts } as const;
type EsKey = keyof typeof es;
export const en: Record<EsKey, string> = { ...enCommon, ...enAuth, ...enShell, ...enOpps, ...enEditor, ...enMission, ...enReasons, ...enSettings, ...enOnboarding, ...enAccount, ...enLegal, ...enGate, ...enSearching, ...enContacts };
export const DICTS: Record<Locale, Record<string, string>> = { es, en };

/** Plural keys are written `name_one` / `name_other`; callers use the base name. */
type Base<K> = K extends `${infer B}_one` | `${infer B}_other` ? B : K;
export type TKey = Base<EsKey>;
