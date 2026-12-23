let MENU = JSON.parse(localStorage.getItem("hs_menu_cache_v1") || "null") || window.FALLBACK_MENU;
let orders = JSON.parse(localStorage.getItem("hs_orders_v2") || "[]");
let stock = JSON.parse(localStorage.getItem("hs_stock_v2") || JSON.stringify(window.DEFAULT_STOCK));
let cart = [];
let editingOrderId = null;
let pendingPayment = null;
let reportRange = "today";
let reportView = "orders";
let chartInstance = null;

function buildMenuFromRows(rows) {
  const activeRows = (rows || []).filter(r => r.is_active !== false);
  if (!activeRows.length) return;

  const catMap = new Map();
  const sorted = [...activeRows].sort((a, b) =>
    (a.category_sort ?? 99) - (b.category_sort ?? 99) ||
    (a.item_sort ?? 99) - (b.item_sort ?? 99) ||
    String(a.name).localeCompare(String(b.name))
  );

  for (const r of sorted) {
    if (!catMap.has(r.category_id)) {
      catMap.set(r.category_id, {
        id: r.category_id,
        title: r.category_title,
        icon: r.category_icon || "fa-utensils",
        type: r.category_type === "pizza" ? "pizza" : "square",
        img: r.category_img || "",
        items: []
      });
    }

    const item = {
      id: r.id,
      name: r.name,
      ing: r.ingredients || {}
    };

    if (r.category_type === "pizza" && r.sizes && typeof r.sizes === "object") {
      item.sizes = r.sizes;
    } else {
      item.price = Number(r.price ?? 0);
    }

    catMap.get(r.category_id).items.push(item);
  }

  MENU = Array.from(catMap.values());
  localStorage.setItem("hs_menu_cache_v1", JSON.stringify(MENU));
  renderMenu();
  renderHotSale();
}

function saveData() {
  localStorage.setItem("hs_orders_v2", JSON.stringify(orders));
  localStorage.setItem("hs_stock_v2", JSON.stringify(stock));
  updateBadges();
}

