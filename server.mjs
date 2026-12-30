import { createInterface } from 'node:readline';
import { readToolArguments } from './tool-input.mjs';
import {
  DEFAULT_API,
  PACKAGE_VERSION,
  checkAccount,
  explainError,
  formatAccount,
  formatErrorRule,
  formatSearchResults,
  formatValidationReport,
  normalizeApi,
  normalizeLang,
  searchErrors,
  validateInvoice,
} from './lib.mjs';

const PROTOCOL_VERSIONS = new Set(['2025-06-18', '2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL_VERSION = '2024-11-05';

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const TOOLS = [
  {
    name: 'validate_invoice',
    description:
      'Send the selected EU e-invoice (XML or PDF/A-3) to the EInvoiceLint API for KoSIT/Mustang validation. Returns findings and fix hints. Each execution consumes one validation from the applicable quota; retrying consumes another. Does not modify the invoice.',
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: 'object',
      properties: {
        filePath: {
          type: 'string',
          description: 'Absolute or relative path to a local .xml or .pdf invoice file to validate.',
        },
        xml: {
          type: 'string',
          description: 'Raw invoice XML content (UBL or CII). Use either "xml" or "filePath", not both.',
        },
        filename: {
          type: 'string',
          description: 'Optional filename hint (for example "invoice.xml" or "factur-x.pdf").',
        },
        rules: {
          type: 'string',
          description: 'Optional pinned rules version, or "next" to also check Peppol UBL invoices against the upcoming release without changing the verdict (X-Rules-Version header; requires a Pro API key).',
        },
        lang: {
          type: 'string',
          enum: ['en', 'de', 'fr'],
          description: 'Language for error titles and fix hints (default: "en").',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'explain_error',
    description:
      'Look up a specific e-invoice validation rule or error code (for example BR-DE-15, BR-CO-13, BR-FR-05, PEPPOL-EN16931-R008, PDFA3-CONFORMANCE) and return its meaning, common cause, fix steps, and UBL/CII XML snippets.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: 'Validation rule/error code (case-insensitive).',
        },
        lang: {
          type: 'string',
          enum: ['en', 'de', 'fr'],
          description: 'Language for explanation text (default: "en").',
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_errors',
    description:
      'Search the EinvoiceLint catalog of XRechnung, ZUGFeRD, Factur-X, Peppol, EN 16931, and PDF/A-3 validation rules by keyword, standard, or layer.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Keyword or code fragment (for example "Leitweg", "VAT", "BR-FR", "rounding").',
        },
        standard: {
          type: 'string',
          description: 'Optional filter by standard substring (for example "XRechnung", "Peppol", "Factur-X", "EN 16931").',
        },
        layer: {
          type: 'string',
          enum: ['xml', 'pdf'],
          description: 'Optional filter by validation layer.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum number of rules to return (default: 15).',
        },
        lang: {
          type: 'string',
          enum: ['en', 'de', 'fr'],
          description: 'Language for rule titles (default: "en").',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'check_quota',
    description:
      'Check the plan and remaining monthly quota for the API key configured via EINVOICELINT_API_KEY.',
    annotations: READ_ONLY_ANNOTATIONS,
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

function toolResult(text, { isError = false } = {}) {
  return {
    content: [{ type: 'text', text }],
    ...(isError ? { isError: true } : {}),
  };
}

export async function callTool(name, rawArgs = {}, options = {}) {
  const tool = TOOLS.find((entry) => entry.name === name);
  if (!tool) return toolResult(`Unknown tool: ${name}`, { isError: true });
  const { args, error } = readToolArguments(tool, rawArgs);
  if (error) return toolResult(`Error: ${error}`, { isError: true });
  const api = normalizeApi(options.api ?? process.env.EINVOICELINT_API_URL ?? DEFAULT_API);
  const key = options.key ?? process.env.EINVOICELINT_API_KEY ?? '';
  const fetchImpl = options.fetchImpl ?? fetch;
  const lang = normalizeLang(args.lang);

  try {
    if (name === 'validate_invoice') {
      const report = await validateInvoice({
        filePath: args.filePath,
        xml: args.xml,
        filename: args.filename,
        rules: args.rules,
        api,
        key,
        fetchImpl,
      });
      return toolResult(formatValidationReport(report, { lang, api }));
    }

    if (name === 'explain_error') {
      const rule = await explainError({ code: args.code, api, fetchImpl });
      return toolResult(formatErrorRule(rule, { lang, api }));
    }

    if (name === 'search_errors') {
      const results = await searchErrors({
        query: args.query,
        standard: args.standard,
        layer: args.layer,
        limit: args.limit,
        api,
        fetchImpl,
      });
      return toolResult(formatSearchResults(results, { lang, api }));
    }

    if (name === 'check_quota') {
      const account = await checkAccount({ api, key, fetchImpl });
      return toolResult(formatAccount(account));
    }

    return toolResult(`Unknown tool: ${name}`, { isError: true });
  } catch (err) {
    const statusHint =
      err?.status === 429 && !key
        ? `\nTip: Get a free API key (100 validations/month) at ${api}/#pricing and set EINVOICELINT_API_KEY.`
        : '';
    return toolResult(`Error: ${err?.message || String(err)}${statusHint}`, { isError: true });
  }
}

export async function handleRequest(message, options = {}) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }

  const { id, method, params } = message;
  const isNotification = id === undefined || id === null;

  if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
    return null;
  }

  if (method === 'initialize') {
    const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
    const protocolVersion = PROTOCOL_VERSIONS.has(requested) ? requested : DEFAULT_PROTOCOL_VERSION;
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: {
          tools: {},
        },
        serverInfo: {
          name: 'einvoicelint-mcp',
          version: PACKAGE_VERSION,
        },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id, result: {} };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: TOOLS,
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    if (typeof toolName !== 'string' || !toolName) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing tool name' } };
    }
    const result = await callTool(toolName, params?.arguments, options);
    return { jsonrpc: '2.0', id, result };
  }

  if (isNotification) {
    return null;
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export function startStdioServer(options = {}) {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const rl = createInterface({ input, crlfDelay: Infinity });

  const writeMessage = (msg) => {
    if (msg) output.write(`${JSON.stringify(msg)}\n`);
  };

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeMessage({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    try {
      const response = await handleRequest(parsed, options);
      writeMessage(response);
    } catch (err) {
      const id = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed.id ?? null : null;
      writeMessage({ jsonrpc: '2.0', id, error: { code: -32603, message: err?.message || 'Internal error' } });
    }
  });

  return rl;
}
