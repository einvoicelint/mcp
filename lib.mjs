import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

export const DEFAULT_API = 'https://einvoicelint.com';
export const PACKAGE_VERSION = '0.1.1';
const USER_AGENT = `einvoicelint-mcp/${PACKAGE_VERSION}`;
const SUPPORTED_LANGS = new Set(['en', 'de', 'fr']);

export function normalizeApi(api) {
  return String(api || DEFAULT_API).trim().replace(/\/+$/, '') || DEFAULT_API;
}

export function normalizeLang(lang) {
  const value = String(lang || 'en').trim().toLowerCase();
  return SUPPORTED_LANGS.has(value) ? value : 'en';
}

export function pickText(value, lang = 'en') {
  if (!value) return '';
  if (typeof value === 'object') return value[lang] || value.en || value.de || value.fr || '';
  return String(value);
}

export function docsLink(url, api = DEFAULT_API, lang = 'en') {
  if (!url) return '';
  const base = normalizeApi(api);
  if (!url.startsWith('/')) return url;
  if (lang !== 'en' && url.startsWith('/errors/')) return `${base}/${lang}${url}`;
  return `${base}${url}`;
}

async function parseJson(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { ok: false, error: text || `HTTP ${res.status}` };
  }
}

function makeApiError(res, data) {
  const err = new Error(data?.error || `HTTP ${res.status}`);
  err.status = res.status;
  if (data?.code) err.code = data.code;
  return err;
}