function pad(n) { return String(n).padStart(2, "0"); }
function pad3(n) { return String(n).padStart(3, "0"); }
function dateCode(d = new Date()) { return `${pad(d.getDate())}${pad(d.getMonth() + 1)}${String(d.getFullYear()).slice(-2)}`; }
function isoDate(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function timeStr(d = new Date()) { return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }

function nextOrderNumber() {
  const code = dateCode(new Date());
  const todays = orders.filter(o => o.id && o.id.endsWith("-" + code));
  let maxSeq = 0;
  todays.forEach(o => {
    const seq = parseInt(o.id.split("-")[0], 10);
    if (seq > maxSeq) maxSeq = seq;
  });
  return `${pad3(maxSeq + 1)}-${code}`;
}

function findMenuItem(itemId) {
  for (const cat of MENU) {
    for (const it of cat.items) {
      if (it.id === itemId) return it;
    }
  }
  return null;
}

function adjustStock(items, sign) {
  items.forEach(ci => {
    const ref = findMenuItem(ci.menuId);
    if (!ref || !ref.ing) return;
    Object.entries(ref.ing).forEach(([k, v]) => {
      const s = stock.find(x => x.key === k);
      if (s) s.qty = Math.max(0, +(s.qty + sign * v * ci.qty).toFixed(2));
    });
  });
}

function updateBadges() {
  const p = orders.filter(o => o.status === "pending").length;
  const r = orders.filter(o => o.status === "ready").length;
  const low = stock.some(s => s.qty <= s.min);
  const bk = document.getElementById("badgeKitchen");
  const bd = document.getElementById("badgeDelivery");
  const bs = document.getElementById("badgeStock");
  bk.textContent = p; bk.classList.toggle("hidden", p === 0);
  bd.textContent = r; bd.classList.toggle("hidden", r === 0);
  bs.classList.toggle("hidden", !low);
}

function addToCart(menuId, name, price, sizeLabel = "") {
  const fullName = sizeLabel ? `${name} (${sizeLabel})` : name;
  const existing = cart.find(c => c.menuId === menuId && c.name === fullName);
  if (existing) existing.qty += 1;
  else cart.push({ menuId, name: fullName, price, qty: 1 });
  updateCartBadge();
}

function updateCartBadge() {
  document.getElementById("cartCount").textContent = cart.reduce((a, b) => a + b.qty, 0);
}

function renderMenu() {
  document.getElementById("jumpBar").innerHTML = MENU.map(c =>
    `<a href="#sec-${c.id}" class="shrink-0 bg-slate-900 hover:bg-slate-800 text-xs font-semibold px-3 py-1.5 rounded-full flex items-center gap-1.5 border border-slate-700">
      <i class="fa-solid ${c.icon} text-orange-400"></i>${c.title}
    </a>`
  ).join("");

  document.getElementById("menuContainer").innerHTML = MENU.map(cat => {
    const body = cat.type === "pizza"
      ? `<div class="space-y-2">
          ${cat.items.map(it => `
            <div class="bg-slate-950/85 backdrop-blur border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div class="font-semibold text-sm">${it.name}</div>
              <div class="flex gap-1.5 shrink-0">
                ${Object.entries(it.sizes || {}).map(([sz, pr]) =>
                  `<button onclick="addToCart('${it.id}','${it.name}',${pr},'${sz}')" class="bg-orange-500 hover:bg-orange-600 active:scale-95 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg transition">
                    ${sz} ${pr}
                  </button>`
                ).join("")}
              </div>
            </div>`).join("")}
        </div>`
      : `<div class="grid grid-cols-2 gap-2.5">
          ${cat.items.map(it => `
            <div class="bg-slate-950/85 backdrop-blur border border-white/10 rounded-xl p-3 flex flex-col justify-between aspect-square">
              <div class="font-bold text-sm leading-snug">${it.name}</div>
              <button onclick="addToCart('${it.id}','${it.name}',${it.price})" class="w-full bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-extrabold text-sm py-2 rounded-xl transition">
                Rs. ${it.price}
              </button>
            </div>`).join("")}
        </div>`;

    return `
      <section id="sec-${cat.id}" class="cat-banner p-3.5 border border-slate-700/70 shadow-lg" style="background-image:url('${cat.img}')">
        <div class="flex items-center gap-2 mb-3">
          <i class="fa-solid ${cat.icon} text-orange-400"></i>
          <h2 class="font-extrabold text-base text-white">${cat.title}</h2>
        </div>
        ${body}
      </section>`;
  }).join("");

  renderHotSale();
}

function renderHotSale() {
  const counts = {};
  orders.forEach(o => o.items.forEach(it => { counts[it.menuId] = (counts[it.menuId] || 0) + it.qty; }));
  let top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => findMenuItem(id)).filter(Boolean);
  const fallback = ["b1", "s1", "t1", "d1"].map(findMenuItem).filter(Boolean);
  fallback.forEach(f => { if (top.length < 4 && !top.some(x => x.id === f.id)) top.push(f); });
  if (!top.length && MENU[0]?.items?.length) top = MENU[0].items.slice(0, 4);

  document.getElementById("hotSaleGrid").innerHTML = top.map(it => {
    const pr = it.price ?? (it.sizes ? it.sizes.S : 0);
    const sz = it.sizes ? "S" : "";
    return `
      <div class="bg-slate-950/90 border border-orange-500/30 rounded-xl p-2.5 flex flex-col justify-between">
        <div class="font-bold text-xs leading-tight mb-2">${it.name}</div>
        <button onclick="addToCart('${it.id}','${it.name}',${pr},'${sz}')" class="w-full bg-orange-500 hover:bg-orange-600 active:scale-95 text-white text-xs font-extrabold py-1.5 rounded-lg transition">
          Rs. ${pr}${sz ? " (" + sz + ")" : ""}
        </button>
      </div>`;
  }).join("");
}

function openCart() { document.getElementById("cartModal").classList.remove("hidden"); renderCart(); }
function closeCart() { document.getElementById("cartModal").classList.add("hidden"); }

