// Login dashboard: password PBKDF2 + cookie sesi bertanda tangan HMAC (tanpa library luar)

const ITERATIONS = 100_000; // batas maksimum PBKDF2 di Workers
const SESSION_DAYS = 7;
const COOKIE = "she_session";
const MAX_FAILED = 10; // per email per 15 menit

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (s) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => atob(s.replace(/-/g, "+").replace(/_/g, "/"));

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITERATIONS))}`;
}

async function verifyPassword(password, stored) {
  const [scheme, iter, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2") return false;
  const got = new Uint8Array(await pbkdf2(password, unb64(salt), Number(iter)));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)))));
}

async function makeSession(env, user) {
  const payload = b64url(JSON.stringify({ uid: user.id, pv: user.password_version, exp: Date.now() + SESSION_DAYS * 864e5 }));
  return `${payload}.${await hmac(env.SESSION_SECRET, payload)}`;
}

function sessionCookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

const publicUser = (u) => ({ id: u.id, email: u.email, nama: u.nama, role: u.role, askep_npk: u.askep_npk ?? null, must_change: !!u.must_change });

// Mengembalikan user aktif dari cookie sesi, atau null
export async function currentUser(request, env) {
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET belum diatur");
  const raw = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return null;
  const [payload, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!payload || !sig || sig !== (await hmac(env.SESSION_SECRET, payload))) return null;
  let data;
  try {
    data = JSON.parse(unb64url(payload));
  } catch {
    return null;
  }
  if (!data.exp || data.exp < Date.now()) return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ? AND active = 1").bind(data.uid).first();
  if (!user || user.password_version !== data.pv) return null;
  return user;
}

// Penjaga untuk endpoint yang butuh login. opts.role = 'admin' untuk khusus admin.
export async function requireUser(request, env, opts = {}) {
  // Tolak permintaan lintas situs yang mengubah data (lapisan tambahan selain SameSite=Lax)
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin) return { error: json({ error: "Origin tidak valid" }, 403) };
  }
  const user = await currentUser(request, env);
  if (!user) return { error: json({ error: "Silakan login" }, 401) };
  if (user.must_change && !opts.allowMustChange) return { error: json({ error: "Ganti password dulu", must_change: true }, 403) };
  if (opts.role && user.role !== opts.role) return { error: json({ error: "Khusus admin" }, 403) };
  return { user };
}

const validPassword = (p) => typeof p === "string" && p.length >= 8;

async function login(request, env) {
  const { email = "", password = "" } = await request.json();
  const mail = String(email).trim().toLowerCase();

  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM login_attempts WHERE email = ? AND at > datetime('now', '-15 minutes')")
    .bind(mail)
    .first();
  if (n >= MAX_FAILED) return json({ error: "Terlalu banyak percobaan. Coba lagi 15 menit lagi." }, 429);

  const user = await env.DB.prepare("SELECT * FROM users WHERE email = ? AND active = 1").bind(mail).first();
  if (!user || !(await verifyPassword(String(password), user.password_hash))) {
    await env.DB.prepare("INSERT INTO login_attempts (email) VALUES (?)").bind(mail).run();
    return json({ error: "Email atau kata sandi salah." }, 401);
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE email = ? OR at < datetime('now', '-1 day')").bind(mail),
    env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id),
  ]);
  return json({ user: publicUser(user) }, 200, { "set-cookie": sessionCookie(await makeSession(env, user), SESSION_DAYS * 86400) });
}

async function changePassword(request, env, user) {
  const { current = "", password = "" } = await request.json();
  if (!(await verifyPassword(String(current), user.password_hash))) return json({ error: "Password lama salah." }, 400);
  if (!validPassword(password)) return json({ error: "Password baru minimal 8 karakter." }, 400);
  if (password === current) return json({ error: "Password baru harus berbeda." }, 400);
  const updated = { ...user, password_version: user.password_version + 1, must_change: 0 };
  await env.DB.prepare("UPDATE users SET password_hash = ?, password_version = ?, must_change = 0 WHERE id = ?")
    .bind(await hashPassword(password), updated.password_version, user.id)
    .run();
  return json({ user: publicUser(updated) }, 200, { "set-cookie": sessionCookie(await makeSession(env, updated), SESSION_DAYS * 86400) });
}

// ---- Kelola user (admin) ----
async function listUsers(env) {
  const { results } = await env.DB.prepare(
    "SELECT id, email, nama, role, askep_npk, must_change, active, created_at, last_login_at FROM users ORDER BY role, nama"
  ).all();
  return json(results);
}

async function createUser(request, env) {
  const { email = "", nama = "", role = "officer", password = "" } = await request.json();
  const mail = String(email).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return json({ error: "Email tidak valid." }, 400);
  if (!String(nama).trim()) return json({ error: "Nama wajib diisi." }, 400);
  if (!["admin", "officer"].includes(role)) return json({ error: "Peran tidak valid." }, 400);
  if (!validPassword(password)) return json({ error: "Password awal minimal 8 karakter." }, 400);
  const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(mail).first();
  if (exists) return json({ error: "Email sudah terdaftar." }, 409);
  await env.DB.prepare("INSERT INTO users (email, nama, role, password_hash, must_change) VALUES (?, ?, ?, ?, 1)")
    .bind(mail, String(nama).trim(), role, await hashPassword(password))
    .run();
  return json({ ok: true }, 201);
}

async function updateUser(request, env, admin, id) {
  const body = await request.json();
  const target = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!target) return json({ error: "User tidak ditemukan." }, 404);
  if (target.id === admin.id && (body.active === false || (body.role && body.role !== "admin"))) {
    return json({ error: "Tidak bisa menonaktifkan atau menurunkan akun sendiri." }, 400);
  }
  const stmts = [];
  if (typeof body.active === "boolean") {
    stmts.push(env.DB.prepare("UPDATE users SET active = ? WHERE id = ?").bind(body.active ? 1 : 0, id));
  }
  if (body.role && ["admin", "officer"].includes(body.role)) {
    stmts.push(env.DB.prepare("UPDATE users SET role = ? WHERE id = ?").bind(body.role, id));
  }
  if (body.password !== undefined) {
    if (!validPassword(body.password)) return json({ error: "Password minimal 8 karakter." }, 400);
    stmts.push(
      env.DB.prepare("UPDATE users SET password_hash = ?, must_change = 1, password_version = password_version + 1 WHERE id = ?")
        .bind(await hashPassword(body.password), id)
    );
  }
  if (!stmts.length) return json({ error: "Tidak ada perubahan." }, 400);
  await env.DB.batch(stmts);
  return json({ ok: true });
}

// Router /api/auth/* dan /api/users*. Mengembalikan Response atau null jika path bukan miliknya.
export async function handleAuth(request, env, pathname) {
  const method = request.method;

  if (pathname === "/api/auth/login" && method === "POST") return login(request, env);
  if (pathname === "/api/auth/logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
  }
  if (pathname === "/api/auth/me" && method === "GET") {
    const user = await currentUser(request, env);
    return user ? json({ user: publicUser(user) }) : json({ error: "Silakan login" }, 401);
  }
  if (pathname === "/api/auth/password" && method === "POST") {
    const { user, error } = await requireUser(request, env, { allowMustChange: true });
    return error ?? changePassword(request, env, user);
  }

  if (pathname === "/api/users" || pathname.startsWith("/api/users/")) {
    const { user, error } = await requireUser(request, env, { role: "admin" });
    if (error) return error;
    if (pathname === "/api/users" && method === "GET") return listUsers(env);
    if (pathname === "/api/users" && method === "POST") return createUser(request, env);
    const id = Number(pathname.split("/")[3]);
    if (id && method === "PATCH") return updateUser(request, env, user, id);
    return json({ error: "Not found" }, 404);
  }
  return null;
}
