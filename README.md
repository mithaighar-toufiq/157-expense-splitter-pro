# #157 Expense Splitter Pro — Advanced

Built by MITHAIGHAR TOUFIQ

Group expense splitting in INR, fully offline. Open `index.html` in a browser (file:// works). No server, no CDN, no external assets.

## Features
- Multiple groups: create, switch and delete groups, each with its own members, expenses and settlements
- Members: add with duplicate-name protection; removal is blocked while a member appears in any expense or settlement so balances can never break
- Expenses: full create/edit/delete with description, amount (₹), payer, date and category
- Three split types:
  - Equal — divided between ticked members, leftover paise distributed so shares sum exactly
  - Unequal — per-member rupee shares, validated to total the expense amount exactly
  - Percentage — per-member percentages, validated to total exactly 100, paise rounding handled
- Money is stored as integer paise internally, so there are no floating-point balance errors
- Balances per member (gets back / owes / settled)
- Settle-up with a greedy debt-simplification algorithm that produces the minimum practical number of payments (at most members − 1); "Mark paid" records a settlement and balances update instantly, settlements can be undone
- History combining expenses and settlements, with search, category filter and sorting
- Stats: group total, expense count, average expense, top spender, total settled; category totals with bars
- Validation with clear inline errors; all user text is HTML-escaped
- Persistence in localStorage; the included Goa Trip group is demo data

## Honest limits
- "Mark paid" only records that a payment happened outside the app. No real money moves, there is no UPI or bank integration.
- Single-browser data: group members do not sync between phones.
- No currency conversion; INR only.

## Files
- `index.html` — structure
- `style.css` — dark green ledger design, responsive
- `script.js` — all logic, zero dependencies

Built by MITHAIGHAR TOUFIQ
