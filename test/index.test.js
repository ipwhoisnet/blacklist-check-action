'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseList, check, run } = require('../index.js');

function fake(map) {
  return async (url, init) => {
    const q = init.headers['X-Lookup-Host'];
    const host = map[q];
    return new Response(JSON.stringify({ success: true, host }), { status: 200 });
  };
}

test('parses lists', () => {
  assert.deepEqual(parseList('1.1.1.1, 8.8.8.8\n[2606:4700::1111]  1.1.1.1;example.com'), ['1.1.1.1', '8.8.8.8', '2606:4700::1111', 'example.com']);
});

test('check reads listed flag and errors', async () => {
  const f = fake({
    '1.2.3.4': { server: { ip: '1.2.3.4', isp: 'Net' }, blacklist: { listed: true }, report_url: 'https://ipwhois.net/ipv4/1.2.3.4' },
    'gone.example': { error: { code: 'not_resolved', message: 'The domain has no A or AAAA record.' } },
  });
  assert.equal((await check('1.2.3.4', '', f)).listed, true);
  assert.match((await check('gone.example', '', f)).error, /no A/);
});

test('run writes outputs and fails when listed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipw-'));
  process.env.GITHUB_OUTPUT = path.join(dir, 'out');
  process.env.GITHUB_STEP_SUMMARY = path.join(dir, 'sum');
  process.env.INPUT_IPS = '1.2.3.4 8.8.8.8';
  process.env['INPUT_FAIL-ON-LISTED'] = 'true';
  const f = fake({
    '1.2.3.4': { server: { ip: '1.2.3.4' }, blacklist: { listed: true } },
    '8.8.8.8': { server: { ip: '8.8.8.8' }, blacklist: { listed: false } },
  });
  const log = console.log;
  console.log = () => {};
  try {
    await run(process.env, f);
  } finally {
    console.log = log;
  }
  const out = fs.readFileSync(process.env.GITHUB_OUTPUT, 'utf8');
  assert.match(out, /listed<<EOF_\w+\n1\.2\.3\.4\n/);
  assert.match(out, /listed-count<<EOF_\w+\n1\n/);
  assert.equal(process.exitCode, 1);
  process.exitCode = 0;
  assert.match(fs.readFileSync(process.env.GITHUB_STEP_SUMMARY, 'utf8'), /\*\*listed\*\*/);
});
