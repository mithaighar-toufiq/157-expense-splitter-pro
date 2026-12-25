// 157 Expense Splitter Pro - Express backend
// Built by MITHAIGHAR TOUFIQ
// Money is stored as integer paise internally to avoid floating-point errors.
// API inputs/outputs use rupees (amount) plus paise fields for exactness.
const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');
const CATEGORIES = ['food', 'travel', 'stay', 'shopping', 'entertainment', 'utilities', 'other'];

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const now = () => new Date().toISOString();
const bad = (res, msg) => res.status(400).json({ error: msg });
const notFound = (res, what) => res.status(404).json({ error: what + ' not found' });
const conflict = (res, msg) => res.status(409).json({ error: msg });
const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;
const toPaise = (rupees) => Math.round(Number(rupees) * 100);
const toRupees = (paise) => Math.round(paise) / 100;

function equalShares(amountPaise, memberIds) {
  const base = Math.floor(amountPaise / memberIds.length);
  let remainder = amountPaise - base * memberIds.length;
  const shares = {};
  for (const id of memberIds) {
    shares[id] = base + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
  }
  return shares;
}

function makeExpense(group, body) {
  const amountPaise = toPaise(body.amount);
  const splitAmong = body.splitAmong;
  let shares;
  if (body.shares && typeof body.shares === 'object' && !Array.isArray(body.shares)) {
    shares = {};
    for (const id of splitAmong) shares[id] = toPaise(body.shares[id] || 0);
  } else {
    shares = equalShares(amountPaise, splitAmong);
  }
  return {
    id: uid(),
    description: body.description.trim(),
    amountPaise,
    amount: toRupees(amountPaise),
    payerId: body.payerId,
    splitAmong: [...splitAmong],
    shares,
    category: CATEGORIES.includes(body.category) ? body.category : 'other',
    date: isNonEmptyString(body.date) ? body.date : now().slice(0, 10),
    createdAt: now(),
  };
}

function seed() {
  const members = ['Toufiq', 'Raees', 'Ayesha', 'Imran'].map((name) => ({ id: uid(), name }));
  const group = {
    id: uid(), name: 'Goa Trip (demo)', createdAt: now(),
    members, expenses: [], settlements: [],
  };
  group.expenses.push(makeExpense(group, {
    description: 'Beach shack dinner', amount: 2400, payerId: members[0].id,
    splitAmong: members.map((m) => m.id), category: 'food',
  }));
  group.expenses.push(makeExpense(group, {
    description: 'Cab to airport', amount: 900, payerId: members[1].id,
    splitAmong: [members[0].id, members[1].id, members[2].id], category: 'travel',
  }));
  group.expenses.push(makeExpense(group, {
    description: 'Hotel booking advance', amount: 8000, payerId: members[2].id,
    splitAmong: members.map((m) => m.id), category: 'stay',
  }));
  return { groups: [group] };
}

let db;
function save() { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); }
function load() {
  try {
    db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (!db || !Array.isArray(db.groups)) throw new Error('bad shape');
  } catch {
    db = seed();
    save();
  }
}
load();

const findGroup = (id) => db.groups.find((g) => g.id === id);
const groupSummary = (g) => ({
  id: g.id, name: g.name, createdAt: g.createdAt,
  memberCount: g.members.length, expenseCount: g.expenses.length,
  totalPaise: g.expenses.reduce((n, e) => n + e.amountPaise, 0),
  total: toRupees(g.expenses.reduce((n, e) => n + e.amountPaise, 0)),
});

function computeBalances(group) {
  const net = {};
  for (const m of group.members) net[m.id] = 0;
  for (const e of group.expenses) {
    if (net[e.payerId] !== undefined) net[e.payerId] += e.amountPaise;
    for (const [memberId, share] of Object.entries(e.shares)) {
      if (net[memberId] !== undefined) net[memberId] -= share;
    }
  }
  for (const s of group.settlements) {
    if (net[s.fromId] !== undefined) net[s.fromId] += s.amountPaise;
    if (net[s.toId] !== undefined) net[s.toId] -= s.amountPaise;
  }
  return group.members.map((m) => ({
    memberId: m.id, name: m.name,
    netPaise: net[m.id], net: toRupees(net[m.id]),
    status: net[m.id] > 0 ? 'gets_back' : net[m.id] < 0 ? 'owes' : 'settled',
  }));
}

