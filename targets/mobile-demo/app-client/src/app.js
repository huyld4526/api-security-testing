import { ApiClient, DEFAULT_BASE_URLS, ApiError } from "./api.js";

const api = new ApiClient();
const app = document.querySelector("#app");
const screen = document.querySelector("#screen");
const nav = document.querySelector("#bottom-nav");
const versionSelect = document.querySelector("#backend-version");
const connection = document.querySelector("#connection-state");
const toast = document.querySelector("#toast");
const state = { user: null, userId: null, route: "home", busy: false };

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function showToast(message, kind = "") {
  toast.textContent = message;
  toast.className = `toast visible ${kind}`;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toast.className = "toast"; }, 3200);
}

function setBusy(value) {
  state.busy = value;
  screen.classList.toggle("loading", value);
  screen.setAttribute("aria-busy", String(value));
}

function profileMarkup(user) {
  const safe = {
    id: escapeHtml(user?.id),
    username: escapeHtml(user?.username),
    email: escapeHtml(user?.email),
    role: escapeHtml(user?.role || "unknown"),
  };
  return `<div class="list-row"><span>User ID</span><span>${safe.id}</span></div><div class="list-row"><span>Username</span><span>${safe.username}</span></div><div class="list-row"><span>Email</span><span>${safe.email}</span></div><div class="list-row"><span>Role</span><span class="tag">${safe.role}</span></div>`;
}

function renderAuth(mode = "login", notice = "") {
  nav.classList.add("hidden");
  const register = mode === "register";
  screen.innerHTML = `<section class="auth-card"><p class="eyebrow">${api.version.toUpperCase()} · ${api.version === "v1" ? "VULNERABLE LAB" : "PATCHED LAB"}</p><h2>${register ? "Tạo tài khoản" : "Chào mừng trở lại"}</h2><p>${register ? "API hiện nhận username và password. Email được backend tự tạo theo fixture." : "Đăng nhập bằng username theo API contract hiện tại."}</p>${notice ? `<div class="notice error">${escapeHtml(notice)}</div>` : ""}<form id="auth-form" class="form" data-mode="${register ? "register" : "login"}"><div class="field"><label for="username">Username</label><input id="username" name="username" autocomplete="username" minlength="1" maxlength="40" required></div>${register ? "" : ""}<div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="${register ? "new-password" : "current-password"}" required></div><button class="button primary" type="submit">${register ? "Tạo tài khoản" : "Đăng nhập"}</button></form><div class="form-switch">${register ? "Đã có tài khoản?" : "Chưa có tài khoản?"} <button class="text-button" data-action="${register ? "show-login" : "show-register"}">${register ? "Đăng nhập" : "Đăng ký"}</button></div></section>`;
}

function renderHome() {
  nav.classList.remove("hidden");
  screen.innerHTML = `<div class="screen-heading"><div><h2>Dashboard</h2><p>Đang kết nối <span class="tag">${api.version}</span> · authenticated session held in memory</p></div><button class="button secondary" data-action="check-connection">Kiểm tra backend</button></div><div class="card-grid"><article class="card"><h3>Account</h3><div class="table-list">${profileMarkup(state.user || {})}</div></article><article class="card"><h3>API target</h3><p>Backend đang chọn: <strong>${api.version.toUpperCase()}</strong></p><p>Base URL: <code>${escapeHtml(api.baseUrl)}</code></p><p>Đổi version sẽ xóa token và yêu cầu đăng nhập lại.</p></article><article class="card"><h3>Session</h3><div class="stat">Active</div><p>JWT chỉ giữ trong bộ nhớ tab. Đóng hoặc tải lại trang sẽ đăng xuất.</p></article><article class="card"><h3>Quick actions</h3><div class="row"><button class="button secondary" data-route="profile">Mở profile</button><button class="button secondary" data-route="orders">Xem orders</button><button class="button secondary" data-route="admin">Thử admin API</button></div></article></div><article class="card" style="margin-top:14px"><h3>Local endpoint configuration</h3><p>Chỉ cấu hình URL backend trong lab do bạn quản lý. Thay URL sẽ đăng xuất phiên hiện tại.</p><form class="row" id="url-form"><div class="field" style="flex:1"><label for="base-url">Base URL · ${api.version}</label><input id="base-url" name="baseUrl" type="url" value="${escapeHtml(api.baseUrl)}" required></div><button class="button secondary" type="submit">Lưu URL</button></form></article>`;
  setActiveNav("home");
}

