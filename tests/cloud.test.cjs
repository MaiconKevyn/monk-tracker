const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const {open} = require('../web/cloud.js');
const {merge, change} = require('../web/model.js');

test('encrypted diary retries conflicting writes and recovers both offline records on a fresh device', async t => {
  const code = randomBytes(32).toString('base64url');
  let revision = 0, ciphertext = null, writes = 0, conflicts = 0;
  t.mock.method(global, 'fetch', async (_, options) => {
    const req = JSON.parse(options.body);
    assert.ok(!options.body.includes(code));
    assert.match(req.p_token, /^[0-9a-f]{64}$/);
    if (req.p_ciphertext && req.p_revision === revision) {
      writes++;
      revision++;
      ciphertext = req.p_ciphertext;
      return Response.json({revision, saved:true});
    }
    if (req.p_ciphertext) conflicts++;
    return Response.json({revision, ciphertext:revision === req.p_revision ? null : ciphertext});
  });
  const phone = await open(code, merge), mac = await open(code, merge);
  const left = change({}, 'phone', 'log/water/2026-12-07', 300);
  const right = change({}, 'mac', 'log/read/2026-12-07', 10);
  await Promise.all([phone.sync(left), mac.sync(right)]);
  const fresh = await open(code, merge);
  assert.deepEqual(await fresh.sync({}), merge(left,right));
  assert.deepEqual(await phone.sync(left), merge(left,right));
  assert.equal(writes, 2);
  assert.ok(conflicts > 0);
  assert.ok(!Buffer.from(ciphertext, 'base64').includes(Buffer.from('water')));
  ciphertext = Buffer.alloc(48).toString('base64');
  revision++;
  await assert.rejects(phone.sync(left));
  assert.equal(writes,2);
});