function renderCart() {
  const list = document.getElementById("cartItems");
  const banner = document.getElementById("editingBanner");
  const btn = document.getElementById("sendOrderBtn");
  if (editingOrderId) {
    banner.classList.remove("hidden");
    document.getElementById("editingText").textContent = `#${editingOrderId}`;
    btn.innerHTML = `<i class="fa-solid fa-check"></i> Update Order`;
  } else {
    banner.classList.add("hidden");
    btn.innerHTML = `<i class="fa-solid fa-paper-plane"></i> Send Order`;
  }

  if (!cart.length) {
    list.innerHTML = `<div class="text-center text-slate-600 py-8"><i class="fa-solid fa-cart-arrow-down text-3xl"></i></div>`;
    document.getElementById("cartTotal").textContent = "Rs. 0";
    return;
  }

  list.innerHTML = cart.map((c, idx) => `
    <div class="bg-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2">
      <div class="min-w-0">
        <div class="text-sm font-semibold truncate">${c.name}</div>
        <div class="text-xs text-orange-400 font-bold">Rs. ${c.price * c.qty}</div>
      </div>
      <div class="flex items-center gap-1.5">
        <button onclick="chgQty(${idx},-1)" class="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600"><i class="fa-solid fa-minus text-xs"></i></button>
        <span class="w-5 text-center text-sm font-bold">${c.qty}</span>
        <button onclick="chgQty(${idx},1)" class="w-7 h-7 rounded-lg bg-slate-700 hover:bg-slate-600"><i class="fa-solid fa-plus text-xs"></i></button>
        <button onclick="removeCartItem(${idx})" class="w-7 h-7 rounded-lg bg-red-500/20 text-red-400"><i class="fa-solid fa-trash text-xs"></i></button>
      </div>
    </div>`).join("");

  document.getElementById("cartTotal").textContent = `Rs. ${cart.reduce((a, b) => a + b.price * b.qty, 0)}`;
}

function chgQty(idx, delta) { cart[idx].qty += delta; if (cart[idx].qty <= 0) cart.splice(idx, 1); updateCartBadge(); renderCart(); }
function removeCartItem(idx) { cart.splice(idx, 1); updateCartBadge(); renderCart(); }

function submitOrder() {
  const nameInput = document.getElementById("custName");
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.classList.remove("shake");
    void nameInput.offsetWidth;
    nameInput.classList.add("shake");
    nameInput.focus();
    return;
  }
  if (!cart.length) return;

  const address = document.getElementById("custAddress").value.trim();
  const phone = document.getElementById("custPhone").value.trim();
  const total = cart.reduce((a, b) => a + b.price * b.qty, 0);
  let syncedOrd = null;

  if (editingOrderId) {
    const ord = orders.find(o => o.id === editingOrderId);
    if (ord) {
      adjustStock(ord.items, +1);
      ord.customer = name;
      ord.address = address;
      ord.phone = phone;
      ord.items = JSON.parse(JSON.stringify(cart));
      ord.total = total;
      adjustStock(ord.items, -1);
      syncedOrd = ord;
    }
    editingOrderId = null;
  } else {
    const now = new Date();
    const ord = {
      id: nextOrderNumber(),
      date: isoDate(now),
      customer: name,
      address,
      phone,
      items: JSON.parse(JSON.stringify(cart)),
      total,
      status: "pending",
      paymentMode: null,
      receivedAt: timeStr(now),
      readyAt: null,
      deliveredAt: null
    };
    orders.unshift(ord);
    adjustStock(ord.items, -1);
    syncedOrd = ord;
  }

  cart = [];
  nameInput.value = "";
  document.getElementById("custAddress").value = "";
  document.getElementById("custPhone").value = "";
  updateCartBadge();
  saveData();
  if (syncedOrd && window.pushOrderToSupabase) window.pushOrderToSupabase(syncedOrd);
  if (window.pushStockToSupabase) window.pushStockToSupabase(stock);
  closeCart();
  renderHotSale();
  renderKitchen();
  renderDelivery();
  renderStock();
}

function editOrder(id) {
  const ord = orders.find(o => o.id === id);
  if (!ord) return;
  editingOrderId = ord.id;
  cart = JSON.parse(JSON.stringify(ord.items));
  document.getElementById("custName").value = ord.customer || "";
  document.getElementById("custAddress").value = ord.address || "";
  document.getElementById("custPhone").value = ord.phone || "";
  updateCartBadge();
  openCart();
}

function cancelEdit() {
  editingOrderId = null;
  cart = [];
  document.getElementById("custName").value = "";
  document.getElementById("custAddress").value = "";
  document.getElementById("custPhone").value = "";
  updateCartBadge();
  renderCart();
}

