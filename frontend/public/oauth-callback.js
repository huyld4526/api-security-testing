// The OAuth 2.0 server sends people back here. The code is passed on to the Portal's API,
// which exchanges it; the token itself never reaches the browser.
(async () => {
  const text = document.getElementById('text');
  const answer = new URLSearchParams(location.search);
  history.replaceState(null, '', location.pathname);
  let problem = answer.get('error') ? 'Máy chủ OAuth 2.0 đã từ chối đăng nhập.' : '';
  if (!problem) {
    try {
      const response = await fetch('/api/client/oauth/finish', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: answer.get('state') ?? '', code: answer.get('code') ?? '' }) });
      const result = await response.json();
      if (!result.ok) problem = result.problem ?? result.error ?? 'Đăng nhập không thành công.';
    } catch { problem = 'Không kết nối được máy chủ của Portal.'; }
  }
  new BroadcastChannel('n52-oauth').postMessage({ ok: !problem });
  text.textContent = problem || 'Đăng nhập thành công. Bạn có thể đóng cửa sổ này.';
  if (!problem) window.close();
})();
