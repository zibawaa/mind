# Security Policy

Mind is designed to run **100% locally** (`127.0.0.1`) with zero external API keys or telemetry.

## Built-In Security Guarantees
- **Automatic Local Session Token:** The bridge generates a 256-bit random session token at `.mind-data/session.token` (`0600`) and validates it using constant-time comparison (`crypto.timingSafeEqual`) on every HTTP request (`Authorization: Bearer`) and WebSocket upgrade (`Sec-WebSocket-Protocol: mind.token.<hex>`).
- **Strict Origin & Host Allowlist:** Rejects non-localhost `Host` headers (DNS rebinding protection) and foreign `Origin` headers (CSWSH protection). No wildcard CORS.
- **Sandboxed Mockup Execution:** Agent-generated HTML mockups render inside `<iframe sandbox="" />` with an injected strict Content Security Policy (`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;`) and stripped `<script>`, `<base>`, `<meta refresh>`, and `on*` handlers.
- **Localhost-Only Live Embeds:** Opt-in live dev-server cards strictly allow `localhost` / `127.0.0.1` URLs.
- **File & Mesh Safety:** Local image uploads enforce workspace `realpath` confinement, 5 MB limits, binary magic-byte sniffing, and SVG `<script>`/`<foreignObject>` sanitization. 3D OBJ/GLB loaders enforce strict vertex/face caps.
- **Prompt-Injection Defense:** Strips invisible Unicode BiDi/tag-block characters and tags board data explicitly as untrusted user content.

## Reporting a Vulnerability
Please **do not** open a public GitHub issue for security bugs. Use GitHub's **Private Vulnerability Reporting** (Security → Advisories → Report a vulnerability) and include steps to reproduce. We aim to respond within 48 hours.
