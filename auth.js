/* auth.js — login pelo Supabase Auth (e-mail e senha), sem bibliotecas externas */
(function () {
  'use strict';
  const KEY = 'painel-session';
  const cfg = window.CONFIG || {};
  const url = (cfg.SUPABASE_URL || '').replace(/\/+$/, ''), key = cfg.SUPABASE_KEY || '';
  let session = null;
  try { session = JSON.parse(localStorage.getItem(KEY)); } catch (e) { session = null; }

  // recusa chave administrativa publicada por engano
  function secretKey() {
    if (/^sb_secret_/.test(key)) return true;
    try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch (e) { return false; }
  }
  class ApiError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
  async function call(path, body, { token, method = 'POST' } = {}) {
    const headers = { apikey: key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    let res;
    try { res = await fetch(url + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal }); }
    catch (e) { throw new ApiError('Sem conexão com o servidor.', 0); }
    finally { clearTimeout(timer); }
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch (e) { /* resposta não JSON */ }
    if (!res.ok) throw new ApiError((json && (json.error_description || json.msg || json.message)) || `Erro ${res.status} do servidor.`, res.status);
    return json;
  }
  const PT = { 'Invalid login credentials': 'E-mail ou senha incorretos.', 'Email not confirmed': 'Confirme o e-mail pelo link enviado antes de entrar.', 'Signups not allowed for this instance': 'Novos cadastros estão desativados.' };
  function store(s) {
    session = s && s.access_token ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: Date.now() + (s.expires_in || 3600) * 1000, user: { id: s.user.id, email: s.user.email } } : null;
    if (session) localStorage.setItem(KEY, JSON.stringify(session)); else localStorage.removeItem(KEY);
  }
  let refreshing = null;
  async function token(force) {
    if (!session) throw new ApiError('Faça login novamente.', 401);
    if (!force && Date.now() < session.expires_at - 60000) return session.access_token;
    // outra aba pode já ter renovado
    try { const other = JSON.parse(localStorage.getItem(KEY)); if (other && other.expires_at > session.expires_at) { session = other; return session.access_token; } } catch (e) { /* segue */ }
    refreshing = refreshing || call('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token })
      .then(store).catch(e => { if (e.status === 400 || e.status === 401) { store(null); throw new ApiError('Sessão expirada. Entre novamente.', 401); } throw e; })
      .finally(() => { refreshing = null; });
    await refreshing;
    return session.access_token;
  }
  const here = () => location.origin + location.pathname;
  window.Auth = {
    configured: () => !!(url && key), secretKey, url, key, call, token,
    user: () => session && session.user,
    async login(email, password) { try { store(await call('/auth/v1/token?grant_type=password', { email, password })); } catch (e) { throw new ApiError(PT[e.message] || e.message, e.status); } },
    async signup(email, password) {
      try { const r = await call('/auth/v1/signup?redirect_to=' + encodeURIComponent(here()), { email, password }); if (r.access_token) { store(r); return true; } return false; }
      catch (e) { throw new ApiError(PT[e.message] || e.message, e.status); }
    },
    recover: email => call('/auth/v1/recover?redirect_to=' + encodeURIComponent(here()), { email }),
    updatePassword: (accessToken, password) => call('/auth/v1/user', { password }, { token: accessToken, method: 'PUT' }),
    async logout() { try { if (session) await call('/auth/v1/logout?scope=local', null, { token: session.access_token }); } catch (e) { /* offline: encerra só aqui */ } store(null); }
  };
})();