function renderKitchen() {
  const pending = orders.filter(o => o.status === "pending");
  document.getElementById("kitchenCount").textContent = pending.length;
  const list = document.getElementById("kitchenList");
  if (!pending.length) {
    list.innerHTML = `<div class="col-span-full text-center text-slate-600 py-10"><i class="fa-solid fa-check-double text-3xl"></i></div>`;
    return;
  }
  list.innerHTML = pending.map(o => `
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
      <div class="flex items-start justify-between">
        <div>
          <div class="text-xs font-mono text-orange-400 font-bold">#${o.id}</div>
          <div class="font-bold text-sm">${o.customer}</div>
          ${o.address ? `<div class="text-xs text-slate-400"><i class="fa-solid fa-location-dot mr-1"></i>${o.address}</div>` : ""}
        </div>
        <div class="text-xs text-slate-400"><i class="fa-regular fa-clock mr-1"></i>${o.receivedAt}</div>
      </div>
      <div class="border-t border-slate-800 pt-2 space-y-1 text-sm">
        ${o.items.map(i => `<div class="flex justify-between"><span>${i.qty}x ${i.name}</span><span class="text-slate-400">Rs. ${i.price * i.qty}</span></div>`).join("")}
      </div>
      <div class="flex gap-2 pt-1">
        <button onclick="editOrder('${o.id}')" class="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
          <i class="fa-solid fa-pen"></i> Edit
        </button>
        <button onclick="deleteOrder('${o.id}')" class="bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/40 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5">
          <i class="fa-solid fa-trash"></i> Delete
        </button>
        <button onclick="markReady('${o.id}')" class="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-check"></i> Ready
        </button>
      </div>
    </div>`).join("");
}

function deleteOrder(id) {
  const ord = orders.find(o => o.id === id);
  if (!ord) return;
  if (!confirm(`Are you sure you want to delete order #${ord.id} (${ord.customer})?`)) return;

  adjustStock(ord.items, +1);
  orders = orders.filter(o => o.id !== id);
  saveData();
  if (window.deleteOrderFromSupabase) window.deleteOrderFromSupabase(id);
  if (window.pushStockToSupabase) window.pushStockToSupabase(stock);

  renderHotSale();
  renderKitchen();
  renderDelivery();
  renderStock();
}

function markReady(id) {
  const ord = orders.find(o => o.id === id);
  if (!ord) return;
  ord.status = "ready";
  ord.readyAt = timeStr(new Date());
  saveData();
  if (window.pushOrderToSupabase) window.pushOrderToSupabase(ord);
  renderKitchen();
  renderDelivery();
}

function renderDelivery() {
  const ready = orders.filter(o => o.status === "ready");
  document.getElementById("deliveryCount").textContent = ready.length;
  const list = document.getElementById("deliveryList");
  if (!ready.length) {
    list.innerHTML = `<div class="col-span-full text-center text-slate-600 py-10"><i class="fa-solid fa-box-open text-3xl"></i></div>`;
    return;
  }
  list.innerHTML = ready.map(o => `
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
      <div class="flex items-start justify-between">
        <div>
          <div class="text-xs font-mono text-sky-400 font-bold">#${o.id}</div>
          <div class="font-bold text-sm">${o.customer}</div>
          ${o.address ? `<div class="text-xs text-slate-300"><i class="fa-solid fa-location-dot mr-1"></i>${o.address}</div>` : ""}
          ${o.phone ? `<div class="text-xs text-sky-400"><i class="fa-solid fa-phone mr-1"></i>${o.phone}</div>` : ""}
        </div>
        <div class="text-right">
          <div class="font-extrabold text-orange-400">Rs. ${o.total}</div>
          <div class="text-[11px] text-slate-400">${o.readyAt || ""}</div>
        </div>
      </div>
      <div class="border-t border-slate-800 pt-2 space-y-1 text-xs text-slate-300">
        ${o.items.map(i => `<div class="flex justify-between"><span>${i.qty}x ${i.name}</span><span>Rs. ${i.price * i.qty}</span></div>`).join("")}
      </div>
      <div class="flex gap-2 pt-1">
        <button onclick="editOrder('${o.id}')" class="flex-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-pen"></i> Edit
        </button>
        <button onclick="returnToKitchen('${o.id}')" class="flex-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-rotate-left"></i> Return
        </button>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <button onclick="openPaymentModal('${o.id}','Cash')" class="bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-money-bill-wave"></i> Cash
        </button>
        <button onclick="openPaymentModal('${o.id}','Easypaisa')" class="bg-sky-600 hover:bg-sky-700 text-white py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
          <i class="fa-solid fa-mobile-screen"></i> Easypaisa
        </button>
      </div>
    </div>`).join("");
}

