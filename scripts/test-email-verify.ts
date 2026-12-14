import assert from 'node:assert/strict';
import { checkEmailDomain, _clearEmailCache, shouldPromoteEmailVerify } from '../src/lib/email-verify';
import { hasDirect, isGenericEmail, mailboxStateOf } from '../src/lib/contact-points';
(async () => {
  const mx = (...ex: string[]) => async () => ex.map((exchange, i) => ({ exchange, priority: i }));
  assert.equal(await checkEmailDomain('a@acme.example', mx('mail.acme.example')), 'ok');
  _clearEmailCache(); assert.equal(await checkEmailDomain('a@acme.example', mx()), 'no_mx');
  _clearEmailCache(); assert.equal(await checkEmailDomain('a@acme.example', mx('.')), 'no_mx'); // RFC 7505 null MX
  _clearEmailCache(); assert.equal(await checkEmailDomain('a@gone.example', async () => { throw Object.assign(new Error('x'), { code: 'ENOTFOUND' }); }), 'no_mx');
  _clearEmailCache(); assert.equal(await checkEmailDomain('a@slow.example', async () => { throw Object.assign(new Error('x'), { code: 'ESERVFAIL' }); }), 'unknown'); // inconclusive: kept
  _clearEmailCache(); assert.equal(await checkEmailDomain('nodomain', mx('x')), 'no_mx');
  // cache: a second call does not look up again
  _clearEmailCache(); let calls = 0; const counting = async () => { calls++; return [{ exchange: 'm.example', priority: 1 }]; };
  await checkEmailDomain('a@c.example', counting); await checkEmailDomain('b@c.example', counting); assert.equal(calls, 1);
  // shared mailboxes are not a person's direct channel
  assert.equal(isGenericEmail({ kind: 'email', value: 'hello@teramot.com' }), true); assert.equal(isGenericEmail({ kind: 'email', value: 'ana.perez@teramot.com' }), false);
  const pt = (kind: string, value: string) => ({ kind, value }) as never;
  assert.equal(hasDirect([pt('email', 'hello@x.com')]), false); assert.equal(hasDirect([pt('email', 'ana@x.com')]), true); assert.equal(hasDirect([pt('email', 'info@x.com'), pt('whatsapp', '5493410000000')]), true);
  // verdict → UI state: only 'valid' reads as verified; catch-all/unknown never claim it; dead mailboxes warn (nothing blocks a send)
  assert.equal(mailboxStateOf('valid'), 'valid');
  for (const st of ['catch-all', 'unknown']) assert.equal(mailboxStateOf(st), 'unconfirmed');
  for (const st of ['invalid', 'spamtrap', 'abuse', 'do_not_mail']) assert.equal(mailboxStateOf(st), 'bad');
  assert.equal(mailboxStateOf('skipped'), null); assert.equal(mailboxStateOf(''), null);
  // auto-switch to 'on' at 30 verified; never overrides 'off', never earlier
  assert.equal(shouldPromoteEmailVerify('shadow', 29), false); assert.equal(shouldPromoteEmailVerify('shadow', 30), true);
  assert.equal(shouldPromoteEmailVerify(undefined, 30), true); assert.equal(shouldPromoteEmailVerify('testing', 45), true);
  assert.equal(shouldPromoteEmailVerify('off', 99), false); assert.equal(shouldPromoteEmailVerify('on', 99), false);
  console.log('test-email-verify ok');
})();
