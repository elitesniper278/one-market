# ONE MARKET — communications integration readiness

**Status reviewed: 30 December 2026.** This records implemented code versus live-provider dependencies. A configured code path is not proof that a message was delivered.

## In-app order messaging

- Authenticated buyer/seller conversations are tied to eligible orders.
- Server-sent events (SSE) now provide near-real-time message notifications to the open conversation.
- The stream is same-origin, session-authenticated and checks conversation participation.
- Browser polling remains as a fallback if the event stream disconnects.
- Messages remain text-only. There are no attachments, push notifications, read receipts beyond server-side read timestamps, or voice/video calling.

SSE is a single-process polling implementation. Before horizontal scaling or high traffic, replace the per-connection database poll with a shared pub/sub or managed realtime service and add connection limits/metrics.

## SMS

An Africa's Talking adapter and notification outbox worker are implemented. The worker retries failed sends and records provider references.

Required Render environment:
- `SMS_PROVIDER=africas_talking`
- `AT_USERNAME`
- `AT_API_KEY`
- Optional `AT_SENDER_ID` after sender-ID approval
- Optional `AT_SMS_URL` (otherwise Africa's Talking default endpoint)

Before live use: open and fund an Africa's Talking account, complete sender-ID/brand approval as required, confirm Kenyan route pricing and DND/consent rules, set a spending cap, and run a test to opted-in numbers only.

## WhatsApp

A generic HTTP adapter exists, but it is not a verified Meta WhatsApp Cloud API integration. It sends a provider-neutral JSON payload.

Required current environment:
- `WHATSAPP_PROVIDER=http`
- `WHATSAPP_API_URL`
- `WHATSAPP_API_TOKEN`

Before live use: choose a supported BSP or build a provider-specific Meta Cloud API adapter; complete Meta business/number verification and template approval; capture opt-in; handle inbound status webhooks, template windows, opt-outs and retries. Do not send unsolicited promotional messages.

## Voice/video calling

Not implemented. Production calling needs:
- WebRTC peer-connection UI and authenticated signaling (offer/answer/ICE);
- persistent call state, participant/role checks, abuse controls and call expiry;
- STUN/TURN infrastructure (TURN is essential for reliable connections across restrictive mobile networks);
- explicit microphone/camera permissions and clear call-state/consent UI;
- privacy/retention policy and operational monitoring.

A free public STUN server alone is not a reliable production calling solution. Do not claim calls are enabled until two independent networks/devices complete audio/video, reconnect, permission-denial and call-termination tests.

## Operational safety

- Keep phone numbers E.164 formatted and validate Kenyan consent/opt-out.
- Do not include passwords, delivery PINs, full payment credentials or sensitive identity documents in notifications.
- Use approved transactional templates for order events; marketing consent must be separate.
- Do not log provider tokens, full message bodies or unnecessary personal data.
- Monitor queued, sent, failed, retrying and dead-letter counts.
- Provider credentials must be stored only in Render secret environment variables, never committed to Git.

## Current production status

No Africa's Talking, WhatsApp BSP/Meta credentials or approved sender/number are configured in production. The adapters are therefore dormant. In-app text chat is deployed with SSE; voice/video calling is not available.
