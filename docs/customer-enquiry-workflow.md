# Customer Enquiry Workflow

Phase 4 uses `customer_questions` for customer-facing enquiries.

Supported types:

- `product_question`
- `callback_request`
- `sales_contact`
- `quantity_help`
- `general_question`

## Flow

1. The customer opens `/ask/:slug` or `/contact/request-callback`.
2. The app requires a verified Telegram Mini App session.
3. The customer enters name, telephone, preferred contact method, and a question or callback note.
4. The server validates the bearer token and calls `create_customer_question` with the verified customer ID.
5. PostgreSQL validates idempotency, telephone, optional public product slug, text limits, and customer existence.
6. PostgreSQL creates the enquiry, activity log, and notification outbox row atomically.

Question numbers are generated as `ENQ-YYYY-00001` from a database sequence.

## Quantity Help

`quantity_help` is for human technical review. The app does not calculate product quantity, application rates, crop diagnosis, target matching, or pesticide suitability.

The customer-facing notice is: an authorized KKGT technical team member must confirm the crop, target problem, rate, timing, and safety requirements before application.

## Ownership

The backend never accepts customer IDs from the browser. Query history uses the customer ID from the verified application JWT, and RLS remains enabled as a defensive layer.
