import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://vsptxphfarazvgdwzfiu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HBTw3AhZIssbdoj_skiNJA_PIJY7M8y';
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

window.currentRole = null;
let authInitialized = false;
let menuChannel = null;

function toDbOrder(o) {
  return {
    id: o.id,
    order_date: o.date,
    customer: o.customer,
    address: o.address || '',
    phone: o.phone || '',
    items: o.items || [],
    total: o.total || 0,
    status: o.status || 'pending',
    payment_mode: o.paymentMode || null,
    received_at: o.receivedAt || null,
    ready_at: o.readyAt || null,
    delivered_at: o.deliveredAt || null
  };
}

function fromDbOrder(r) {
  return {
    id: r.id,
    date: r.order_date,
    customer: r.customer,
    address: r.address || '',
    phone: r.phone || '',
    items: r.items || [],
    total: Number(r.total || 0),
    status: r.status || 'pending',
    paymentMode: r.payment_mode || null,
    receivedAt: r.received_at || null,
    readyAt: r.ready_at || null,
    deliveredAt: r.delivered_at || null
  };
}

function showAuthError(msg) {
  const errEl = document.getElementById('authError');
  errEl.textContent = msg;
  errEl.classList.remove('hidden');
}

function clearAuthError() {
  const errEl = document.getElementById('authError');
  errEl.textContent = '';
  errEl.classList.add('hidden');
}

function lockApp(message = '') {
  window.currentRole = null;
  orders = [];
  cart = [];
  updateCartBadge();
  localStorage.removeItem('hs_orders_v2');
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('roleBadge').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
  if (message) showAuthError(message);
}

function applyRolePermissions(role) {
  const isMaster = role === 'master';
  const badge = document.getElementById('roleBadge');
  badge.textContent = isMaster ? 'MASTER' : 'USER';
  badge.classList.remove('hidden');

  document.getElementById('nav-stock').classList.toggle('hidden', !isMaster);
  document.getElementById('nav-reports').classList.toggle('hidden', !isMaster);

  if (!isMaster) {
    const onRestricted =
      !document.getElementById('tab-stock').classList.contains('hidden') ||
      !document.getElementById('tab-reports').classList.contains('hidden');
    if (onRestricted) switchTab('order');
  }
}

async function fetchAndApplyMenu() {
  const { data: menuRows, error } = await sb
    .from('menu_items')
    .select('*')
    .eq('is_active', true);

  if (error) {
    console.error('Menu sync error:', error.message);
    return;
  }
  if (Array.isArray(menuRows) && menuRows.length) {
    buildMenuFromRows(menuRows);
  }
}

function subscribeMenuRealtime() {
  if (menuChannel) return;
  menuChannel = sb
    .channel('hotspot-menu-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items' }, async () => {
      await fetchAndApplyMenu();
    })
    .subscribe();
}

window.syncFromSupabase = async function () {
  const [{ data: ordRows, error: ordErr }, { data: stkRows, error: stkErr }] = await Promise.all([
    sb.from('orders').select('*').order('created_at', { ascending: false }),
    sb.from('stock').select('*').order('name', { ascending: true })
  ]);

  await fetchAndApplyMenu();

  if (!ordErr && Array.isArray(ordRows)) {
    orders = ordRows.map(fromDbOrder);
    localStorage.setItem('hs_orders_v2', JSON.stringify(orders));
  }
  if (!stkErr && Array.isArray(stkRows) && stkRows.length) {
    stock = stkRows.map(r => ({
      key: r.key,
      name: r.name,
      qty: Number(r.qty),
      unit: r.unit,
      min: Number(r.min_qty)
    }));
    localStorage.setItem('hs_stock_v2', JSON.stringify(stock));
  }

  renderHotSale();
  renderKitchen();
  renderDelivery();
  renderStock();
  updateBadges();
};

window.pushOrderToSupabase = async function (ord) {
  if (!window.currentRole) return;
  const { error } = await sb.from('orders').upsert(toDbOrder(ord), { onConflict: 'id' });
  if (error) console.error('Order sync error:', error.message);
};

window.deleteOrderFromSupabase = async function (id) {
  if (!window.currentRole) return;
  const { error } = await sb.from('orders').delete().eq('id', id);
  if (error) console.error('Order delete error:', error.message);
};

window.pushStockToSupabase = async function (items) {
  if (window.currentRole !== 'master') return;
  const rows = items.map(s => ({
    key: s.key,
    name: s.name,
    qty: s.qty,
    unit: s.unit,
    min_qty: s.min,
    updated_at: new Date().toISOString()
  }));
  const { error } = await sb.from('stock').upsert(rows, { onConflict: 'key' });
  if (error) console.error('Stock sync error:', error.message);
};

async function verifySessionAndRole(session) {
  if (!session || !session.user) {
    lockApp();
    return;
  }

  const { data: roleRow, error } = await sb
    .from('user_roles')
    .select('role')
    .eq('user_id', session.user.id)
    .single();

  const role = roleRow?.role;
  if (error || (role !== 'master' && role !== 'user')) {
    await sb.auth.signOut();
    lockApp('Access denied: this account is not assigned as master or user.');
    return;
  }

  window.currentRole = role;
  clearAuthError();
  document.getElementById('authScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  applyRolePermissions(role);
  await window.syncFromSupabase();
  subscribeMenuRealtime();
}

window.loginWithSupabase = async function () {
  const btn = document.getElementById('authSubmitBtn');
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  clearAuthError();
  btn.disabled = true;

  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      showAuthError(error.message);
      return;
    }
    await verifySessionAndRole(data.session);
  } finally {
    btn.disabled = false;
  }
};

window.logoutSupabase = async function () {
  await sb.auth.signOut();
  document.getElementById('authPassword').value = '';
  lockApp();
};

sb.auth.onAuthStateChange(async (_event, session) => {
  if (!authInitialized) return;
  await verifySessionAndRole(session);
});

const { data: { session } } = await sb.auth.getSession();
authInitialized = true;
await verifySessionAndRole(session);
