'use strict';

const fs = require('node:fs');

const ENDPOINT = 'https://ipwhois.net/api/ext/v1/lookup.php';
const MAX = 200;

function input(name) {
  return (process.env['INPUT_' + name.replace(/ /g, '_').toUpperCase()] || '').trim();
}

function setOutput(name, value) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;
  const delim = 'EOF_' + Math.random().toString(36).slice(2);
  fs.appendFileSync(file, `${name}<<${delim}\n${value}\n${delim}\n`);
}

function summary(text) {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
}

function parseList(raw) {
  const seen = new Set();
  return raw
    .split(/[\s,;]+/)
    .map((x) => x.trim().replace(/^\[|\]$/g, ''))
    .filter((x) => x && !seen.has(x) && seen.add(x));
}

async function check(query, apiKey, fetchImpl = fetch) {
  const headers = { 'X-Lookup-Host': query, 'User-Agent': 'IPWHOIS.net GitHub Action/1.0' };
  if (apiKey) headers['X-API-Key'] = apiKey;
  for (let attempt = 0; attempt < 3; attempt++) {
    let res, body;
    try {
      res = await fetchImpl(ENDPOINT, { headers, signal: AbortSignal.timeout(15000) });
      body = await res.json().catch(() => null);
    } catch (e) {
      if (attempt === 2) return { query, error: 'Could not reach ipwhois.net.' };
      continue;
    }
    if (res.status === 429 && body && body.error && body.error.retry_after && body.error.retry_after <= 60 && attempt < 2) {
      await new Promise((r) => setTimeout(r, body.error.retry_after * 1000));
      continue;
    }
    if (!res.ok || !body || !body.success || !body.host) {
      return { query, error: (body && body.error && body.error.message) || `HTTP ${res.status}` };
    }
    const h = body.host;
    if (h.error) return { query, error: h.error.message };
    const s = h.server || {};
    return {
      query,
      ip: s.ip || query,
      listed: !!(h.blacklist && h.blacklist.listed),
      isp: s.isp || '',
      country: s.country || '',
      report_url: h.report_url || s.report_url || '',
    };
  }
  return { query, error: 'No answer.' };
}

async function run(env = process.env, fetchImpl = fetch) {
  const list = parseList(input('ips'));
  const failOnListed = !/^(false|0|no|off)$/i.test(input('fail-on-listed') || 'true');
  const apiKey = input('api-key');
  if (!list.length) throw new Error('No IP addresses given in the "ips" input.');
  if (list.length > MAX) throw new Error(`At most ${MAX} addresses per run; got ${list.length}.`);

  const results = [];
  for (const q of list) results.push(await check(q, apiKey, fetchImpl));

  const listed = results.filter((r) => r.listed);
  const failed = results.filter((r) => r.error);
  for (const r of results) {
    if (r.error) console.log(`::warning title=${r.query}::${r.error}`);
    else console.log(`${r.listed ? 'LISTED ' : 'ok     '} ${r.query}${r.ip !== r.query ? ' (' + r.ip + ')' : ''}  ${r.isp}  ${r.country}`);
  }

  setOutput('listed', listed.map((r) => r.ip).join(','));
  setOutput('listed-count', String(listed.length));
  setOutput('results', JSON.stringify(results));

  summary('### IPWHOIS.net blacklist check\n');
  summary('| Address | IP | Status | Network | Country |');
  summary('|---|---|---|---|---|');
  for (const r of results) {
    const status = r.error ? 'error: ' + r.error : r.listed ? '**listed**' : 'not listed';
    const ip = r.report_url ? `[${r.ip}](${r.report_url})` : r.ip || '';
    summary(`| ${r.query} | ${ip} | ${status} | ${r.isp || ''} | ${r.country || ''} |`);
  }
  summary(`\n${listed.length} of ${results.length} listed${failed.length ? `, ${failed.length} could not be checked` : ''}.`);

  if (listed.length && failOnListed) {
    process.exitCode = 1;
    console.log(`::error::${listed.length} address(es) on the IPWHOIS.net blacklist: ${listed.map((r) => r.ip).join(', ')}`);
  }
  return results;
}

if (require.main === module) {
  run().catch((e) => {
    console.log(`::error::${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseList, check, run };