function returnToKitchen(id) {
  const ord = orders.find(o => o.id === id);
  if (!ord) return;
  if (!confirm(`Return order #${ord.id} (${ord.customer}) back to Kitchen?`)) return;

  ord.status = "pending";
  ord.readyAt = null;
  saveData();
  if (window.pushOrderToSupabase) window.pushOrderToSupabase(ord);

  renderKitchen();
  renderDelivery();
}

function openPaymentModal(id, mode) {
  const ord = orders.find(o => o.id === id);
  if (!ord) return;
  pendingPayment = { id, mode, originalTotal: Number(ord.total || 0) };

  const isCash = mode === "Cash";
  const icon = document.getElementById("payModalIcon");
  const modeBadge = document.getElementById("payModeBadge");
  const confirmBtn = document.getElementById("payConfirmBtn");

  document.getElementById("payOrderId").textContent = `#${ord.id}`;
  document.getElementById("payCustomer").textContent = ord.customer || "";
  document.getElementById("payOriginalTotal").textContent = `Rs. ${pendingPayment.originalTotal}`;

  icon.className = isCash ? "fa-solid fa-money-bill-wave text-emerald-400" : "fa-solid fa-mobile-screen text-sky-400";
  modeBadge.textContent = mode;
  modeBadge.className = isCash ? "font-bold text-emerald-400" : "font-bold text-sky-400";
  confirmBtn.className = `${isCash ? "bg-emerald-600 hover:bg-emerald-700" : "bg-sky-600 hover:bg-sky-700"} flex-1 active:scale-95 text-white font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 transition`;
  confirmBtn.innerHTML = `<i class="fa-solid fa-check"></i> ${isCash ? "Cash Received" : "Payment Received"}`;

  const discInput = document.getElementById("payDiscountInput");
  discInput.value = "0";
  discInput.max = String(pendingPayment.originalTotal);
  updatePayableAmount();

  document.getElementById("paymentModal").classList.remove("hidden");
  setTimeout(() => discInput.select(), 50);
}

function closePaymentModal() {
  pendingPayment = null;
  document.getElementById("paymentModal").classList.add("hidden");
}

function updatePayableAmount() {
  if (!pendingPayment) return;
  const discInput = document.getElementById("payDiscountInput");
  let discount = parseFloat(discInput.value);
  if (isNaN(discount) || discount < 0) discount = 0;
  if (discount > pendingPayment.originalTotal) discount = pendingPayment.originalTotal;
  const receivable = Math.max(0, +(pendingPayment.originalTotal - discount).toFixed(2));
  document.getElementById("payReceivableTotal").textContent = `Rs. ${receivable}`;
}

function confirmPayment() {
  if (!pendingPayment) return;
  const discInput = document.getElementById("payDiscountInput");
  let discount = parseFloat(discInput.value);
  if (isNaN(discount) || discount < 0) discount = 0;
  if (discount > pendingPayment.originalTotal) discount = pendingPayment.originalTotal;
  const receivable = Math.max(0, +(pendingPayment.originalTotal - discount).toFixed(2));

  const { id, mode } = pendingPayment;
  closePaymentModal();
  completeOrder(id, mode, discount, receivable);
}

function completeOrder(id, mode, discount = 0, receivable = null) {
  const ord = orders.find(o => o.id === id);
  if (!ord) return;
  ord.total = receivable !== null ? receivable : ord.total;
  ord.discount = discount;
  ord.status = "completed";
  ord.paymentMode = mode;
  ord.deliveredAt = timeStr(new Date());
  saveData();
  if (window.pushOrderToSupabase) window.pushOrderToSupabase(ord);
  renderDelivery();
  renderReports();
}

function renderStock() {
  document.getElementById("stockList").innerHTML = stock.map((s, idx) => {
    const low = s.qty <= s.min;
    return `
      <div class="bg-slate-900 border ${low ? "border-red-500/70" : "border-slate-800"} rounded-2xl p-3.5 flex items-center justify-between">
        <div>
          <div class="font-semibold text-sm flex items-center gap-1.5">
            ${low ? `<i class="fa-solid fa-triangle-exclamation text-red-400"></i>` : ""}
            ${s.name}
          </div>
          <div class="text-xs ${low ? "text-red-400 font-bold" : "text-slate-400"}">${s.qty} ${s.unit}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="adjStockManual(${idx},-1)" class="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700"><i class="fa-solid fa-minus text-xs"></i></button>
          <button onclick="adjStockManual(${idx},1)" class="w-8 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-700"><i class="fa-solid fa-plus text-xs"></i></button>
        </div>
      </div>`;
  }).join("");
}

