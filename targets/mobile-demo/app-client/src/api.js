const DEFAULT_BASE_URLS = Object.freeze({
  v1: "http://127.0.0.1:8001",
  v2: "http://127.0.0.1:8002",
});

export class ApiError extends Error {
  constructor(message, status = 0, detail = "") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export class ApiClient {
  constructor({ fetchImpl = globalThis.fetch.bind(globalThis), timeoutMs = 10000, baseUrls = DEFAULT_BASE_URLS } = {}) {
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.baseUrls = { ...baseUrls };
    this.version = "v1";
    this.token = null; // Kept only in memory; never persisted or logged.
  }

  get baseUrl() {
    return this.baseUrls[this.version].replace(/\/+$/, "");
  }

  setBaseUrl(version, value) {
    if (!(version in this.baseUrls)) throw new Error("Unknown backend version");
    const parsed = new URL(value);
    if (!(["http:", "https:"].includes(parsed.protocol)) || parsed.username || parsed.password) {
      throw new Error("Base URL must be a valid HTTP(S) URL without embedded credentials");
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const octets = host.split(".").map(Number);
    const privateV4 = octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255) && (
      octets[0] === 10 || octets[0] === 127 ||
      (octets[0] === 192 && octets[1] === 168) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 169 && octets[1] === 254)
    );
    const localHost = ["localhost", "::1"].includes(host) || host.endsWith(".local") || privateV4 || /^f[cd][0-9a-f:]*$/i.test(host) || /^fe[89ab][0-9a-f:]*$/i.test(host);
    if (!localHost) throw new Error("Chỉ được cấu hình localhost hoặc địa chỉ mạng private của lab.");
    this.baseUrls[version] = parsed.origin;
  }

  switchVersion(version) {
    if (!(version in this.baseUrls)) throw new Error("Unknown backend version");
    if (this.version !== version) {
      this.logout();
      this.version = version;
    }
  }

  setToken(token) {
    this.token = token || null;
  }

  logout() {
    this.token = null;
  }

  async request(path, { method = "GET", body, auth = true } = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && this.token) headers.Authorization = `Bearer ${this.token}`;
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
      const text = await response.text();
      let data = null;
      if (text) {
        try { data = JSON.parse(text); }
        catch { throw new ApiError("Backend returned a non-JSON response", response.status); }
      }
      if (!response.ok) {
        const detail = typeof data?.detail === "string" ? data.detail : "";
        const messages = { 401: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.", 403: "Tài khoản không có quyền thực hiện thao tác.", 404: "Không tìm thấy dữ liệu hoặc endpoint." };
        throw new ApiError(messages[response.status] || `Backend trả về HTTP ${response.status}.`, response.status, detail);
      }
      return data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error.name === "AbortError") throw new ApiError("Kết nối backend hết thời gian chờ.");
      throw new ApiError("Không thể kết nối backend. Kiểm tra dịch vụ, URL và CORS.");
    } finally {
      clearTimeout(timeout);
    }
  }

  health() { return this.request("/health", { auth: false }); }
  login(username, password) { return this.request("/api/login", { method: "POST", body: { username, password }, auth: false }); }
  register(username, password) { return this.request("/api/register", { method: "POST", body: { username, password }, auth: false }); }
  profile(userId) { return this.request(`/api/users/${encodeURIComponent(userId)}`); }
  updateProfile(userId, patch) { return this.request(`/api/users/${encodeURIComponent(userId)}`, { method: "PATCH", body: patch }); }
  order(orderId) { return this.request(`/api/orders/${encodeURIComponent(orderId)}`); }
  adminUsers() { return this.request("/api/admin/users"); }
}

export { DEFAULT_BASE_URLS };
