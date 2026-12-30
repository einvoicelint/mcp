import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { TOOLS, callTool, handleRequest } from '../server.mjs';

function startMockApi() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const json = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (req.method === 'POST' && url.pathname === '/api/v1/validate') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const xml = Buffer.concat(chunks).toString('utf8');
        const valid = xml.includes('Invoice');
        json(200, {
          ok: true,
          valid,
          status: valid ? 'valid' : 'invalid',
          format: 'XRechnung 3.0.2 (UBL)',
          findings: valid ? [] : [{ severity: 'error', code: 'BR-DE-15', message: 'BuyerReference missing' }],
          verification: { complete: true, unverified: [] },
        });
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/errors/BR-DE-15') {
      json(200, {
        ok: true,
        rule: {
          code: 'BR-DE-15',
          standard: 'XRechnung',
          layer: 'xml',
          title: 'Missing BuyerReference (Leitweg-ID)',
          cause: 'BT-10 is required for German public-sector invoices.',
          fix: 'Add cbc:BuyerReference with the recipient Leitweg-ID.',
          xmlSnippet: '<cbc:BuyerReference>991-12345-67</cbc:BuyerReference>',
        },
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/errors') {
      json(200, {
        ok: true,
        total: 1,
        rules: [
          {
            code: 'BR-DE-15',
            standard: 'XRechnung',
            layer: 'xml',
            title: { en: 'Missing BuyerReference (Leitweg-ID)' },
          },
        ],
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/v1/account') {
      json(200, {
        ok: true,
        plan: 'pro-49',
        used: 12,
        limit: 15000,
        remaining: 14988,
      });
      return;
    }

    json(404, { ok: false, error: 'Not found' });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, api: `http://127.0.0.1:${port}` });
    });
  });
}

test('every declared tool includes all four explicit boolean MCP annotations', () => {
  assert.equal(TOOLS.length, 4);
  for (const tool of TOOLS) {
    assert.ok(tool.annotations, `${tool.name} missing annotations`);
    for (const key of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) {
      assert.equal(typeof tool.annotations[key], 'boolean', `${tool.name}.${key} must be boolean`);
    }
    assert.equal(tool.annotations.destructiveHint, false, `${tool.name} must not be destructive`);
  }
});

test('initialize and tools/list respond per MCP JSON-RPC protocol', async () => {
  const init = await handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  const list = await handleRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['validate_invoice', 'explain_error', 'search_errors', 'check_quota']);
});

test('all four tools execute cleanly against the EInvoiceLint API', async () => {
  const { server, api } = await startMockApi();
  try {
    const validRes = await callTool('validate_invoice', { xml: '<Invoice/>' }, { api });
    assert.equal(validRes.isError, undefined);
    assert.match(validRes.content[0].text, /VALID|XRechnung/i);

    const explainRes = await callTool('explain_error', { code: 'BR-DE-15' }, { api });
    assert.equal(explainRes.isError, undefined);
    assert.match(explainRes.content[0].text, /BR-DE-15/);

    const searchRes = await callTool('search_errors', { query: 'Leitweg', limit: 5 }, { api });
    assert.equal(searchRes.isError, undefined);
    assert.match(searchRes.content[0].text, /BR-DE-15/);

    const quotaRes = await callTool('check_quota', {}, { api, key: 'eil_test_key' });
    assert.equal(quotaRes.isError, undefined);
    assert.match(quotaRes.content[0].text, /14,?988|pro-49/i);
  } finally {
    server.close();
  }
});