function minimizedTransactions(group) {
  const balances = computeBalances(group).map((b) => ({ ...b }));
  const debtors = balances.filter((b) => b.netPaise < 0).sort((a, b) => a.netPaise - b.netPaise);
  const creditors = balances.filter((b) => b.netPaise > 0).sort((a, b) => b.netPaise - a.netPaise);
  const txns = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(-debtors[i].netPaise, creditors[j].netPaise);
    if (pay > 0) {
      txns.push({
        fromId: debtors[i].memberId, fromName: debtors[i].name,
        toId: creditors[j].memberId, toName: creditors[j].name,
        amountPaise: pay, amount: toRupees(pay),
      });
    }
    debtors[i].netPaise += pay;
    creditors[j].netPaise -= pay;
    if (debtors[i].netPaise === 0) i += 1;
    if (creditors[j].netPaise === 0) j += 1;
  }
  return txns;
}

function validateExpenseBody(group, body) {
  if (!isNonEmptyString(body.description)) return 'description is required';
  if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0) {
    return 'amount must be a positive number (rupees)';
  }
  if (!group.members.some((m) => m.id === body.payerId)) return 'payerId must be a member of this group';
  if (!Array.isArray(body.splitAmong) || body.splitAmong.length === 0) {
    return 'splitAmong must be a non-empty array of member ids';
  }
  const memberIds = new Set(group.members.map((m) => m.id));
  if (body.splitAmong.some((id) => !memberIds.has(id))) return 'splitAmong contains a non-member id';
  if (new Set(body.splitAmong).size !== body.splitAmong.length) return 'splitAmong contains duplicates';
  if (body.category !== undefined && !CATEGORIES.includes(body.category)) {
    return 'category must be one of: ' + CATEGORIES.join(', ');
  }
  if (body.shares !== undefined) {
    if (!body.shares || typeof body.shares !== 'object' || Array.isArray(body.shares)) {
      return 'shares must be an object mapping memberId to rupees';
    }
    let sumPaise = 0;
    for (const id of body.splitAmong) {
      const v = body.shares[id];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
        return 'shares must give a non-negative rupee amount for every member in splitAmong';
      }
      sumPaise += toPaise(v);
    }
    if (sumPaise !== toPaise(body.amount)) return 'shares must total exactly the expense amount';
  }
  return null;
}

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: '157-expense-splitter-pro', groups: db.groups.length, time: now() });
});

// ---- Groups ----
app.get('/api/groups', (req, res) => res.json(db.groups.map(groupSummary)));

app.post('/api/groups', (req, res) => {
  const body = req.body || {};
  if (!isNonEmptyString(body.name)) return bad(res, 'name is required and must be a non-empty string');
  if (db.groups.some((g) => g.name.toLowerCase() === body.name.trim().toLowerCase())) {
    return conflict(res, 'A group with this name already exists');
  }
  let members = [];
  if (body.members !== undefined) {
    if (!Array.isArray(body.members) || body.members.some((m) => !isNonEmptyString(m))) {
      return bad(res, 'members must be an array of non-empty names');
    }
    const seen = new Set();
    for (const name of body.members) {
      const key = name.trim().toLowerCase();
      if (seen.has(key)) return bad(res, 'members contains a duplicate name: ' + name.trim());
      seen.add(key);
      members.push({ id: uid(), name: name.trim() });
    }
  }
  const group = { id: uid(), name: body.name.trim(), createdAt: now(), members, expenses: [], settlements: [] };
  db.groups.push(group);
  save();
  res.status(201).json(group);
});

app.get('/api/groups/:id', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  res.json(group);
});

app.put('/api/groups/:id', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const { name } = req.body || {};
  if (!isNonEmptyString(name)) return bad(res, 'name is required and must be a non-empty string');
  if (db.groups.some((g) => g.id !== group.id && g.name.toLowerCase() === name.trim().toLowerCase())) {
    return conflict(res, 'A group with this name already exists');
  }
  group.name = name.trim();
  save();
  res.json(group);
});

app.delete('/api/groups/:id', (req, res) => {
  const idx = db.groups.findIndex((g) => g.id === req.params.id);
  if (idx === -1) return notFound(res, 'Group');
  db.groups.splice(idx, 1);
  save();
  res.status(204).send();
});

// ---- Members ----
app.post('/api/groups/:id/members', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const { name } = req.body || {};
  if (!isNonEmptyString(name)) return bad(res, 'name is required and must be a non-empty string');
  if (group.members.some((m) => m.name.toLowerCase() === name.trim().toLowerCase())) {
    return conflict(res, 'A member with this name already exists in this group');
  }
  const member = { id: uid(), name: name.trim() };
  group.members.push(member);
  save();
  res.status(201).json(member);
});

app.delete('/api/groups/:id/members/:memberId', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const idx = group.members.findIndex((m) => m.id === req.params.memberId);
  if (idx === -1) return notFound(res, 'Member');
  const mid = req.params.memberId;
  const inUse =
    group.expenses.some((e) => e.payerId === mid || e.splitAmong.includes(mid)) ||
    group.settlements.some((s) => s.fromId === mid || s.toId === mid);
  if (inUse) {
    return conflict(res, 'Member appears in expenses or settlements and cannot be removed (balances would break)');
  }
  group.members.splice(idx, 1);
  save();
  res.status(204).send();
});