function adjStockManual(idx, delta) {
  stock[idx].qty = Math.max(0, stock[idx].qty + delta);
  saveData();
  if (window.pushStockToSupabase) window.pushStockToSupabase(stock);
  renderStock();
}
function openAddStockModal() { document.getElementById("stockModal").classList.remove("hidden"); }
function closeAddStockModal() { document.getElementById("stockModal").classList.add("hidden"); }
function saveNewStock() {
  const name = document.getElementById("newStockName").value.trim();
  const qty = parseFloat(document.getElementById("newStockQty").value) || 0;
  const unit = document.getElementById("newStockUnit").value.trim() || "pcs";
  const min = parseFloat(document.getElementById("newStockMin").value) || 5;
  if (!name) return;
  stock.push({ key: name.toLowerCase().replace(/\s+/g, "_"), name, qty, unit, min });
  saveData();
  if (window.pushStockToSupabase) window.pushStockToSupabase(stock);
  closeAddStockModal();
  renderStock();
}

function setReportRange(r) {
  reportRange = r;
  ["today", "week", "month", "custom"].forEach(k => document.getElementById("flt-" + k).classList.toggle("chip-active", k === r));
  document.getElementById("customRangeBox").classList.toggle("hidden", r !== "custom");
  renderReports();
}

function setReportView(v) {
  reportView = v;
  document.getElementById("viewOrdersBtn").className = `flex-1 py-2 rounded-xl text-xs font-bold transition ${v === "orders" ? "bg-orange-500 text-white" : "text-slate-300"}`;
  document.getElementById("viewItemsBtn").className = `flex-1 py-2 rounded-xl text-xs font-bold transition ${v === "items" ? "bg-orange-500 text-white" : "text-slate-300"}`;
  document.getElementById("reportOrdersList").classList.toggle("hidden", v !== "orders");
  document.getElementById("reportItemsList").classList.toggle("hidden", v !== "items");
}

function getFilteredOrders() {
  const completed = orders.filter(o => o.status === "completed");
  const now = new Date();
  const todayIso = isoDate(now);
  if (reportRange === "today") return completed.filter(o => o.date === todayIso);
  if (reportRange === "week") { const d = new Date(now); d.setDate(d.getDate() - 6); return completed.filter(o => o.date >= isoDate(d) && o.date <= todayIso); }
  if (reportRange === "month") { const d = new Date(now); d.setDate(d.getDate() - 29); return completed.filter(o => o.date >= isoDate(d) && o.date <= todayIso); }
  const s = document.getElementById("customStart").value;
  const e = document.getElementById("customEnd").value;
  return completed.filter(o => (!s || o.date >= s) && (!e || o.date <= e));
}

