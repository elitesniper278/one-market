# ONE MARKET in-app order messaging

Private buyer/seller conversations are linked to an eligible order. Direct contact is unavailable before the order is paid or accepted, and conversations cannot be created for unrelated users.

## API
- `POST /api/messages/orders/:orderId/conversation` creates or returns the order's unique conversation.
- `GET /api/messages/conversations` lists conversations for the signed-in buyer or seller.
- `GET /api/messages/conversations/:id/messages` reads the conversation and marks incoming messages as read.
- `POST /api/messages/conversations/:id/messages` with `{"body":"..."}` sends a text message.

All endpoints require the normal authenticated session and CSRF token for browser mutations. Every query checks buyer/seller participation. Messages are plain text, limited to 4,000 characters, and capped at 200 messages per read response. Cancelled/refunded orders cannot receive new messages.

This is request/response messaging, not live WebSocket delivery, voice calling, file attachments or end-to-end encryption. A future real-time layer should preserve the same participant checks and add moderation/reporting, retention controls, unread delivery notifications and abuse throttling.
