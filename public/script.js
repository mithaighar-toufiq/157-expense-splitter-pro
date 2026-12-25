'use strict';
const KEY = 'tousi-157-expense-splitter-v1';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const inr = paise => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
const toPaise = rupees => Math.round(Number(rupees) * 100);

function seed() {
  const now = Date.now(), day = 86400000;
  const g = { id: 'g1', name: 'Goa Trip (demo)', members: [
    { id: 'm1', name: 'Toufiq' }, { id: 'm2', name: 'Raees' }, { id: 'm3', name: 'Ayesha' }, { id: 'm4', name: 'Imran' }] };
  return { groups: [g], activeGroupId: 'g1',
    expenses: [
      { id: 'e1', groupId: 'g1', desc: 'Beach hotel, 2 nights', amount: 1200000, payerId: 'm1', category: 'Stay', date: now - 3 * day, splitType: 'equal',
        shares: [{ memberId: 'm1', amount: 300000 }, { memberId: 'm2', amount: 300000 }, { memberId: 'm3', amount: 300000 }, { memberId: 'm4', amount: 300000 }] },
      { id: 'e2', groupId: 'g1', desc: 'Seafood dinner', amount: 360000, payerId: 'm2', category: 'Food', date: now - 2 * day, splitType: 'equal',
        shares: [{ memberId: 'm1', amount: 90000 }, { memberId: 'm2', amount: 90000 }, { memberId: 'm3', amount: 90000 }, { memberId: 'm4', amount: 90000 }] },
      { id: 'e3', groupId: 'g1', desc: 'Cab to airport', amount: 150000, payerId: 'm3', category: 'Travel', date: now - day, splitType: 'unequal',
        shares: [{ memberId: 'm1', amount: 50000 }, { memberId: 'm2', amount: 50000 }, { memberId: 'm3', amount: 50000 }] }
    ],
    settlements: [] };
}
let state;
try { state = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { state = seed(); }
if (!Array.isArray(state.groups) || !state.groups.length) state = seed();
let editingId = null;
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const group = () => state.groups.find(g => g.id === state.activeGroupId) || state.groups[0];
const memberName = id => { const m = group().members.find(x => x.id === id); return m ? m.name : '(removed)'; };
const groupExpenses = () => state.expenses.filter(e => e.groupId === group().id);
const groupSettlements = () => state.settlements.filter(s => s.groupId === group().id);
function showError(el, msg) { el.textContent = msg; el.hidden = !msg; }

function computeBalances() {
  const bal = {};
  group().members.forEach(m => bal[m.id] = 0);
  groupExpenses().forEach(e => {
    if (bal[e.payerId] !== undefined) bal[e.payerId] += e.amount;
    e.shares.forEach(s => { if (bal[s.memberId] !== undefined) bal[s.memberId] -= s.amount; });
  });
  groupSettlements().forEach(s => {
    if (bal[s.fromId] !== undefined) bal[s.fromId] += s.amount;
    if (bal[s.toId] !== undefined) bal[s.toId] -= s.amount;
  });
  return bal;
}
/* Greedy debt simplification: repeatedly match biggest debtor with biggest creditor.
   Produces at most (members - 1) payments. */
function minimizedTransactions(balances) {
  const debtors = [], creditors = [];
  Object.entries(balances).forEach(([id, amt]) => {
    if (amt < -0) debtors.push({ id, amt: -amt });
    else if (amt > 0) creditors.push({ id, amt });
  });
  debtors.sort((a, b) => b.amt - a.amt); creditors.sort((a, b) => b.amt - a.amt);
  const txns = []; let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt);
    if (pay > 0) txns.push({ fromId: debtors[i].id, toId: creditors[j].id, amount: pay });
    debtors[i].amt -= pay; creditors[j].amt -= pay;
    if (debtors[i].amt === 0) i++;
    if (creditors[j].amt === 0) j++;
  }
  return txns;
}
function splitShares(amountPaise, type, entries) {
  // entries: [{memberId, value}] value = rupees for unequal, percent for percentage, ignored for equal
  if (type === 'equal') {
    const base = Math.floor(amountPaise / entries.length);
    let rem = amountPaise - base * entries.length;
    return entries.map(e => ({ memberId: e.memberId, amount: base + (rem-- > 0 ? 1 : 0) }));
  }
  if (type === 'unequal') return entries.map(e => ({ memberId: e.memberId, amount: toPaise(e.value) }));
  // percentage: floor each, hand leftover paise out one by one so shares sum exactly
  const shares = entries.map(e => ({ memberId: e.memberId, amount: Math.floor(amountPaise * Number(e.value) / 100) }));
  let rem = amountPaise - shares.reduce((a, s) => a + s.amount, 0), k = 0;
  while (rem > 0 && shares.length) { shares[k % shares.length].amount++; rem--; k++; }
  return shares;
}