function renderReports() {
  const list = getFilteredOrders();
  const total = list.reduce((a, b) => a + b.total, 0);
  const cash = list.filter(o => o.paymentMode === "Cash").reduce((a, b) => a + b.total, 0);
  const easy = list.filter(o => o.paymentMode === "Easypaisa").reduce((a, b) => a + b.total, 0);

  document.getElementById("kpiTotal").textContent = `Rs. ${total}`;
  document.getElementById("kpiOrders").textContent = list.length;
  document.getElementById("kpiCash").textContent = `Rs. ${cash}`;
  document.getElementById("kpiEasy").textContent = `Rs. ${easy}`;

  document.getElementById("reportOrdersList").innerHTML = list.length ? list.map(o => `
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 text-xs space-y-1.5">
      <div class="flex items-start justify-between">
        <div>
          <div class="font-mono text-orange-400 font-bold">#${o.id}</div>
          <div class="text-sm font-bold text-white">${o.customer}</div>
        </div>
        <div class="text-right">
          <div class="text-sm font-extrabold text-emerald-400">Rs. ${o.total}</div>
          <span class="px-2 py-0.5 rounded bg-slate-800 text-[10px]">${o.paymentMode}</span>
        </div>
      </div>
      <div class="text-slate-300">${o.items.map(i => `${i.qty}x ${i.name}`).join(", ")}</div>
      <div class="border-t border-slate-800 pt-1.5 text-[11px] text-slate-400 space-y-0.5">
        <div><i class="fa-solid fa-inbox w-4 text-orange-400"></i> ${o.receivedAt || "-"}</div>
        <div><i class="fa-solid fa-fire-burner w-4 text-amber-400"></i> ${o.readyAt || "-"}</div>
        <div><i class="fa-solid fa-check-double w-4 text-emerald-400"></i> ${o.deliveredAt || "-"}</div>
      </div>
    </div>`).join("") : `<div class="text-center text-slate-600 py-6"><i class="fa-solid fa-chart-simple text-2xl"></i></div>`;

  const itemMap = {};
  list.forEach(o => o.items.forEach(i => {
    if (!itemMap[i.name]) itemMap[i.name] = { qty: 0, rev: 0 };
    itemMap[i.name].qty += i.qty;
    itemMap[i.name].rev += i.price * i.qty;
  }));
  const itemRows = Object.entries(itemMap).sort((a, b) => b[1].rev - a[1].rev);
  document.getElementById("reportItemsList").innerHTML = itemRows.length ? itemRows.map(([name, d]) => `
    <div class="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex items-center justify-between text-sm">
      <div>
        <div class="font-semibold">${name}</div>
        <div class="text-xs text-slate-400">Qty: ${d.qty}</div>
      </div>
      <div class="font-extrabold text-orange-400">Rs. ${d.rev}</div>
    </div>`).join("") : `<div class="text-center text-slate-600 py-6"><i class="fa-solid fa-list text-2xl"></i></div>`;

  const byDate = {};
  list.forEach(o => { byDate[o.date] = (byDate[o.date] || 0) + o.total; });
  const labels = Object.keys(byDate).sort();
  const values = labels.map(l => byDate[l]);
  const ctx = document.getElementById("salesChart").getContext("2d");
  if (chartInstance) chartInstance.destroy();
  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels.length ? labels : [isoDate()],
      datasets: [{
        label: "Sales (Rs.)",
        data: values.length ? values : [0],
        borderColor: "#f97316",
        backgroundColor: "rgba(249,115,22,0.18)",
        tension: 0.35,
        fill: true
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#94a3b8", font: { size: 10 } }, grid: { color: "rgba(148,163,184,0.1)" } },
        y: { ticks: { color: "#94a3b8", font: { size: 10 } }, grid: { color: "rgba(148,163,184,0.1)" }, beginAtZero: true }
      }
    }
  });
}

async function exportPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  const now = new Date();
  const dStr = `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`;
  const fileName = `DSR(${dStr}).pdf`;
  const list = getFilteredOrders();

  doc.setFontSize(16);
  doc.text("Hot Spot Pizza - Daily Sales Report", 14, 15);
  doc.setFontSize(10);
  doc.text(`Date: ${dStr}   |   Orders: ${list.length}   |   Total: Rs. ${list.reduce((a, b) => a + b.total, 0)}`, 14, 22);

  const rows = list.map(o => [
    o.id,
    o.customer,
    o.items.map(i => `${i.qty}x ${i.name}`).join(", "),
    `${o.receivedAt || "-"}\n${o.readyAt || "-"}\n${o.deliveredAt || "-"}`,
    `Rs. ${o.total}`,
    o.paymentMode || "-"
  ]);

  doc.autoTable({
    startY: 28,
    head: [["Order #", "Customer", "Items", "Times (R/Rd/D)", "Amount", "Mode"]],
    body: rows,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [249, 115, 22] }
  });

  const blob = doc.output("blob");
  const file = new File([blob], fileName, { type: "application/pdf" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ title: fileName, files: [file] }); return; } catch (e) {}
  }
  doc.save(fileName);
}

function switchTab(tab) {
  if ((tab === "stock" || tab === "reports") && window.currentRole !== "master") {
    tab = "order";
  }
  ["order", "kitchen", "delivery", "stock", "reports"].forEach(t => {
    document.getElementById("tab-" + t).classList.toggle("hidden", t !== tab);
    document.getElementById("nav-" + t).classList.toggle("active", t === tab);
  });
  if (tab === "kitchen") renderKitchen();
  if (tab === "delivery") renderDelivery();
  if (tab === "stock") renderStock();
  if (tab === "reports") renderReports();
}

renderMenu();
renderKitchen();
renderDelivery();
renderStock();
updateBadges();
