let token = null; // access token lives in memory only; the refresh token is an httpOnly cookie

const raw = (path, opt = {}) =>
  fetch("/api/v1" + path, {
    credentials: "include", ...opt,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...opt.headers },
  });

export async function refresh() {
  const r = await raw("/auth/refresh", { method: "POST" });
  if (!r.ok) { token = null; return null; }
  const b = await r.json(); token = b.access_token; return b.user;
}

export async function api(path, opt) {
  let r = await raw(path, opt);
  if (r.status === 401 && !path.startsWith("/auth/") && (await refresh())) r = await raw(path, opt);
  if (!r.ok) { const b = await r.json().catch(() => ({})); throw new Error(typeof b.detail === "string" ? b.detail : "Request failed"); }
  return r.status === 204 ? null : r.json();
}

export async function authenticate(mode, email, password) {
  const b = await api("/auth/" + mode, { method: "POST", body: JSON.stringify({ email, password }) });
  token = b.access_token; return b.user;
}
export const logout = async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); token = null; };
