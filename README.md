<p>
  <a href="https://einvoicelint.com/mcp">
    <img src="https://einvoicelint.com/public/logo-512.png" alt="EInvoiceLint" width="56" height="56" />
  </a>
</p>

# `@einvoicelint/mcp`

[![einvoicelint/mcp MCP server](https://glama.ai/mcp/servers/einvoicelint/mcp/badges/score.svg)](https://glama.ai/mcp/servers/einvoicelint/mcp)
[![EInvoiceLint MCP server](https://mcprush.com/badge/einvoicelint-mcp/compact.svg)](https://mcprush.com/to/einvoicelint-mcp?ref=badge)
[![M8ven Score](https://m8ven.ai/badge/mcp/einvoicelint-mcp-u3mg7n?v=103c0907c552b4c72e092f51f75cae69)](https://m8ven.ai/mcp/einvoicelint-mcp-u3mg7n?s=readme)
[![npm version](https://img.shields.io/npm/v/@einvoicelint/mcp)](https://www.npmjs.com/package/@einvoicelint/mcp)

Zero-dependency **MCP (Model Context Protocol)** server for [EInvoiceLint](https://einvoicelint.com/mcp) ([npm](https://www.npmjs.com/package/@einvoicelint/mcp)). Lets Cursor, Claude Code, Claude Desktop, VS Code, and Antigravity validate **XRechnung**, **ZUGFeRD**, **Factur-X**, **Peppol BIS 3**, **Spain SPFE**, and **EN 16931** e-invoices (XML and PDF/A-3) via **KoSIT + Mustang** and inspect human-readable rule explanations with UBL/CII XML fix snippets.

## Tools

| Tool | Description |
| --- | --- |
| `validate_invoice` | Validate a local `.xml`/`.pdf` file path or raw invoice XML string. Returns validity, format, summary, findings, fix hints, and docs links. Supports optional `lang` (`en`/`de`/`fr`) and `rules` version pinning (Pro). |
| `explain_error` | Look up a rule/error code (e.g. `BR-DE-15`, `BR-CO-13`, `BR-FR-05`, `PEPPOL-EN16931-R008`, `PDFA3-CONFORMANCE`) with cause, fix steps, and UBL/CII XML snippets. |
| `search_errors` | Search the EinvoiceLint error catalog by keyword, standard, or layer (`xml` / `pdf`). |
| `check_quota` | Check the plan and remaining monthly quota for `EINVOICELINT_API_KEY`. |

## Setup

Works without an API key (rate-limited free tier). For higher limits and CI/CD, get a free key at [einvoicelint.com/#pricing](https://einvoicelint.com/#pricing) and set `EINVOICELINT_API_KEY`.

### Cursor / Claude Desktop / VS Code / Antigravity

Add to your MCP config JSON:

```json
{
  "mcpServers": {
    "einvoicelint": {
      "command": "npx",
      "args": ["-y", "@einvoicelint/mcp"],
      "env": {
        "EINVOICELINT_API_KEY": "your-optional-api-key"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add einvoicelint -e EINVOICELINT_API_KEY=your-optional-api-key -- npx -y @einvoicelint/mcp
```

## Environment Variables

- `EINVOICELINT_API_KEY` — optional Bearer token for higher quota, priority queue, and pinned rules versions.
- `EINVOICELINT_API_URL` — optional API base URL (default: `https://einvoicelint.com`).

## Local Development

```bash
node bin/einvoicelint-mcp.mjs --help
```

## Links

- Setup guide & docs: [einvoicelint.com/mcp](https://einvoicelint.com/mcp)
- npm package: [@einvoicelint/mcp](https://www.npmjs.com/package/@einvoicelint/mcp)
- Validation benchmark: [einvoicelint.com/benchmark](https://einvoicelint.com/benchmark)
- Zero-retention privacy & EU DPA: [einvoicelint.com/dpa](https://einvoicelint.com/dpa)

## License

MIT
