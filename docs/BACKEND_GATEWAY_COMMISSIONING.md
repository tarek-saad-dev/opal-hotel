# Opal Poolside — backend gateway commissioning (2026-12-07)

Status: BLOCKED for live CMS gateway switching. Frontend PR #63 merged at 0833c48647e6298aace41b4db5ee5595a430e04b and fixture CI passed. The fixture is not live Laravel acceptance. Do not enable OPAL_CMS_GATEWAY_SWITCH on production yet.

## Observed deployed source

Read-only operator scan, application root /home/opalpoolside-api/releases/opal-poolside-backend; backend Git SHA unavailable. No production writes or tests performed.

- app/Modules/Payment/Gateways/GatewayFactory.php:58–59: explicit opt-in is non-production only; `config('payment.allow_mock') && ! app()->environment('production')`.
- config/payment.php:14–31: mock opt-in is not for production.
- app/Modules/Payment/Requests/PaymentRequest.php:34 and app/Modules/Agency/Requests/AgencyPaymentRequest.php:17: gateway is validated at payment initiation.
- PaymentController.php:28 and AgencyPaymentController.php:23: payment initiation uses the validated gateway.
- PaymentService.php:264–325: references existing pending payment gateway and creates gateway-specific payment attempts. The narrow scan does not establish immutable provider selection at booking creation.
- No gateway field was found by the scan in CreateBookingRequest, BookingResource, PublicBookingResource or AgencyBookingResource. This is not proof of absence of all indirect serialization; obtain full current contract.
- Isolation of mock inventory, fulfillment, notifications and financial records from production was not established. Test files listed by the scan were not executed.

## Required backend handoff

Preferred: a dedicated HTTPS sandbox API using the same backend code, separate synthetic inventory/database, queues, storage, email/notification sinks, and mock-only payment credentials. Provide API origin, access controls, expiry/cleanup policy, return URL contract, and test agency credentials through an authorized secret channel. No production DB copy, real payment, real notifications or usable admission credentials. A private frontend test deployment can reuse the existing code and its legacy fixed-gateway mode against a loopback sandbox; a remote sandbox origin requires explicit trusted-origin support rather than weakening production checks. Do not change production APP_ENV to bypass the guard.

For the desired single CMS experience, provide authoritative environment/gateway selection at creation, or an equivalent documented safe server-side selection contract, with persistent per-reservation mode and lookup semantics. Confirm the exact request and response fields for public and agency create, GET and pay; return the pinned provider for recoverable existing bookings, reject inconsistent retries, and ensure legacy pending bookings can recover without guessing a provider. Define how sandbox references are routed independently of the current CMS selection and how a privileged test request is authorized by Laravel itself. The frontend CMS session alone is not authorization for direct Laravel requests. Backend must enforce independent channel closure and mock isolation. A payment attempt gateway is not sufficient evidence of booking-mode isolation.

## Acceptance before enabling

1. Confirm real deployed API contract/version; update frontend adapter and tests to match it.
2. Run isolated end-to-end room, day use, event, agency and mock payment/return flows with backend-confirmed status; verify no production inventory/financial/ticket/notification side effects.
3. Verify unauthorized mock/direct requests rejected and existing live/mock reservations keep their original routing/provider after CMS mode changes.
4. Verify explicit closed defaults, emergency closure, rollback, safe recovery of pending live payments, and authenticated owner UI.
5. Only after approval enable the applicable runtime capabilities; keep real sales closed until specifically authorized.

No backend source, configuration, secrets, production booking flags, or database changed by this document.
