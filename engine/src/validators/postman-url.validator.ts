import type { PostmanUrl } from "../types/collection.types.js";

// Kiểm tra hai lần: mẫu gốc và từng thành phần sau khi thay biến.
// Nếu có cấu trúc định tuyến, phải dựng lại được URL mà không dựa vào raw.
export function matchesRawUrl(
  url: PostmanUrl,
  resolve?: (text: string) => string,
): boolean {
  const { protocol, host, port, path, query, hash } = url;
  if ([protocol, host, port, path, query, hash].every(v => v === undefined)) {
    return true;
  }
  if (host === undefined) return false;

  const expand = resolve ?? ((text: string) => text);
  const hostname = expand(Array.isArray(host) ? host.join(".") : host);
  const scheme = protocol === undefined ? "" : expand(protocol);
  if (resolve && protocol !== undefined && !/^https?$/i.test(scheme)) return false;

  // Trong crAPI, host là {{url}} hoặc {{url_mail}}, có cả scheme sau khi thay.
  if (resolve && protocol === undefined) {
    if (!isStaticHttpUrl(hostname) || /[?#]/.test(hostname)) return false;
  } else {
    if (!hostname || /[\\/?#@\s]/.test(hostname)) return false;
    if (hostname.includes(":") && !/^\[[0-9a-f:]+\]$/i.test(hostname)) return false;
  }

  let built = scheme ? scheme + "://" + hostname : hostname;
  if (port !== undefined) {
    const number = expand(port);
    if (resolve && !/^\d+$/.test(number)) return false;
    built += ":" + number;
  }

  if (path) {
    const segments = Array.isArray(path) ? path : path.replace(/^\//, "").split("/");
    const values = segments.map(expand);
    if (values.some(segment => /[/?#]/.test(segment))) return false;
    if (values.length) built += "/" + values.join("/");
  }

  const pairs: string[] = [];
  for (const entry of query ?? []) {
    if (entry.disabled) continue;
    const key = expand(entry.key);
    const value = entry.value == null ? null : expand(entry.value);
    if (/[&=#]/.test(key) || /[&#]/.test(value ?? "")) return false;
    pairs.push(value === null ? key : key + "=" + value);
  }
  if (pairs.length) built += "?" + pairs.join("&");
  if (hash !== undefined) built += "#" + expand(hash);
  return expand(url.raw) === built;
}

// new URL() chuẩn hóa một số chuỗi trước khi Scope Validator thấy path.
// Từ chối biểu diễn mơ hồ và tham số :id chỉ xác định được lúc chạy.
export function isStaticHttpUrl(value: string): boolean {
  if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\\\u0000-\u001f\u007f]/.test(value)) {
    return false;
  }
  const route = value.split(/[?#]/, 1)[0];
  return !route.includes("%") && !/\/(?:\.{1,2}(?:\/|$)|:)/.test(route);
}
