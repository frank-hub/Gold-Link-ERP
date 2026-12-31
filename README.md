# Gold Link ERP

Internal ERP for Gold Link Networks (Nairobi). A Django REST API with a React single-page frontend.

| Module | Backend | Frontend | Status |
|---|---|---|---|
| Accounts and sign-in | `apps.accounts` | login, forgot/set password | Live |
| HR and Attendance | `apps.hr` | HR & Attendance, My Profile | Live |
| Inventory | `apps.inventory` | Inventory screen | Live |
| Invoicing | `apps.invoicing` | Invoicing screen | Live |
| POS | `apps.invoicing` (till sales) | POS screen | Live |
| CRM and Sales Leads | `apps.crm` | CRM screen | Live |
| Marketing campaigns | `apps.marketing` | Marketing screen | Live (email and SMS) |
| Dashboard | `apps.dashboard` | Dashboard | Live (role-scoped) |
| Admin screen | not started | sample data | Planned |

## Stack

- **Backend:** Django 6.1, Django REST Framework, SimpleJWT (with token blacklist), drf-spectacular, django-cors-headers, PostgreSQL. Python 3.12.
- **Frontend:** Vite, React 19, TypeScript, Tailwind CSS 4. Dev server on port 3000. No router.

## Project layout

```
backend/
  config/            settings, root urls
  apps/
    accounts/        users, JWT auth, password reset and invites
    hr/              employees, attendance, leave
    inventory/       categories, products, stock movements
    invoicing/       customers, invoices, payments
frontend/
  src/
    lib/             api client, auth, per-module API calls
    hooks/           data hooks (useHrData, useMyProfile)
    components/      views and modals
    context/         AuthContext
```

## Running it locally

### Backend

```bash
python -m venv venv
source venv/Scripts/activate        # Git Bash on Windows; on Linux/macOS: source venv/bin/activate
pip install django djangorestframework djangorestframework-simplejwt drf-spectacular django-cors-headers psycopg2-binary
python manage.py migrate
python manage.py seed_hr            # departments, job roles, leave types
python manage.py seed_inventory     # categories and sample products
python manage.py seed_invoicing     # dummy customers (until the CRM exists)
python manage.py createsuperuser
python manage.py runserver
```

Required settings:

```python
INSTALLED_APPS += [
    "rest_framework", "rest_framework_simplejwt",
    "rest_framework_simplejwt.token_blacklist",   # logout needs this; a startup check errors without it
    "corsheaders", "drf_spectacular",
    "apps.accounts", "apps.hr", "apps.inventory", "apps.invoicing",
]
AUTH_USER_MODEL = "accounts.User"
FRONTEND_URL = "http://localhost:3000"             # used in invite and reset emails
# Django 6.1: use MAILERS, not EMAIL_BACKEND
MAILERS = {"default": {"BACKEND": "django.core.mail.backends.console.EmailBackend"}}
```

Root `config/urls.py`:

```python
path("api/v1/", include("apps.accounts.urls")),
path("api/v1/hr/", include("apps.hr.urls")),
path("api/v1/inventory/", include("apps.inventory.urls")),
path("api/v1/invoicing/", include("apps.invoicing.urls")),
```

Note that accounts is mounted at `api/v1/`, not `api/v1/accounts/`, because the frontend calls `/api/v1/auth/login/`.

Each app's label is lowercase (`hr`, `inventory`, `invoicing`, `accounts`). A capitalised label breaks migrations.

### Frontend

```bash
cd frontend
cp .env.example .env        # VITE_API_URL=http://127.0.0.1:8000/api/v1
npm install
npm run dev                 # http://localhost:3000
```

Add `http://localhost:3000` to `CORS_ALLOWED_ORIGINS` on the backend.

## Roles

`SUPER_ADMIN`, `MANAGEMENT`, `HR`, `FINANCE`, `INVENTORY`, `SALES`, `MARKETING`. Management is read-only wherever it has access.