// ---- Expenses ----
app.get('/api/groups/:id/expenses', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  let expenses = [...group.expenses];
  if (req.query.category) expenses = expenses.filter((e) => e.category === req.query.category);
  expenses.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  res.json(expenses);
});

app.post('/api/groups/:id/expenses', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const body = req.body || {};
  const error = validateExpenseBody(group, body);
  if (error) return bad(res, error);
  const expense = makeExpense(group, body);
  group.expenses.push(expense);
  save();
  res.status(201).json(expense);
});

app.put('/api/groups/:id/expenses/:expenseId', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const idx = group.expenses.findIndex((e) => e.id === req.params.expenseId);
  if (idx === -1) return notFound(res, 'Expense');
  const body = req.body || {};
  const error = validateExpenseBody(group, body);
  if (error) return bad(res, error);
  const updated = makeExpense(group, body);
  updated.id = group.expenses[idx].id;
  updated.createdAt = group.expenses[idx].createdAt;
  group.expenses[idx] = updated;
  save();
  res.json(updated);
});

app.delete('/api/groups/:id/expenses/:expenseId', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const idx = group.expenses.findIndex((e) => e.id === req.params.expenseId);
  if (idx === -1) return notFound(res, 'Expense');
  group.expenses.splice(idx, 1);
  save();
  res.status(204).send();
});

// ---- Balances, settle-up, settlements ----
app.get('/api/groups/:id/balances', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  res.json({ groupId: group.id, balances: computeBalances(group) });
});

app.get('/api/groups/:id/settle-up', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  res.json({ groupId: group.id, transactions: minimizedTransactions(group) });
});

app.get('/api/groups/:id/settlements', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  res.json(group.settlements);
});

app.post('/api/groups/:id/settlements', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const body = req.body || {};
  const memberIds = new Set(group.members.map((m) => m.id));
  if (!memberIds.has(body.fromId)) return bad(res, 'fromId must be a member of this group');
  if (!memberIds.has(body.toId)) return bad(res, 'toId must be a member of this group');
  if (body.fromId === body.toId) return bad(res, 'fromId and toId must be different members');
  if (typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0) {
    return bad(res, 'amount must be a positive number (rupees)');
  }
  const amountPaise = toPaise(body.amount);
  const settlement = {
    id: uid(), fromId: body.fromId, toId: body.toId,
    amountPaise, amount: toRupees(amountPaise),
    date: isNonEmptyString(body.date) ? body.date : now().slice(0, 10),
    createdAt: now(),
  };
  group.settlements.push(settlement);
  save();
  res.status(201).json(settlement);
});

app.delete('/api/groups/:id/settlements/:settlementId', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const idx = group.settlements.findIndex((s) => s.id === req.params.settlementId);
  if (idx === -1) return notFound(res, 'Settlement');
  group.settlements.splice(idx, 1);
  save();
  res.status(204).send();
});

app.get('/api/groups/:id/stats', (req, res) => {
  const group = findGroup(req.params.id);
  if (!group) return notFound(res, 'Group');
  const totalPaise = group.expenses.reduce((n, e) => n + e.amountPaise, 0);
  const byCategory = {};
  const paidBy = {};
  for (const e of group.expenses) {
    byCategory[e.category] = (byCategory[e.category] || 0) + e.amountPaise;
    paidBy[e.payerId] = (paidBy[e.payerId] || 0) + e.amountPaise;
  }
  const topPayerId = Object.entries(paidBy).sort((a, b) => b[1] - a[1])[0];
  const topMember = topPayerId ? group.members.find((m) => m.id === topPayerId[0]) : null;
  res.json({
    groupId: group.id,
    totalPaise, total: toRupees(totalPaise),
    expenseCount: group.expenses.length,
    averageExpense: group.expenses.length ? toRupees(Math.round(totalPaise / group.expenses.length)) : 0,
    totalSettled: toRupees(group.settlements.reduce((n, s) => n + s.amountPaise, 0)),
    topSpender: topMember ? { memberId: topMember.id, name: topMember.name, paid: toRupees(topPayerId[1]) } : null,
    byCategory: Object.fromEntries(Object.entries(byCategory).map(([k, v]) => [k, toRupees(v)])),
  });
});

app.use('/api', (req, res) => notFound(res, 'Route'));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return bad(res, 'Invalid JSON body');
  return next(err);
});

app.listen(PORT, () => {
  console.log('157-expense-splitter-pro listening on http://localhost:' + PORT);
});
