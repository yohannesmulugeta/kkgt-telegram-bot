# Order Request Workflow

Phase 4 lets a verified Telegram customer submit one approved product request from the product detail page.

Supported intents:

- `order`
- `quotation`
- `availability_check`

The request is not a confirmed sale. KKGT must still confirm availability, price, payment arrangements, and delivery.

## Flow

1. The customer opens an approved public product.
2. The app requires a valid Telegram Mini App session before submission.
3. The customer selects an active pack size, quantity, delivery or pickup, contact details, and optional note.
4. The frontend validates for usability with shared Zod schemas.
5. `POST /api/customer/order-requests` validates the bearer token and ignores any customer ID from the browser.
6. The server calls `create_customer_order_request` with the verified customer ID.
7. PostgreSQL validates the customer, product publication, approved source document, active pack size, telephone, quantity, idempotency key, and delivery address rule.
8. PostgreSQL creates the order request, request item, initial status history, activity log, and notification outbox row atomically.

## Data Rules

Request numbers are generated as `AGR-YYYY-00001` by the existing database sequence. Product names, pack-size labels, customer contact details, telephone, region, city, delivery address, and note are snapshotted at submission time.

Quantity is the number of selected packs or units. The app does not calculate application rates, coverage, carton conversion, or required pesticide quantity.

## Customer History

Customers can view `/requests` and `/requests/:requestNumber`. The API filters by the authenticated customer ID from the JWT and returns customer-safe DTOs only.

## Deferred

Staff status updates, inventory reservation, checkout, payment, invoices, delivery operations, and attachment upload are not part of Phase 4.
