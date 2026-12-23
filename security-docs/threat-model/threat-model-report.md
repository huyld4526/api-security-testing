# Threat Model Report — Cặp 3

## 1. System Overview

Three isolated targets supply deliberately vulnerable practice surfaces: upstream OWASP crAPI, upstream OWASP Juice Shop, and a paired FastAPI mobile API (v1 intentionally vulnerable, v2 patched). Pair 1 and Pair 2 scan these lab services and submit normalized findings for comparison with source-verified mobile ground truth.

## 2. System Components

- crAPI: official multi-service microservice training application with web gateway and data stores.
- Juice Shop: official intentionally insecure web application/Docker image.
- Mobile Client: sample Python request simulator; no APK is claimed.
- API Gateway/Backend: FastAPI routes for registration, login, profile, orders and admin operation.
- Authentication Service: local login/token creation and JWT validation.
- Database: in-memory seeded fixture store (resets when process restarts; lab only).
- JWT: bearer credential carrying identity (v2 carries minimal claims).
- HTTP/HTTPS: host-published ports bind to loopback by default; TLS terminates at optional interception proxy for local test capture.
- Proxy: mitmproxy addon captures selected API metadata, redacts sensitive headers and omits bodies before persistence; ZAP can be used as an alternate proxy.

## 3. Trust Boundaries

1. External scanner/mobile device to host-published localhost ports.
2. Interception proxy to backend, where TLS may be terminated for inspection.
3. Authenticated client input to authorization-sensitive object and admin functions.
4. Target containers across the Compose bridge network. Do not bind lab services to public interfaces.

## 4. Data Flow

Client submits credentials; backend issues JWT; client sends bearer token with API calls; backend authenticates and authorizes before reading/updating in-memory profiles/orders. Proxy observes configured API flows, stores redacted metadata only. Scanners send test requests to each target and findings are normalized and compared to verified GT. DFD is in `data-flow-diagram.mmd`.

## 5. Attack Surface

Mobile: `/api/register`, `/api/login`, `/api/users/{user_id}`, `/api/orders/{order_id}`, `/api/admin/users`, and v1 `/debug/config`. crAPI and Juice Shop expose their own documented and intentionally vulnerable upstream routes; exact inventory changes by upstream release, so retrieve runtime spec/current inventory before scanning. Proxy listener and CA trust are sensitive lab surfaces.

## 6. Assets

Account credentials, session JWTs, profile/email properties, order records, role assignment, signing key, scan evidence, and target service availability.

## 7. Threat Actors

Unauthenticated internet user if accidentally exposed; malicious authenticated user; compromised mobile device; scanner/operator with proxy CA access; malicious or compromised upstream dependency. Scope is a local authorized lab.

## 8. STRIDE Analysis

| Component/flow | Spoofing | Tampering | Repudiation | Information disclosure | DoS | Elevation of privilege |
|---|---|---|---|---|---|---|
| Mobile client ↔ API | stolen/forged JWT | request/property alteration | weak audit trail | token/profile leakage via proxy | request bursts | role spoofing/mass assignment |
| Auth/JWT | weak signing key/credential policy | token claims | insufficient login audit | debug secret disclosure | login abuse | forged role/long-lived token |
| Profile/order store | identity confusion | cross-user record edits | no durable audit | BOLA / excess properties | memory exhaustion | ownership bypass |
| Admin function | user impersonation | admin action changes | absent audit | broad user listing | costly listing | BFLA |
| mitmproxy/ZAP | rogue proxy | traffic modification | captured metadata can be altered | CA/token capture | proxy saturation | proxy credential misuse |
| crAPI / Juice Shop | target identity/session abuse | upstream challenge surface | depends on upstream | intentionally vulnerable records | resource abuse | known lab weaknesses |

## 9. Risk Assessment

High: BOLA, mass assignment, BFLA, exposed secrets, weak JWT handling in v1. Medium: weak registration controls and traffic capture retention. High operational risk if targets are reachable outside the authorized lab. Upstream target risks are intentionally present and vary by image release. Severity labels are lab prioritization, not a production assessment.

## 10. Security Mitigations

v2 checks JWT signature and expiration, verifies resource ownership/admin privilege, limits profile updates to email, validates inputs, hides debug route, minimizes returned properties and uses generic auth errors. Compose defaults to loopback and proxy is opt-in. Use random deployment JWT secret, restrict host networking, isolate test devices, install proxy CA only on disposable devices, redact exported evidence and stop/remove containers after testing. Never infer that v2 or upstream targets are production safe from a clean scanner run.

## Target-specific notes

- **crAPI:** official vulnerable training stack; follow upstream release instructions; internal databases remain un-published to host by default. Review upstream environment switches before startup.
- **Juice Shop:** official vulnerable app; bind to loopback and only expose to test network. Its bundled `swagger.yml` covers B2B API subset only; do not mistake it for full app inventory.
- **Mobile Demo:** in-memory credentials/orders are fixtures, not real users. v1 intentionally contains findings enumerated in Ground Truth. v2 mitigation is tested by pytest. HTTP is used locally to enable proxy labs; real mobile deployments require TLS.
