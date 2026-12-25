# 157 Expense Splitter Pro - Backend

Built by MITHAIGHAR TOUFIQ

Real Node.js + Express backend for Expense Splitter Pro (INR). Serves the
static frontend from `public/` and exposes a REST API for groups, members,
expenses, balances, settle-up suggestions and settlements. Money is stored
as integer paise internally so balances are exact; API amounts are in rupees
with matching `*Paise` fields. Data is stored in `data.json`, auto-created
with a seeded demo "Goa Trip" group on first run.

## How to run

```bash
npm install
npm start
```

Then open http://localhost:3000 in your browser.
Set a different port with the `PORT` environment variable, for example
`PORT=4000 npm start`.

Note: the bundled frontend in `public/` is the original browser app and keeps
its own state in `localStorage`. The REST API below is the server-side store
for integrations, testing, or wiring the UI to the backend. Settlements only
record that a payment happened outside the app; no real money moves.

## API endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Health check |
| GET | `/api/groups` | List groups (summary with member/expense counts and total) |
| POST | `/api/groups` | Create group `{ "name": "...", "members": ["A", "B"] }` |
| GET | `/api/groups/:id` | Get group with members, expenses, settlements |
| PUT | `/api/groups/:id` | Rename group |
| DELETE | `/api/groups/:id` | Delete group |
| POST | `/api/groups/:id/members` | Add member `{ "name": "..." }` |
| DELETE | `/api/groups/:id/members/:memberId` | Remove member (blocked with 409 if used in expenses/settlements) |
| GET | `/api/groups/:id/expenses` | List expenses; filter `?category=` |
| POST | `/api/groups/:id/expenses` | Add expense `{ description, amount, payerId, splitAmong[], category?, date?, shares? }` |
| PUT | `/api/groups/:id/expenses/:expenseId` | Replace expense (same body as create) |
| DELETE | `/api/groups/:id/expenses/:expenseId` | Delete expense |
| GET | `/api/groups/:id/balances` | Per-member net balance (gets back / owes / settled) |
| GET | `/api/groups/:id/settle-up` | Minimized payment suggestions (greedy debt simplification) |
| GET | `/api/groups/:id/settlements` | List recorded settlements |
| POST | `/api/groups/:id/settlements` | Record settlement `{ fromId, toId, amount }` |
| DELETE | `/api/groups/:id/settlements/:settlementId` | Undo a settlement |
| GET | `/api/groups/:id/stats` | Total, average, top spender, category totals |

Expense categories: `food`, `travel`, `stay`, `shopping`, `entertainment`,
`utilities`, `other`. Without `shares`, the amount is split equally with
leftover paise distributed so shares sum exactly. With `shares`
(memberId to rupees), shares must total the amount exactly.

## Errors

- `400` - validation failed (non-positive amount, non-member payer/split, shares not totalling)
- `404` - group, member, expense or settlement not found
- `409` - duplicate group/member name, or removing a member who is in use

## Files

- `server.js` - Express server and REST API
- `public/` - static frontend (index.html, style.css, script.js)
- `data.json` - JSON data store, auto-created on first run (gitignored)

Built by MITHAIGHAR TOUFIQ
