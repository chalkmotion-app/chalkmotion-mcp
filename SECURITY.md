# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `1.2.x` | Yes |
| `< 1.2.0` | No |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities in `chalkmotion-mcp` or `https://chalkmotion.app`.

Instead, report vulnerabilities privately via GitHub Security Advisories on this repository (**Security -> Advisories -> Report a vulnerability**) or email **security@chalkmotion.app** with:
- Affected component (`chalkmotion-mcp` client, `https://chalkmotion.app/mcp`, or API endpoint)
- Clear reproduction steps or proof of concept
- Expected security impact

We aim to acknowledge reports within 48 hours and ship fixes promptly.

## Credential Hygiene

- Never commit `CHALKMOTION_API_KEY` (`cm_live_...`) to source control or share it in issue logs.
- Pass credentials exclusively through your MCP client's `env` block or `Authorization: Bearer` header.
- Revoke and rotate compromised keys immediately at [chalkmotion.app/#pricing](https://chalkmotion.app/#pricing).