function sanitizeHeaderFilename(name, fallback = 'invoice.xml') {
  const cleaned = String(name || '')
    .replace(/[\r\n]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .trim();
  return cleaned || fallback;
}

/**
 * Validate an XML string or local .xml/.pdf invoice file against EinvoiceLint.
 */
export async function validateInvoice({
  filePath,
  xml,
  filename,
  rules,
  api = DEFAULT_API,
  key = '',
  fetchImpl = fetch,
} = {}) {
  const hasFile = typeof filePath === 'string' && filePath.trim().length > 0;
  const hasXml = typeof xml === 'string' && xml.trim().length > 0;

  if (!hasFile && !hasXml) {
    throw new Error('Provide either "filePath" (path to a local .xml or .pdf file) or "xml" (raw invoice XML string).');
  }
  if (hasFile && hasXml) {
    throw new Error('Provide either "filePath" or "xml", not both.');
  }

  let body;
  let contentType;
  let headerFilename;

  if (hasFile) {
    const raw = await readFile(filePath);
    const isPdf = extname(filePath).toLowerCase() === '.pdf' || raw.subarray(0, 5).toString('latin1') === '%PDF-';
    body = raw;
    contentType = isPdf ? 'application/pdf' : 'application/xml';
    headerFilename = sanitizeHeaderFilename(filename || basename(filePath), isPdf ? 'invoice.pdf' : 'invoice.xml');
  } else {
    body = xml;
    contentType = 'application/xml';
    headerFilename = sanitizeHeaderFilename(filename || 'invoice.xml', 'invoice.xml');
  }

  const headers = {
    'Content-Type': contentType,
    'X-Filename': headerFilename,
    'User-Agent': USER_AGENT,
  };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (rules && String(rules).trim()) headers['X-Rules-Version'] = String(rules).trim();

  const res = await fetchImpl(`${normalizeApi(api)}/api/v1/validate`, {
    method: 'POST',
    headers,
    body,
  });
  const data = await parseJson(res);
  if (!res.ok || data.ok === false) {
    throw makeApiError(res, data);
  }
  return data;
}

/**
 * Fetch detailed explanation and XML snippets for a single error/rule code.
 */
export async function explainError({ code, api = DEFAULT_API, fetchImpl = fetch } = {}) {
  const normalized = String(code || '').trim();
  if (!normalized) {
    throw new Error('Provide an error code (for example "BR-DE-15", "BR-CO-13", "BR-FR-05", or "PDFA3-CONFORMANCE").');
  }
  const res = await fetchImpl(`${normalizeApi(api)}/api/v1/errors/${encodeURIComponent(normalized)}`, {
    method: 'GET',
    headers: { 'User-Agent': USER_AGENT },
  });
  const data = await parseJson(res);
  if (!res.ok || data.ok === false) {
    throw makeApiError(res, data);
  }
  return data.rule;
}

/**
 * Search the EinvoiceLint error catalog.
 */
export async function searchErrors({
  query = '',
  standard = '',
  layer = '',
  limit = 15,
  api = DEFAULT_API,
  fetchImpl = fetch,
} = {}) {
  const res = await fetchImpl(`${normalizeApi(api)}/api/v1/errors`, {
    method: 'GET',
    headers: { 'User-Agent': USER_AGENT },
  });
  const data = await parseJson(res);
  if (!res.ok || data.ok === false) {
    throw makeApiError(res, data);
  }

  const q = String(query || '').trim().toLowerCase();
  const std = String(standard || '').trim().toLowerCase();
  const lyr = String(layer || '').trim().toLowerCase();
  const maxItems = Math.max(1, Math.min(50, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : 15));

  const rules = Array.isArray(data.rules) ? data.rules : [];
  const filtered = rules.filter((rule) => {
    if (std && !String(rule.standard || '').toLowerCase().includes(std)) return false;
    if (lyr && String(rule.layer || '').toLowerCase() !== lyr) return false;
    if (!q) return true;
    const haystack = [
      rule.code,
      rule.standard,
      rule.btField,
      rule.title?.en,
      rule.title?.de,
      rule.title?.fr,
      rule.summary?.en,
      rule.summary?.de,
      rule.summary?.fr,
      rule.commonCause?.en,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  return {
    totalCatalog: rules.length,
    matched: filtered.length,
    rules: filtered.slice(0, maxItems),
  };
}

/**
 * Check API key plan and remaining quota.
 */
export async function checkAccount({ api = DEFAULT_API, key = '', fetchImpl = fetch } = {}) {
  if (!key) {
    throw new Error(`No API key configured. Set EINVOICELINT_API_KEY in your MCP server env. Get a free key (100 validations/month): ${normalizeApi(api)}/#pricing`);
  }
  const res = await fetchImpl(`${normalizeApi(api)}/api/v1/account`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      'User-Agent': USER_AGENT,
    },
  });
  const data = await parseJson(res);
  if (!res.ok || data.ok === false) {
    throw makeApiError(res, data);
  }
  return data;
}

export function formatValidationReport(report, { lang = 'en', api = DEFAULT_API } = {}) {
  const l = normalizeLang(lang);
  const errors = report?.summary?.errors ?? 0;
  const warnings = report?.summary?.warnings ?? 0;
  const isValid = typeof report?.valid === 'boolean' ? report.valid : errors === 0;
  const format = report?.format || 'unknown';
  const engines = Array.isArray(report?.enginesUsed) && report.enginesUsed.length ? ` | engines: ${report.enginesUsed.join(', ')}` : '';
  const rulesVersion = report?.rulesVersion ? ` | rules: ${report.rulesVersion}` : '';
  const notVerified = report?.verification?.complete === false
    ? report.verification.unverified.map(({ layer, reason }) => `${layer} (${reason})`).join(', ')
    : '';
  if (report?.status === 'unsupported_format') return 'UNSUPPORTED FORMAT — ' + format + ' (not verified)';
  const statusLine = report?.degraded ? 'INCOMPLETE (FALLBACK ENGINE)' : isValid ? `VALID${notVerified ? ', NOT FULLY VERIFIED' : ''}` : 'INVALID';

  const lines = [
    `${isValid && !report?.degraded ? 'PASS' : 'FAIL'} — ${statusLine} (${format}${engines}${rulesVersion})`,
    `Summary: ${errors} error(s), ${warnings} warning(s)`,
  ];

  if (notVerified) lines.push(`Not verified: ${notVerified}`);

  if (report?.degraded) {
    lines.push('Warning: Official validation engine was temporarily unavailable; fallback checks only. Retry for a full KoSIT/Mustang verdict.');
  }

  const next = report?.nextRules;
  if (next) {
    const label = `Upcoming rules: ${next.name} ${next.version} (mandatory from ${next.mandatoryFrom})`;
    lines.push(next.valid === null ? `${label}: ${next.status} — ${next.reason}` : `${label}: ${next.valid ? 'PASS' : 'FAIL'}`);
    if (next.newErrors?.length) lines.push(`  new errors: ${next.newErrors.join(', ')}`);
    if (next.resolvedErrors?.length) lines.push(`  no longer errors: ${next.resolvedErrors.join(', ')}`);
  }

  const findings = Array.isArray(report?.findings) ? report.findings : [];
  if (findings.length === 0) {
    lines.push('No findings reported.');
  } else {
    lines.push('', 'Findings:');
    for (const f of findings) {
      const sev = String(f.severity || 'info').toUpperCase();
      const title = pickText(f.title, l);
      const explanation = pickText(f.explanation, l);
      const fix = pickText(f.fix, l);
      const rawMessage = f.rawMessage || pickText(f.message, l);
      const location = f.xpath || f.location || '';
      const link = f.docsUrl ? docsLink(f.docsUrl, api, l) : '';
      lines.push(`- [${sev}] ${f.code || 'RULE'}${title ? ` — ${title}` : ''}`);
      if (f.btField) lines.push(`  field: ${f.btField}`);
      if (location) lines.push(`  xpath: ${location}`);
      if (explanation && explanation !== title) lines.push(`  why: ${explanation}`);
      if (rawMessage && rawMessage !== title && rawMessage !== explanation) lines.push(`  detail: ${rawMessage}`);
      if (fix) lines.push(`  fix: ${fix}`);
      if (link) lines.push(`  docs: ${link}`);
    }
  }

  return lines.join('\n');
}

export function formatErrorRule(rule, { lang = 'en', api = DEFAULT_API } = {}) {
  const l = normalizeLang(lang);
  const lines = [
    `${rule.code} — ${pickText(rule.title, l)}`,
    `Standard: ${rule.standard || 'N/A'} | Layer: ${rule.layer || 'N/A'} | Severity: ${rule.severity || 'error'}`,
  ];
  if (rule.btField) lines.push(`Field: ${rule.btField}`);
  const summary = pickText(rule.summary, l);
  const commonCause = pickText(rule.commonCause, l);
  const fix = pickText(rule.fix, l);
  if (summary) lines.push('', `Summary: ${summary}`);
  if (commonCause) lines.push('', `Common cause: ${commonCause}`);
  if (fix) lines.push('', `How to fix: ${fix}`);
  if (rule.ublSnippet) lines.push('', 'UBL XML snippet:', '```xml', rule.ublSnippet, '```');
  if (rule.ciiSnippet) lines.push('', 'CII XML snippet:', '```xml', rule.ciiSnippet, '```');
  if (rule.slug) lines.push('', `Docs: ${docsLink(`/errors/${rule.slug}`, api, l)}`);
  return lines.join('\n');
}

export function formatSearchResults({ totalCatalog, matched, rules }, { lang = 'en', api = DEFAULT_API } = {}) {
  const l = normalizeLang(lang);
  if (!rules.length) {
    return `No matching rules found (searched ${totalCatalog} rules in catalog).`;
  }
  const lines = [`Showing ${rules.length} of ${matched} matching rule(s) (${totalCatalog} total in catalog):`, ''];
  for (const r of rules) {
    const title = pickText(r.title, l);
    const meta = [r.standard, r.layer, r.btField].filter(Boolean).join(' | ');
    const link = r.slug ? docsLink(`/errors/${r.slug}`, api, l) : '';
    lines.push(`- ${r.code}: ${title}${meta ? ` (${meta})` : ''}`);
    if (link) lines.push(`  docs: ${link}`);
  }
  return lines.join('\n');
}

export function formatAccount(account) {
  const planLabel = account.planName || account.plan || 'unknown';
  const lines = [`Plan: ${planLabel}${account.status ? ` (${account.status})` : ''}`];
  const limit = typeof account.monthlyLimit === 'number' ? account.monthlyLimit : account.limit;
  if (typeof account.used === 'number' && typeof limit === 'number') {
    const remaining = Math.max(0, limit - account.used);
    const kind = account.oneTime ? 'Credits' : 'Monthly quota';
    lines.push(`${kind}: ${account.used} used / ${limit} total (${remaining} remaining)`);
  }
  if (account.expiresAt) lines.push(`Expires: ${account.expiresAt}`);
  if (account.isTeamKey) lines.push(`Key type: team key${account.label ? ` (${account.label})` : ''}`);
  return lines.join('\n');
}
