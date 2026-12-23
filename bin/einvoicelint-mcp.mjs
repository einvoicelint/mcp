#!/usr/bin/env node
import { PACKAGE_VERSION, DEFAULT_API } from '../lib.mjs';
import { startStdioServer } from '../server.mjs';

const args = process.argv.slice(2);

if (args.includes('-h') || args.includes('--help')) {
  process.stdout.write(`einvoicelint-mcp v${PACKAGE_VERSION}

Stdio MCP server for EinvoiceLint (XRechnung, ZUGFeRD, Factur-X, Peppol BIS 3, EN 16931).

Environment variables:
  EINVOICELINT_API_KEY   Optional API key (free 100/month key: ${DEFAULT_API}/#pricing)
  EINVOICELINT_API_URL   Optional API base URL (default: ${DEFAULT_API})

Tools:
  validate_invoice       Validate XML string or local .xml/.pdf invoice file
  explain_error          Explain a rule/error code with UBL/CII XML fix snippets
  search_errors          Search the EinvoiceLint error catalog
  check_quota            Check API key plan and remaining monthly quota
`);
  process.exit(0);
}

if (args.includes('-v') || args.includes('--version')) {
  process.stdout.write(`${PACKAGE_VERSION}\n`);
  process.exit(0);
}

startStdioServer();