| Area | Can change | Can view |
|---|---|---|
| HR and attendance | HR, Admin | Management (read-only) |
| Leave approval | HR, Admin (HR's own leave: Admin only; Admin may self-approve) | Management |
| System role changes | Admin | |
| Inventory | Inventory Officer, Admin | Management, Finance, Sales |
| Invoices | Finance, Sales (own only), Admin | Management |
| Cancel an invoice | Admin | |

## How accounts work

- Own JWT auth. The access token lives in memory, the refresh token in `localStorage`, with rotation and a single-flight refresh. Logout blacklists the refresh token.
- No default passwords. Registering an employee sends an invite link to set a password.
- Login and password-reset requests are rate limited per email and per IP.

## HR rules

- Only HR or Admin record attendance. Check-ins after 08:30 are marked Late. Times display in Africa/Nairobi.
- Leave can be submitted by the employee or by HR/Admin for anyone. Working days (Mon-Fri) are counted by the server.
- Annual leave deducts from a 21-day balance when approved. Sick (14) and Compassionate (5) are tracked but not deducted.
- Staff IDs are `GLN-###`, derived from the employee's primary key.
- An employee with attendance, leave or recorded actions cannot be deleted. Set them to Terminated instead, which blocks login and keeps the records.

## Inventory rules

- Stock changes only through movements: Stock-In, Adjustment, Sale, Return. `Product.stock` always equals the sum of its movements, and stock can never go negative.
- Adjustments require a reason. Prices and details are edited separately from stock.
- Products have a per-product `vat_exempt` flag.

## Invoicing rules

- Lifecycle: **Draft**, then **Issued**, then paid down by payments, or **Cancelled**. Drafts can be edited and deleted. Issued invoices are final.
- Issuing assigns a gap-free number (`INV-2026-0001`), takes the current product prices and deducts stock. Drafts show as `DRAFT-<id>`.
- Displayed status: Draft, Unpaid, Partially Paid, Paid, Overdue (past due date with a balance), Cancelled.
- The server calculates all totals: subtotal, flat KES discount, then 16% VAT on taxable lines only. The discount is spread across lines proportionally.
- Payments are cash only for now. A Sales Rep must sign off each payment with their own staff number, and the server rejects a missing or mismatched one. M-Pesa is planned: add it to `Payment.Method` and `PAYMENT_METHODS` in `apps/invoicing/services.py`.
- Sales Reps see only invoices they created.
- Only an Admin can cancel, with a reason, and not once a payment exists. Cancelling returns the stock.
- Customers are managed in the CRM. The five dummy customers from `seed_invoicing` can be deactivated once real ones exist.

## API

Interactive docs come from drf-spectacular (Swagger).

**Auth**: `POST auth/login/`, `auth/refresh/`, `auth/logout/`, `auth/password-reset/`, `auth/password-reset/confirm/`, `auth/change-password/`, `GET auth/me/`, and `users/` (admin only).

**HR** (`/api/v1/hr/`): `employees/` (plus `me/`, `{id}/change-role/`), `departments/`, `job-roles/`, `attendance/check-in/`, `attendance/check-out/`, `attendance/report/`, `leave-types/`, `leave-requests/` (plus `{id}/approve/`, `{id}/reject/`), `leave-balances/?year=`, `dashboard/`.

**Inventory** (`/api/v1/inventory/`): `categories/`, `products/` (filters `search`, `category`, `low=1`, plus `{id}/stock-in/`, `{id}/adjust/`), `movements/?product=`, `dashboard/`.

**Invoicing** (`/api/v1/invoicing/`): `customers/`, `invoices/` (filter `status=draft|unpaid|partial|paid|overdue|cancelled`, plus `{id}/issue/`, `{id}/payments/`, `{id}/cancel/`, `{id}/send-email/`), `dashboard/`.

## Code conventions

- Business rules live in each app's `services.py`. Views call services, and a `ServiceErrorMixin` turns Django `ValidationError` and `PermissionDenied` into 400 and 403 responses.
- Frontend: `lib/*.ts` holds API calls, hooks load data, and a Workspace component wires them to a pure presentation View.
- Money is `Decimal` on the server. The frontend displays what the server returns and never recalculates totals.

## POS (till)

A till sale is a normal invoice that is issued and paid in one step (`POST /invoicing/pos/sales/`): it gets an `INV-YYYY-NNNN` number, the server prices the lines and adds VAT, stock leaves through the same stock service, and the cash is recorded. If anything fails (not enough stock, cash short, wrong staff number) nothing is saved and no invoice number is used.

- **Who:** Sales Representative, Finance Officer and Admin can sell; Management reads the history. A Sales Representative signs off each sale with their own staff number (GLN-###).
- **Customer:** Walk-in Customer by default, or a saved customer. If the customer has an email, the receipt (PDF) is emailed.
- **Cash:** enter the cash received and the till shows the change. Cash only for now; M-Pesa comes later.
- **History:** Sales reps see only their own sales. Today by default, or all dates. Receipts reopen and print.
- **Void:** Admin only, with a reason. Stock returns; refund the customer yourself.
- Till sales stay out of the normal Invoices list.

## Email

Real email goes out through the company mailbox (SMTP). Sending happens in the request, and a mail failure never blocks the action: it is logged and shown in Django admin under **Notifications > Email logs**.

| Email | Sent to | When |
|---|---|---|
| Account invite, password reset | the user | new account / "forgot password" |
| Invoice (PDF attached) | customer | invoice issued with "send email", or the Send email button |
| Payment receipt | customer | a payment is recorded |
| Leave decision (with reviewer's note) | employee | leave approved or rejected |
| Low-stock / out-of-stock alert | Inventory Officers (Admin if none) | stock drops to the reorder level (once per drop) |
| Overdue reminder | customer | `send_overdue_reminders` command, at most every 7 days per invoice |
| Overdue summary | Finance (Admin if none) | each run of that command |

Setup (settings, `.env`, test command, daily schedule): see `SETTINGS_SNIPPET.md`.
Credentials live only in `.env`.

## CRM and Sales Leads

- One customer list for Invoicing, POS, CRM and Marketing. Orders, lifetime spend and last interaction are worked out from real issued invoices and till sales.
- Sales and Admin add and edit customers and leads. Sales Reps see only their own leads; Admin and Management see all. Finance and Marketing read customers only.
- Customers can be deactivated and reactivated, never deleted. Names are unique ignoring case.
- A Won lead gets a "Convert to customer" button, which creates the customer and links the lead.

## Marketing campaigns

- Email and SMS (Onfon Media) are live. M-Pesa promos show as "coming soon".
- Marketing Officer and Admin launch campaigns; Management reads them.
- Launching freezes the audience (customers with an email, or open leads) and queues one row per address. `python manage.py send_campaign_batches` (schedule every 5 minutes) sends the queue in batches. "Send now" sends one batch of 25.
- Every email has an unsubscribe link and one-click headers. Opted-out addresses are skipped, including at send time. `BACKEND_URL` must be set so the links work.
- "Purchases" counts recipients invoiced or sold to at the till within 14 days after their email was sent.
- Placeholder `{name}` is replaced per recipient.

## SMS (Onfon Media)

- `apps.notifications.sms` is the single place texts are sent from. It never raises, and every attempt is written to `SmsLog` (Django admin > Sms logs).
- Settings in `.env`: `SMS_MODE` (`live` or `console`), `ONFON_CLIENT_ID`, `ONFON_API_KEY`, `ONFON_SENDER_ID`.
- Used for: SMS campaigns, invoice issued, overdue reminders, leave decisions, low-stock alerts. Staff numbers come from the HR employee record.
- Kenyan mobiles only (07xx, 01xx, +254). Opt-outs are marked on the customer record (Stop SMS) and checked at launch and again at send time.
- Check setup with `python manage.py send_test_sms 0712345678`.

## Dashboard

- One endpoint, `GET /api/v1/dashboard/?days=7|30|90`. The answer depends on the role: sections a role may not see are not in the reply.
- Admin and Management see everything. Finance sees money, Inventory sees stock, HR sees workforce and leave, Sales Reps see their own work, Marketing sees campaigns.
- The sidebar badges for low stock and overdue invoices come from the same endpoint.

## Roadmap

1. M-Pesa payments.
2. Admin screen as a real user-accounts page.
3. Audit log, attendance reports UI, production email and SMTP, deployment.

## Security notes

- Never commit `.env` files, real passwords or tokens. Blur credentials in screenshots.
- Change any test password that has appeared in a screenshot or chat.