function renderGroup() {
  $('groupSelect').innerHTML = state.groups.map(g =>
    '<option value="' + g.id + '"' + (g.id === group().id ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('');
  $('memberList').innerHTML = group().members.length
    ? group().members.map(m => '<span class="chip">' + esc(m.name) +
      '<button type="button" data-remove-member="' + m.id + '" aria-label="Remove ' + esc(m.name) + '">x</button></span>').join('')
    : '<span class="meta">No members yet. Add at least two.</span>';
  $('ePayer').innerHTML = group().members.map(m => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('');
  renderSplitRows();
}
function renderSplitRows(preset) {
  const type = $('eSplitType').value;
  $('splitRows').innerHTML = group().members.map(m => {
    const pre = preset && preset.find(s => s.memberId === m.id);
    const checked = preset ? !!pre : true;
    const val = pre ? (type === 'percentage' ? pre.percent : pre.amount / 100) : '';
    return '<div class="split-row" data-member="' + m.id + '">' +
      '<input type="checkbox" class="split-check"' + (checked ? ' checked' : '') + ' aria-label="Include ' + esc(m.name) + '">' +
      '<span>' + esc(m.name) + '</span>' +
      (type === 'equal'
        ? '<span class="meta">equal share</span>'
        : '<input type="number" class="split-value" min="0" step="0.01" placeholder="' + (type === 'percentage' ? '% share' : '₹ share') + '" value="' + val + '">') +
      '</div>';
  }).join('');
  $('splitHint').textContent = type === 'equal' ? 'Amount is divided equally between ticked members; leftover paise go to the first members so the total is exact.'
    : type === 'unequal' ? 'Enter each ticked member share in rupees. Shares must add up exactly to the expense amount.'
    : 'Enter each ticked member percentage. Percentages must add up to exactly 100.';
}
function renderStats() {
  const ex = groupExpenses();
  const total = ex.reduce((a, e) => a + e.amount, 0);
  $('statTotal').textContent = inr(total);
  $('statCount').textContent = ex.length;
  $('statAvg').textContent = ex.length ? inr(Math.round(total / ex.length)) : '₹0';
  const paid = {};
  ex.forEach(e => paid[e.payerId] = (paid[e.payerId] || 0) + e.amount);
  const top = Object.entries(paid).sort((a, b) => b[1] - a[1])[0];
  $('statTop').textContent = top ? memberName(top[0]) + ' (' + inr(top[1]) + ')' : '—';
  $('statSettled').textContent = inr(groupSettlements().reduce((a, s) => a + s.amount, 0));
}
function renderBalancesAndSettle() {
  const bal = computeBalances();
  $('balanceList').innerHTML = group().members.map(m => {
    const v = bal[m.id] || 0;
    const cls = v > 0 ? 'pos' : v < 0 ? 'neg' : 'zero';
    const label = v > 0 ? 'gets back ' + inr(v) : v < 0 ? 'owes ' + inr(-v) : 'settled';
    return '<div class="balance-row"><span>' + esc(m.name) + '</span><span class="' + cls + '">' + label + '</span></div>';
  }).join('') || '<p class="empty">Add members to see balances.</p>';
  const txns = minimizedTransactions(bal);
  $('allSettled').hidden = txns.length > 0;
  $('settleList').innerHTML = txns.map((t, idx) =>
    '<div class="settle-row"><span><strong>' + esc(memberName(t.fromId)) + '</strong> pays <strong>' +
    esc(memberName(t.toId)) + '</strong></span><span class="pos">' + inr(t.amount) + '</span>' +
    '<button class="btn small" type="button" data-settle="' + idx + '">Mark paid</button></div>').join('');
  $('settleList').dataset.txns = JSON.stringify(txns);
}
function renderCategories() {
  const totals = {};
  groupExpenses().forEach(e => totals[e.category] = (totals[e.category] || 0) + e.amount);
  const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const max = rows.length ? rows[0][1] : 1;
  $('categoryList').innerHTML = rows.length ? rows.map(([cat, amt]) =>
    '<div class="cat-row"><span style="min-width:130px">' + esc(cat) + '</span>' +
    '<span class="bar"><i style="width:' + Math.round(amt / max * 100) + '%"></i></span>' +
    '<strong>' + inr(amt) + '</strong></div>').join('')
    : '<p class="empty">No expenses yet.</p>';
}
function renderHistory() {
  const q = $('searchInput').value.trim().toLowerCase();
  const cat = $('filterCategory').value, sort = $('sortSelect').value;
  let items = [
    ...groupExpenses().map(e => ({ kind: 'expense', date: e.date, amount: e.amount, e })),
    ...groupSettlements().map(s => ({ kind: 'settlement', date: s.date, amount: s.amount, s }))
  ].filter(it => {
    if (it.kind === 'expense' && cat !== 'all' && it.e.category !== cat) return false;
    if (it.kind === 'settlement' && cat !== 'all') return false;
    if (!q) return true;
    const hay = it.kind === 'expense'
      ? (it.e.desc + ' ' + memberName(it.e.payerId) + ' ' + it.e.category)
      : (memberName(it.s.fromId) + ' ' + memberName(it.s.toId) + ' settlement');
    return hay.toLowerCase().includes(q);
  });
  const by = { newest: (a, b) => b.date - a.date, oldest: (a, b) => a.date - b.date,
    high: (a, b) => b.amount - a.amount, low: (a, b) => a.amount - b.amount };
  items.sort(by[sort] || by.newest);
  $('emptyHistory').hidden = items.length > 0;
  $('historyList').innerHTML = items.map(it => {
    const date = new Date(it.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    if (it.kind === 'settlement') {
      return '<div class="history-item"><div class="head"><span><span class="badge settle">Settlement</span>' +
        '<strong>' + esc(memberName(it.s.fromId)) + ' paid ' + esc(memberName(it.s.toId)) + '</strong></span>' +
        '<span class="amount">' + inr(it.amount) + '</span></div>' +
        '<p class="meta">' + date + ' &middot; recorded in app only, no real payment</p>' +
        '<button class="btn small danger" type="button" data-del-settlement="' + it.s.id + '">Undo settlement</button></div>';
    }
    const e = it.e;
    return '<div class="history-item" data-id="' + e.id + '"><div class="head"><span><span class="badge">' + esc(e.category) + '</span>' +
      '<strong>' + esc(e.desc) + '</strong></span><span class="amount">' + inr(e.amount) + '</span></div>' +
      '<p class="meta">' + esc(memberName(e.payerId)) + ' paid &middot; ' + date + ' &middot; ' + e.splitType + ' split: ' +
      e.shares.map(s => esc(memberName(s.memberId)) + ' ' + inr(s.amount)).join(', ') + '</p>' +
      '<div class="row"><button class="btn small" type="button" data-edit-expense="' + e.id + '">Edit</button>' +
      '<button class="btn small danger" type="button" data-del-expense="' + e.id + '">Delete</button></div></div>';
  }).join('');
}
function renderAll() { renderGroup(); renderStats(); renderBalancesAndSettle(); renderCategories(); renderHistory(); }

function resetExpenseForm() {
  editingId = null;
  $('expenseHeading').textContent = 'Add expense';
  $('eDesc').value = ''; $('eAmount').value = '';
  $('eDate').value = new Date().toISOString().slice(0, 10);
  $('eSplitType').value = 'equal'; showError($('expenseError'), '');
  renderSplitRows();
}
function saveExpense() {
  const desc = $('eDesc').value.trim();
  const amount = toPaise($('eAmount').value);
  const payerId = $('ePayer').value, type = $('eSplitType').value;
  const dateVal = $('eDate').value ? new Date($('eDate').value + 'T12:00:00').getTime() : Date.now();
  const entries = [...document.querySelectorAll('.split-row')]
    .filter(r => r.querySelector('.split-check').checked)
    .map(r => ({ memberId: r.dataset.member, value: r.querySelector('.split-value') ? r.querySelector('.split-value').value : '' }));
  const fail = m => showError($('expenseError'), m);
  if (group().members.length < 2) return fail('Add at least two members first.');
  if (desc.length < 2) return fail('Description needs at least 2 characters.');
  if (!amount || amount <= 0) return fail('Amount must be more than ₹0.');
  if (!payerId) return fail('Choose who paid.');
  if (!entries.length) return fail('Tick at least one member to split between.');
  if (type === 'unequal') {
    if (entries.some(e => e.value === '' || Number(e.value) < 0)) return fail('Enter a share (₹0 or more) for every ticked member.');
    const sum = entries.reduce((a, e) => a + toPaise(e.value), 0);
    if (sum !== amount) return fail('Unequal shares add up to ' + inr(sum) + ' but the expense is ' + inr(amount) + '. Fix the shares.');
  }
  if (type === 'percentage') {
    if (entries.some(e => e.value === '' || Number(e.value) < 0)) return fail('Enter a percentage for every ticked member.');
    const sum = entries.reduce((a, e) => a + Number(e.value), 0);
    if (Math.abs(sum - 100) > 0.001) return fail('Percentages add up to ' + sum + '%, they must total exactly 100%.');
  }
  const shares = splitShares(amount, type, entries).filter(s => s.amount > 0 || type === 'equal');
  showError($('expenseError'), '');
  const data = { groupId: group().id, desc, amount, payerId, category: $('eCategory').value,
    date: dateVal, splitType: type, shares };
  if (editingId) {
    const e = state.expenses.find(x => x.id === editingId);
    if (!e) return fail('That expense no longer exists.');
    Object.assign(e, data);
  } else state.expenses.push(Object.assign({ id: uid() }, data));
  save(); resetExpenseForm(); renderAll();
}

$('addGroupBtn').addEventListener('click', () => {
  const name = $('newGroupName').value.trim();
  if (name.length < 2) return showError($('groupError'), 'Group name needs at least 2 characters.');
  showError($('groupError'), '');
  const g = { id: uid(), name, members: [] };
  state.groups.push(g); state.activeGroupId = g.id;
  $('newGroupName').value = ''; save(); resetExpenseForm(); renderAll();
});
$('groupSelect').addEventListener('change', () => { state.activeGroupId = $('groupSelect').value; save(); resetExpenseForm(); renderAll(); });
$('deleteGroupBtn').addEventListener('click', () => {
  if (state.groups.length === 1) return showError($('groupError'), 'You need at least one group. Create another before deleting this one.');
  const id = group().id;
  state.groups = state.groups.filter(g => g.id !== id);
  state.expenses = state.expenses.filter(e => e.groupId !== id);
  state.settlements = state.settlements.filter(s => s.groupId !== id);
  state.activeGroupId = state.groups[0].id;
  showError($('groupError'), ''); save(); resetExpenseForm(); renderAll();
});
$('addMemberBtn').addEventListener('click', () => {
  const name = $('newMemberName').value.trim();
  if (name.length < 2) return showError($('groupError'), 'Member name needs at least 2 characters.');
  if (group().members.some(m => m.name.toLowerCase() === name.toLowerCase()))
    return showError($('groupError'), name + ' is already in this group.');
  showError($('groupError'), '');
  group().members.push({ id: uid(), name });
  $('newMemberName').value = ''; save(); renderAll();
});
$('memberList').addEventListener('click', e => {
  const btn = e.target.closest('[data-remove-member]'); if (!btn) return;
  const id = btn.dataset.removeMember;
  const used = groupExpenses().some(x => x.payerId === id || x.shares.some(s => s.memberId === id)) ||
    groupSettlements().some(s => s.fromId === id || s.toId === id);
  if (used) return showError($('groupError'), memberName(id) + ' appears in expenses or settlements and cannot be removed. Delete those entries first.');
  showError($('groupError'), '');
  group().members = group().members.filter(m => m.id !== id);
  save(); renderAll();
});
$('eSplitType').addEventListener('change', () => renderSplitRows());
$('saveExpenseBtn').addEventListener('click', saveExpense);
$('cancelExpenseBtn').addEventListener('click', resetExpenseForm);
$('settleList').addEventListener('click', e => {
  const btn = e.target.closest('[data-settle]'); if (!btn) return;
  const txns = JSON.parse($('settleList').dataset.txns || '[]');
  const t = txns[Number(btn.dataset.settle)]; if (!t) return;
  state.settlements.push({ id: uid(), groupId: group().id, fromId: t.fromId, toId: t.toId, amount: t.amount, date: Date.now() });
  save(); renderAll();
});
$('historyList').addEventListener('click', e => {
  const edit = e.target.closest('[data-edit-expense]');
  const del = e.target.closest('[data-del-expense]');
  const delS = e.target.closest('[data-del-settlement]');
  if (del) { state.expenses = state.expenses.filter(x => x.id !== del.dataset.delExpense); save(); renderAll(); }
  if (delS) { state.settlements = state.settlements.filter(x => x.id !== delS.dataset.delSettlement); save(); renderAll(); }
  if (edit) {
    const ex = state.expenses.find(x => x.id === edit.dataset.editExpense); if (!ex) return;
    editingId = ex.id;
    $('expenseHeading').textContent = 'Edit expense';
    $('eDesc').value = ex.desc; $('eAmount').value = ex.amount / 100;
    $('ePayer').value = ex.payerId; $('eCategory').value = ex.category;
    $('eDate').value = new Date(ex.date).toISOString().slice(0, 10);
    $('eSplitType').value = ex.splitType;
    const preset = ex.shares.map(s => ({ memberId: s.memberId, amount: s.amount,
      percent: Math.round(s.amount / ex.amount * 10000) / 100 }));
    renderSplitRows(preset);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});
['searchInput', 'filterCategory', 'sortSelect'].forEach(id => $(id).addEventListener('input', renderHistory));

save(); resetExpenseForm(); renderAll();
window.__splitter = { get state() { return state; }, computeBalances, minimizedTransactions, splitShares, inr };