function renderProfile() {
  nav.classList.remove("hidden");
  screen.innerHTML = `<div class="screen-heading"><div><h2>Profile</h2><p>GET/PATCH /api/users/{user_id}</p></div><span class="tag">${api.version}</span></div><div class="card-grid"><article class="card"><h3>Profile fields</h3><div class="table-list">${profileMarkup(state.user || {})}</div></article><article class="card"><h3>Update email</h3><p>Role and admin flags are intentionally not editable here.</p><form class="form" id="profile-form"><div class="field"><label for="email">Email</label><input id="email" name="email" type="email" value="${escapeHtml(state.user?.email || "")}" required></div><button class="button primary" type="submit">Cập nhật</button></form><div id="profile-result"></div></article></div>`;
  setActiveNav("profile");
}

function renderOrders(result = null) {
  nav.classList.remove("hidden");
  const orderMarkup = result ? `<div class="notice success">Đã tải order <strong>${escapeHtml(result.id)}</strong></div><div class="table-list"><div class="list-row"><span>Order ID</span><span>${escapeHtml(result.id)}</span></div><div class="list-row"><span>Item</span><span>${escapeHtml(result.item)}</span></div><div class="list-row"><span>Total</span><span>$${escapeHtml(Number(result.total).toFixed(2))}</span></div></div>` : `<div class="empty">Nhập Order ID để tải dữ liệu.</div>`;
  screen.innerHTML = `<div class="screen-heading"><div><h2>Orders</h2><p>GET /api/orders/{order_id}</p></div><span class="tag">${api.version}</span></div><div class="card"><form class="row" id="order-form"><div class="field" style="flex:1"><label for="order-id">Order ID</label><input id="order-id" name="orderId" value="1001" inputmode="numeric" required></div><button class="button primary" type="submit">Tải đơn hàng</button></form><p class="hint">Fixture IDs: 1001, 1002 · access phụ thuộc owner authorization của backend.</p><div id="order-result">${orderMarkup}</div></div>`;
  setActiveNav("orders");
}

function renderAdmin(result = null, error = "") {
  nav.classList.remove("hidden");
  const content = error ? `<div class="notice error">${escapeHtml(error)}</div>` : result ? `<div class="table-list">${result.map((user) => `<div class="list-row"><span>${escapeHtml(user.username)} <small>#${escapeHtml(user.id)}</small></span><span class="tag">${escapeHtml(user.role || "user")}</span></div>`).join("")}</div>` : `<div class="empty">Gọi API để kiểm tra authorization thực tế. UI không suy đoán quyền.</div>`;
  screen.innerHTML = `<div class="screen-heading"><div><h2>Admin endpoint</h2><p>GET /api/admin/users</p></div><span class="tag">${api.version}</span></div><article class="card"><p>Yêu cầu quyền admin từ backend; frontend không tự nâng quyền.</p><button class="button primary" data-action="load-admin">Tải danh sách người dùng</button><div style="margin-top:16px">${content}</div></article>`;
  setActiveNav("admin");
}

function setActiveNav(route) {
  nav.querySelectorAll("[data-route]").forEach((button) => button.classList.toggle("active", button.dataset.route === route));
}

function restoreBackendUrl(version) {
  const savedUrl = localStorage.getItem(`mobile-lab-url-${version}`);
  if (!savedUrl) return;
  try { api.setBaseUrl(version, savedUrl); }
  catch { localStorage.removeItem(`mobile-lab-url-${version}`); }
}

function render() {
  if (!api.token) return renderAuth();
  if (state.route === "orders") return renderOrders();
  if (state.route === "profile") return renderProfile();
  if (state.route === "admin") return renderAdmin();
  renderHome();
}

function getSubjectId(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))).sub;
  } catch { return null; }
}

async function checkConnection() {
  connection.dataset.state = "checking";
  connection.textContent = "Đang kiểm tra…";
  try {
    const data = await api.health();
    connection.dataset.state = "online";
    connection.textContent = `Online · ${api.version}`;
    showToast(`Backend ${api.version} phản hồi: ${data.status}`);
    return true;
  } catch (error) {
    connection.dataset.state = "offline";
    connection.textContent = `Offline · ${api.version}`;
    showToast(error.message, "error");
    return false;
  }
}

