import assert from 'node:assert/strict';
import { BAD_MAILBOX, emailHash, verifyMailbox } from '../src/lib/email-verify';
(async () => {
  assert.equal(emailHash(' Ana@X.com '), emailHash('ana@x.com'));
  assert.ok(BAD_MAILBOX.has('invalid') && BAD_MAILBOX.has('do_not_mail') && !BAD_MAILBOX.has('catch-all') && !BAD_MAILBOX.has('valid') && !BAD_MAILBOX.has('unknown'));
  // no key: nothing is called, nothing is billed, the address is kept
  const r = await verifyMailbox('ana@x.com', { key: '', fetcher: async () => { throw new Error('must not be called'); } });
  assert.equal(r.status, 'skipped'); assert.equal(r.billed, false);
  console.log('test-mailbox ok');
})();
