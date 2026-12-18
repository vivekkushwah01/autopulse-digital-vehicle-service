# Digital Vehicle Service Station & Queue Tracker

A mobile-friendly website built with **Express**, **SQLite (`sqlite3`)**, and plain **HTML5, CSS3, and Vanilla JavaScript** served from the `public/` folder.

## Project Structure

```text
├── public/                 # Static frontend HTML, CSS & client-side JavaScript
│   ├── index.html          # Authenticated Live Queue Board & Service Catalog
│   ├── register.html       # Mobile-number registration for Customer & Mechanic
│   ├── login.html          # Unified sign-in gate for Admin, Mechanic & Customer
│   ├── portal.html         # Customer Portal, Live Tracker, Queries & Booking
│   ├── admin.html          # Admin Dashboard (Queues, Queries, Inventory, GST Billing)
│   ├── mechanic.html       # Mechanic Dashboard (Job Cards & Customer Queries)
│   ├── invoice.html        # Printable 18% GST Tax Invoice
│   └── assets/             # style.css & modular client JS
├── database/
│   ├── database.sqlite     # Local SQLite database file (auto-created on startup)
│   ├── db.js               # sqlite3 module initializing tables & CRUD helpers
│   ├── schema.sql          # SQLite schema (users, queries, visits, invoices, etc.)
│   └── seedData.js         # Initial INR demo seed records
├── config/constants.js     # Server port, queue prefixes, GST & default settings
├── src/                    # Express API router, queue engine, security & notifier
├── tests/verify.js         # End-to-end automated verification suite
├── package.json            # Dependencies: express, sqlite3
└── server.js               # Express entry point (login gate + `express.static('public')`)
```

## Setup & Running Locally

Requires **Node.js 18+**:

```powershell
npm install
npm test
npm start
```

Then open **`http://localhost:3000`** in your browser. Unauthenticated visitors are redirected to `login.html`.

## Unified Login & Registration

- **Unified Sign-In (`login.html`)**: All accounts sign in through one login form (`POST /api/auth/login`).
- **Fixed Admin Account**: Login ID `admin`, Password `admin123`.
- **Customer & Mechanic Registration (`register.html`)**: Both Customers (Users) and Mechanics register using their **10-digit mobile number** as their Login ID and set their password (`POST /api/auth/register`).

## Demo Accounts

| Role | Mobile Number / Login ID | Password | Portal |
| :--- | :--- | :--- | :--- |
| Admin / Advisor | `admin` | `admin123` | `admin.html` |
| Customer (User) | `9876543210` (Aarav Sharma) | `user123` | `index.html` / `portal.html` |
| Customer (User) | `9833445566` (Meera Nair) | `user123` | `index.html` / `portal.html` |
| Mechanic (Servicing) | `9820022331` (Rajesh Kumar) | `mech123` | `mechanic.html` |
| Mechanic (Repairs) | `9820022332` (Vikram Singh) | `mech123` | `mechanic.html` |

## Users CRUD Endpoints (`database.sqlite`)

- `GET /api/users` — List all users (Admin)
- `GET /api/users/:id` — Get user by ID (Admin or self)
- `POST /api/users` — Create user (Admin)
- `PUT /api/users/:id` — Update user (Admin)
- `DELETE /api/users/:id` — Delete user (Admin)