async function loadCurrentProfile() {
  if (!state.userId) throw new ApiError("Backend JWT không chứa subject hợp lệ.");
  state.user = await api.profile(state.userId);
}

async function runAction(action) {
  if (state.busy) return;
  try {
    if (action === "check-connection") return await checkConnection();
    if (action === "logout") {
      api.logout(); state.user = null; state.userId = null; state.route = "home"; renderAuth(); showToast("Đã đăng xuất và xóa session."); return;
    }
    if (action === "show-register") return renderAuth("register");
    if (action === "show-login") return renderAuth("login");
    if (action === "load-admin") {
      setBusy(true);
      try { renderAdmin(await api.adminUsers()); }
      catch (error) { renderAdmin(null, error.message); }
      finally { setBusy(false); }
      return;
    }
  } catch (error) { showToast(error.message, "error"); }
}

versionSelect.value = localStorage.getItem("mobile-lab-version") === "v2" ? "v2" : "v1";
api.switchVersion(versionSelect.value);
restoreBackendUrl(api.version);
versionSelect.addEventListener("change", () => {
  api.logout(); state.user = null; state.userId = null; state.route = "home";
  api.switchVersion(versionSelect.value);
  restoreBackendUrl(api.version);
  localStorage.setItem("mobile-lab-version", api.version);
  connection.dataset.state = "unknown"; connection.textContent = "Chưa kiểm tra";
  renderAuth(); showToast(`Đã chuyển sang ${api.version}. Hãy đăng nhập lại.`);
});

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.route) { state.route = button.dataset.route; render(); return; }
  if (button.dataset.action) await runAction(button.dataset.action);
});

document.addEventListener("submit", async (event) => {
  const form = event.target;
  event.preventDefault();
  if (form.id === "auth-form") {
    const values = new FormData(form);
    const username = String(values.get("username") || "").trim();
    const password = String(values.get("password") || "");
    const mode = form.dataset.mode;
    if (!username || !password) return showToast("Nhập đầy đủ username và password.", "error");
    setBusy(true);
    try {
      if (mode === "register") {
        const created = await api.register(username, password);
        renderAuth("login", "");
        showToast(`Đã tạo tài khoản ${created.username} (ID ${created.id}). Hãy đăng nhập.`);
      } else {
        const result = await api.login(username, password);
        api.setToken(result.access_token);
        state.userId = getSubjectId(result.access_token);
        await loadCurrentProfile();
        state.route = "home"; render();
        connection.dataset.state = "online"; connection.textContent = `Authenticated · ${api.version}`;
        showToast("Đăng nhập thành công.");
      }
    } catch (error) { renderAuth(mode, error.message); }
    finally { setBusy(false); form.querySelector("input[type=password]")?.setAttribute("value", ""); }
    return;
  }
  if (form.id === "url-form") {
    try {
      const value = new FormData(form).get("baseUrl");
      api.setBaseUrl(api.version, String(value));
      localStorage.setItem(`mobile-lab-url-${api.version}`, api.baseUrl);
      api.logout(); state.user = null; state.userId = null; renderAuth();
      showToast("Đã lưu URL và xóa session. Đăng nhập lại để tiếp tục.");
    } catch (error) { showToast(error.message, "error"); }
    return;
  }
  if (form.id === "profile-form") {
    const email = String(new FormData(form).get("email") || "").trim();
    setBusy(true);
    try {
      state.user = await api.updateProfile(state.userId, { email });
      renderProfile(); document.querySelector("#profile-result").innerHTML = "<div class='notice success'>Profile đã được cập nhật.</div>";
      showToast("Cập nhật profile thành công.");
    } catch (error) { document.querySelector("#profile-result").innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`; }
    finally { setBusy(false); }
    return;
  }
  if (form.id === "order-form") {
    const orderId = String(new FormData(form).get("orderId") || "").trim();
    setBusy(true);
    try { renderOrders(await api.order(orderId)); }
    catch (error) { document.querySelector("#order-result").innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`; }
    finally { setBusy(false); }
  }
});

renderAuth();
