
import crypto from "node:crypto";

const C = "pin_studio_session", S = "pin_studio_state";
const app = () => (process.env.APP_URL || "").replace(/\/$/, "");

export const redirectUri = () => `${app()}/api/oauth/callback`;

function key() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw Error("SESSION_SECRET must be at least 32 characters");
  return crypto.createHash("sha256").update(s).digest();
}

function seal(v) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const b = Buffer.concat([c.update(JSON.stringify(v)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), b]).toString("base64url");
}

function unseal(v) {
  try {
    const b = Buffer.from(v, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
  } catch {
    return null;
  }
}

function cookie(req, n) {
  return Object.fromEntries(
    (req.headers.cookie || "").split(";").map(x => {
      const i = x.indexOf("=");
      return i < 0 ? ["", ""] : [x.slice(0, i).trim(), x.slice(i + 1).trim()];
    })
  )[n] || "";
}

function set(res, n, v, age) {
  const c = `${n}=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
  const p = res.getHeader("Set-Cookie");
  res.setHeader("Set-Cookie", p ? [...(Array.isArray(p) ? p : [p]), c] : [c]);
}

export const setState = (r, v) => set(r, S, v, 600);
export const clearState = r => set(r, S, "", 0);
export const state = req => cookie(req, S);
export const session = req => unseal(cookie(req, C));

export const setSession = (r, v) => set(r, C, seal(v), 5184000);
export const clearSession = r => set(r, C, "", 0);

export function json(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

export async function api(path, token, opts = {}) {
  const r = await fetch("https://api.pinterest.com/v5" + path, {
    ...opts,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(opts.headers || {})
    }
  });

  const t = await r.text();
  let d = {};
  try {
    d = t ? JSON.parse(t) : {};
  } catch {
    d = { message: t };
  }

  if (!r.ok) {
    const e = Error(d.message || `Pinterest API ${r.status}`);
    e.status = r.status;
    throw e;
  }

  return d;
}

export async function fresh(req, res) {
  let s = session(req);
  if (!s?.access_token) return null;
  if (s.expires_at > Date.now() + 120000) return s;
  if (!s.refresh_token) return s;

  const basic = Buffer.from(
    `${process.env.PINTEREST_APP_ID}:${process.env.PINTEREST_APP_SECRET}`
  ).toString("base64");

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: s.refresh_token
  });

  const r = await fetch("https://api.pinterest.com/v5/oauth/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body
  });

  const d = await r.json();
  if (!r.ok) throw Error(d.message || "Token refresh failed");

  s = {
    ...s,
    ...d,
    expires_at: Date.now() + (d.expires_in || 2592000) * 1000
  };

  setSession(res, s);
  return s;
}

export const baseUrl = app;
