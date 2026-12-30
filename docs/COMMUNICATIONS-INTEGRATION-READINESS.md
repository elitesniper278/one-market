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

The notification worker now supports both a generic HTTP provider and a direct Meta WhatsApp Cloud API template adapter. The Meta adapter sends approved template messages through the Graph API; it deliberately does not send arbitrary free-form text outside approved templates.

For Meta Cloud API, configure these Render secrets/settings only after the ONE MARKET business and number are approved:
- `WHATSAPP_PROVIDER=meta_cloud`
- `WHATSAPP_API_TOKEN` (system-user access token with the required WhatsApp messaging permission)
- `WHATSAPP_PHONE_NUMBER_ID` (numeric WhatsApp Business phone-number ID)
- `WHATSAPP_GRAPH_API_VERSION` (for example `v27.0`; verify the supported version at deployment time)
- `WHATSAPP_TEMPLATE_LANGUAGE` (exact approved locale, such as `en_US`)
- `WHATSAPP_TEMPLATE_MAP` (JSON mapping each internal event key to an approved Meta template name; each template must contain exactly one body text variable for the current adapter)

Internal template keys: `RFQ_RECEIVED`, `QUOTE_REMINDER`, `INSPECTION_UPDATE`, `FREIGHT_UPDATE`, `SUPPLY_CONFIRMATION`.

The seller notification endpoint checks the seller's notification opt-in before queueing. Do not treat that as permission for marketing: promotional messages require separate, explicit consent. Before live use, complete Meta business/number verification, template approval, opt-in records, opt-out handling, webhook delivery-status reconciliation and provider credential rotation. The current adapter records provider acceptance IDs but does not yet reconcile Meta delivery/read webhooks.

Official Meta API guide: https://developers.facebook.com/documentation/business-messaging/whatsapp/overview

Africa's Talking also offers WhatsApp onboarding, but its current published Help Center lists an USD 85 onboarding fee and USD 50 monthly maintenance. Given the zero-budget requirement, do not choose that paid route unless the owner later approves the cost. See https://help.africastalking.com/en/articles/12381100-whatsapp.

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

No Africa's Talking SMS credentials or sender ID, and no Meta/BSP WhatsApp credentials or approved templates, are configured in production. External messaging is dormant. In-app text chat is deployed with SSE, with a per-user concurrent-stream cap; voice/video calling is not available.
