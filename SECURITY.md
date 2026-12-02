# Security Policy

## Supported versions

Wireframe is pre-1.0 software. Security fixes are applied to `main` and included in the newest release. Older releases do not receive backports.

## Reporting a vulnerability

Report vulnerabilities privately through GitHub:

https://github.com/albinshr/wireframe/security/advisories/new

Do not open a public issue, pull request, or discussion for a suspected vulnerability.

Include enough detail for the maintainer to reproduce and assess the report:

- affected version, commit, or release artifact
- affected surface, such as the browser canvas, IDE extension, website import, scene import, or release workflow
- steps to reproduce
- impact and attacker requirements
- a minimal proof of concept when available

Remove credentials, personal data, and unnecessary exploit material from the report. The maintainer will triage the report and coordinate disclosure through the GitHub advisory.

## Scope

Security reports are especially important for script injection in the canvas or IDE webview, unsafe scene or website import behavior, credential-bearing URL handling, unintended local file or network access, and release-artifact supply-chain issues.
