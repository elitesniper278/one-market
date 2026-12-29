# ONE MARKET operational partner integration

This is an integration interface, not evidence that a carrier or inspection company has contracted with ONE MARKET.

## Partner onboarding
1. An owner-level admin creates a partner using `POST /api/producer-services/admin/partners`.
2. The response contains a one-time callback token. Copy it into the partner's secret manager immediately; only its SHA-256 hash is stored.
3. Keep the partner in `PENDING` until due diligence, insurance/licence checks, service regions, data protection terms and a test callback are complete.
4. An owner activates it with `PATCH /api/producer-services/admin/partners/:id/status` and body `{"status":"ACTIVE"}`.
5. Assign an active CARRIER to a freight request or an active INSPECTOR to an inspection using the matching `/admin/.../assign-partner` endpoint.

## Callback authentication
Partners call `POST /api/producer-services/partners/callback` over HTTPS with:
- `x-one-market-partner-id`: partner ID
- `x-one-market-partner-token`: one-time token returned at partner creation

Tokens are random, stored as hashes, and compared in constant time. Suspended partners and unassigned request IDs are rejected. Callbacks update only records assigned to that partner.

Carrier callback example:
```json
{
  "kind": "CARRIER",
  "requestId": "freight-request-id",
  "status": "BOOKED",
  "partnerReference": "carrier-booking-reference",
  "carrierName": "Carrier legal name",
  "trackingReference": "tracking-id"
}
```

Inspection callback example:
```json
{
  "kind": "INSPECTOR",
  "requestId": "inspection-request-id",
  "status": "PASSED",
  "inspectorName": "Inspector name",
  "inspectorOrganization": "Inspection company",
  "findings": "Inspection findings and grading details.",
  "reportReference": "provider-report-reference"
}
```

Only statuses supported by the partner kind are accepted. A carrier must provide a booking/tracking reference before BOOKED, IN_TRANSIT or DELIVERED. An inspector must provide findings and a report reference before PASSED or FAILED. Partner callback receipt is not independent proof that the physical service was performed; reports, tracking and evidence still require operational review.

## Security and operational limits
- Do not activate a partner without verifying its legal identity, licences, insurance, service areas, cold-chain capability, data protection obligations and escalation contacts.
- Do not send customer identity documents or payment credentials through partner callbacks.
- Callback endpoints are rate-limited by the shared API middleware. Partners should retry transient 5xx responses with exponential backoff and use their request ID/reference for reconciliation.
- No carrier booking, inspection appointment, insurance cover or service-level guarantee exists until a real partner is contracted and confirms the specific request.
- Partner callback credentials must be rotated by creating a replacement partner integration record and suspending the old record; there is no token retrieval endpoint.
