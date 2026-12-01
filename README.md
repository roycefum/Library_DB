# 📚 Read-Renaissance: Library Management System

A full-stack web app for running a community library. Staff use it to check books in and out, manage patrons, staff, and events, and look up any past transaction. It runs on a normalized MySQL schema behind a REST API built with Node.js and Express.

**🔗 Live demo: [librarydb-production-7024.up.railway.app](https://librarydb-production-7024.up.railway.app)**

![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-4479A1?logo=mysql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Railway](https://img.shields.io/badge/Deployed_on-Railway-0B0D0E?logo=railway&logoColor=white)

<!-- TODO: add a screenshot or GIF of the checkout flow, e.g. ![Checkout flow](docs/checkout.gif) -->

> In the demo you can browse, check books out and in, and add or edit records. Deletes need an admin key so the shared demo data stays intact, so the prompt you see when you try one is intended.

---

## Highlights

- **Relational schema design.** 8 tables in third normal form. Transactions are split into a header table (`Book_Transactions`) and a line-item table (`Book_Transaction_Details`), so one checkout can cover many books without duplicating data. Foreign keys use `ON DELETE CASCADE` where it makes sense.
- **Derived state instead of stored flags.** No column stores whether a book is available. The `Books_With_Availability` SQL view works out each book's status and current borrower from open transactions, so the two can never disagree.
- **REST API.** 31 endpoints across 7 resources, organized with Express routers and controllers. Every query is parameterized.
- **Concurrency-safe checkout.** Staff add books to a cart, and the whole cart is committed in one MySQL transaction on a dedicated connection. The requested book rows are locked with `SELECT ... FOR UPDATE`, and the open-loan check is a locking read, so two staff checking out the same book at the same moment can't both succeed. Any failure rolls back the header and every line item. Due dates come from a loan period stored in the `Settings` table, so it can be changed without a code change.
- **XSS-safe rendering.** Every database value is HTML-escaped before it reaches the DOM, and row actions look records up by ID instead of embedding user text in inline handlers.
- **Deployed to production.** Hosted on Railway with a managed MySQL instance and configured through environment variables. Delete endpoints sit behind a shared-secret middleware that fails closed if the secret is missing.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, vanilla JavaScript (Fetch API) |
| Backend | Node.js, Express 4 |
| Database | MySQL 8 via `mysql2` (promise-based connection pool) |
| Config | `dotenv` |
| Hosting | Railway (app and MySQL) |

---

## Features

| Area | What you can do |
|---|---|
| **Books** | Search and sort the catalog, add and edit books, see each book's live availability and who has it |
| **Checkout** | Choose a patron and staff member, build a cart of books, and check out the whole cart at once (a book that is already out is rejected) |
| **Check-in** | Look up a patron's open loans and return books one at a time, with overdue loans highlighted |
| **Transactions** | Browse the full transaction history and open any transaction to see its books, due dates, and return dates |
| **Patrons** | Manage member profiles and view each patron's event attendance |
| **Events** | Schedule events, assign a staff host, and register attendees (duplicate registrations are blocked) |
| **Staff** | Manage staff records and roles |

---

## Architecture

```
Browser (static HTML/JS)
        │  fetch() JSON
        ▼
Express app (app.js)
  ├── routes/        URL → controller mapping, admin middleware on DELETE
  ├── controllers/   request validation and SQL queries
  └── helpers/db     mysql2 connection pool
        │
        ▼
MySQL (tables, plus the Books_With_Availability view)
```

### Database Schema

| Table | Purpose |
|---|---|
| `Patrons` | Library members |
| `Books` | Catalog |
| `Book_Transactions` | Transaction header: patron, staff member, date, type |
| `Book_Transaction_Details` | One row per book in a transaction: due date and return date |
| `Staff` | Staff members and roles |
| `Patron_Events` | Library events, each hosted by a staff member |
| `Patron_Events_Attendance` | Junction table linking patrons to events (many-to-many) |
| `Settings` | Key/value configuration, such as `loan_period_days` |

**View:** `Books_With_Availability` adds `status` and `checkedOutBy` to each book, worked out from unreturned transaction details.

<details>
<summary><strong>API reference</strong></summary>

| Method | Endpoint | Description |
|---|---|---|
| GET / POST | `/api/books` | List books (with availability) / add a book |
| PUT / DELETE | `/api/books/:isbn` | Update / delete a book 🔒 |
| GET / POST | `/api/patrons` | List / add patrons |
| PUT / DELETE | `/api/patrons/:patronID` | Update / delete a patron 🔒 |
| GET / POST | `/api/staff` | List / add staff |
| PUT / DELETE | `/api/staff/:staffId` | Update / delete a staff member 🔒 |
| GET / POST | `/api/events` | List / add events |
| PUT / DELETE | `/api/events/:eventID` | Update / delete an event 🔒 |
| GET / POST | `/api/attendances` | List / register attendance |
| GET | `/api/attendances/event/:eventID` | Attendees for an event |
| GET | `/api/attendances/patron/:patronID` | Events a patron attended |
| PUT / DELETE | `/api/attendances/:eventsDetailID` | Update / remove attendance 🔒 |
| GET / POST | `/api/transactions` | List / add transactions |
| POST | `/api/transactions/checkout` | Check out a cart of books |
| GET | `/api/transactions/:transactionID/details` | Transaction header and its books |
| PUT / DELETE | `/api/transactions/:transactionID` | Update / delete a transaction 🔒 |
| GET | `/api/bt_details` | All transaction line items |
| GET | `/api/bt_details/patron/:patronID` | A patron's open loans |
| PUT | `/api/bt_details/checkin/:transactionDetailsID` | Return a book |

🔒 Only the DELETE requires the `x-admin-key` header.
</details>

---

## Running Locally

**Prerequisites:** [Node.js](https://nodejs.org/) 18+, [MySQL 8](https://dev.mysql.com/downloads/mysql/), Git

```bash
git clone https://github.com/roycefum/Library_DB.git
cd Library_DB
npm install

# Create the database and load the schema and seed data
mysql -u root -p -e "CREATE DATABASE read_renaissance;"
mysql -u root -p read_renaissance < SQL_FILES/DDL.sql
```

Create a `.env` file in the project root:

```
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=read_renaissance
PORT=3000
ADMIN_SECRET=choose_any_value   # needed only for delete actions
```

Start the server and open [http://localhost:3000](http://localhost:3000):

```bash
npm start
```

<details>
<summary><strong>Installing MySQL on Mac</strong></summary>

```bash
brew install mysql
brew services start mysql
mysql_secure_installation   # optional: set a root password
```
If you didn't set a root password, use `--skip-password` instead of `-p` in the commands above.
</details>

<details>
<summary><strong>Installing MySQL on Linux (Debian/Ubuntu)</strong></summary>

```bash
sudo apt-get install mysql-server
sudo service mysql start
```
The default root account uses socket auth, so prefix the `mysql` commands above with `sudo` and drop `-p`.
</details>

<details>
<summary><strong>Installing MySQL on Windows</strong></summary>

1. Download the [MySQL 8.0 MSI installer](https://dev.mysql.com/downloads/mysql/), choose **Server Only**, keep the defaults, and set a root password (write it down).
2. Add MySQL to your PATH, then reopen the terminal:
   ```cmd
   setx PATH "%PATH%;C:\Program Files\MySQL\MySQL Server 8.0\bin"
   ```
3. Make sure the **MySQL80** service is running (`Win + R`, then `services.msc`).
4. Run the setup commands above in **Command Prompt**, not PowerShell, because PowerShell doesn't support the `<` redirect. Use `SQL_FILES\DDL.sql` as the path.

Note: if you mistype the password at a MySQL prompt, the command can fail without an error. If something looks off, run it again.
</details>

---

## Project Structure

```
Library_DB/
├── app.js                      # Express entry point: middleware, static files, routes
├── index.html                  # Landing page
├── api/
│   ├── routes/                 # One router per resource
│   ├── controllers/            # Queries and business logic
│   ├── middleware/
│   │   └── requireAdmin.js     # Shared-secret gate for DELETE endpoints
│   └── helpers/database/
│       └── db-connector.js     # mysql2 connection pool
├── pages/                      # Frontend pages, CSS, shared table-sort utility
└── SQL_FILES/
    ├── DDL.sql                 # Schema, view, and seed data
    └── Data_Manipulation_Queries.sql
```

---

## Roadmap

- [ ] Authentication and role-based access (patron, staff, admin)
- [ ] Automated API tests (Jest + Supertest)
- [ ] Overdue notifications
- [ ] Loan renewal workflow
- [ ] OpenAPI / Swagger documentation

---

## Background

Read-Renaissance began as the term project for Oregon State University's **CS 340: Introduction to Databases**. I then extended it into a deployed application, adding the cart checkout and check-in workflows, the availability view, configurable loan periods, transaction lookups, seed data, and the production deployment on Railway.
