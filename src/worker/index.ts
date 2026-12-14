import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { parseQuick } from "../shared/parse";

type Vars = { userId: number };
type Ctx = Context<{ Bindings: Env; Variables: Vars }>;
const app = new Hono<{ Bindings: Env; Variables: Vars }>().basePath("/api");

const SESSION_DAYS = 30;
const OTP_TTL = 600; // detik
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_WAIT = 60;
const MAX_PHOTO = 3 * 1024 * 1024;
const MAX_THUMB = 400 * 1024;
const IMAGE_TYPES = ["image/webp", "image/jpeg", "image/png"];

// ---------- util ----------
const now = () => Math.floor(Date.now() / 1000);
const bad = (message: string, status: 400 | 401 | 403 | 404 | 409 | 413 | 429 = 400): never => {
	throw new HTTPException(status, { message });
};
async function sha256(s: string) {
	const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken() {
	const a = crypto.getRandomValues(new Uint8Array(32));
	return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomCode() {
	const a = new Uint32Array(1);
	let n = 0;
	do {
		crypto.getRandomValues(a);
		n = a[0]!;
	} while (n >= 4294000000); // buang sisa supaya tidak bias
	return String(n % 1000000).padStart(6, "0");
}
const isDev = (c: Ctx) => c.env.DEV_MODE === "1" && ["localhost", "127.0.0.1"].includes(new URL(c.req.url).hostname);
const allowed = (env: Env) =>
	env.ALLOWED_EMAILS.split(",")
		.map((e) => e.trim().toLowerCase())
		.filter(Boolean);

// validasi input
type Body = Record<string, unknown>;
async function body(c: Ctx): Promise<Body> {
	const b = await c.req.json().catch(() => null);
	if (!b || typeof b !== "object" || Array.isArray(b)) bad("Body harus JSON");
	return b as Body;
}
function str(v: unknown, name: string, max = 120, optional = false): string {
	if ((v === undefined || v === null || v === "") && optional) return "";
	if (typeof v !== "string" || !v.trim()) bad(`${name} wajib diisi`);
	const s = (v as string).trim();
	if (s.length > max) bad(`${name} terlalu panjang`);
	return s;
}
function int(v: unknown, name: string, min = 0, max = 100_000_000_000): number {
	if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) bad(`${name} tidak valid`);
	return v as number;
}
function optInt(v: unknown, name: string): number | null {
	return v === undefined || v === null ? null : int(v, name, 1);
}
function oneOf<T extends string>(v: unknown, name: string, opts: readonly T[]): T {
	if (typeof v !== "string" || !opts.includes(v as T)) bad(`${name} tidak valid`);
	return v as T;
}
function date(v: unknown, name = "Tanggal"): string {
	if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) bad(`${name} tidak valid`);
	return v as string;
}
function month(v: unknown, name = "Bulan"): string {
	if (typeof v !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) bad(`${name} tidak valid`);
	return v as string;
}
function link(v: unknown): string | null {
	if (v === undefined || v === null || v === "") return null;
	let s = str(v, "Link", 500);
	if (!/^https?:\/\//i.test(s)) s = "https://" + s;
	try {
		const u = new URL(s);
		if (u.protocol !== "https:" && u.protocol !== "http:") bad("Link tidak valid");
		return u.toString();
	} catch {
		return bad("Link tidak valid");
	}
}
const idParam = (c: Ctx, name = "id") => {
	const n = Number(c.req.param(name));
	if (!Number.isInteger(n) || n < 1) bad("ID tidak valid", 404);
	return n;
};

// ---------- error & keamanan ----------
app.onError((err, c) => {
	if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
	console.error(JSON.stringify({ level: "error", path: c.req.path, message: String(err), stack: (err as Error).stack }));
	return c.json({ error: "Ada masalah di server. Coba lagi." }, 500);
});

// Tolak permintaan tulis dari origin lain (lapisan kedua setelah SameSite cookie).
app.use("*", async (c, next) => {
	if (!["GET", "HEAD"].includes(c.req.method)) {
		const origin = c.req.header("Origin");
		if (origin && new URL(origin).host !== new URL(c.req.url).host) bad("Origin ditolak", 403);
	}
	await next();
	c.header("Cache-Control", c.res.headers.get("Cache-Control") ?? "no-store");
});

// ---------- auth ----------
app.post("/auth/request", async (c) => {
	const email = str((await body(c)).email, "Email", 200).toLowerCase();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad("Format email tidak valid");
	// Jawaban selalu sama supaya tidak bisa menebak email mana yang terdaftar.
	const ok = { ok: true, wait: OTP_RESEND_WAIT };
	if (!allowed(c.env).includes(email)) return c.json(ok);
	const prev = await c.env.DB.prepare("SELECT last_sent_at FROM otp_codes WHERE email = ?").bind(email).first<{ last_sent_at: number }>();
	if (prev && now() - prev.last_sent_at < OTP_RESEND_WAIT) bad("Tunggu sebentar sebelum minta kode lagi", 429);
	const code = randomCode();
	await c.env.DB.prepare(
		"INSERT INTO otp_codes (email, code_hash, expires_at, attempts, last_sent_at) VALUES (?1, ?2, ?3, 0, ?4) ON CONFLICT(email) DO UPDATE SET code_hash = ?2, expires_at = ?3, attempts = 0, last_sent_at = ?4",
	)
		.bind(email, await sha256(`${email}:${code}`), now() + OTP_TTL, now())
		.run();
	if (isDev(c)) return c.json({ ...ok, devCode: code });
	try {
		await c.env.EMAIL.send({
			to: email,
			from: { email: c.env.MAIL_FROM, name: "Tabungan" },
			subject: `Kode masuk Tabungan: ${code}`,
			text: `Kode masuk kamu: ${code}\n\nBerlaku 10 menit. Kalau kamu tidak merasa minta kode ini, abaikan saja email ini.`,
			html: `<p>Kode masuk kamu:</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>Berlaku 10 menit. Kalau kamu tidak merasa minta kode ini, abaikan saja email ini.</p>`,
		});
	} catch (e) {
		console.error(JSON.stringify({ level: "error", event: "email_send_failed", code: (e as { code?: string }).code, message: String(e) }));
		bad("Kode gagal dikirim. Coba lagi sebentar lagi.", 409);
	}
	return c.json(ok);
});

app.post("/auth/verify", async (c) => {
	const b = await body(c);
	const email = str(b.email, "Email", 200).toLowerCase();
	const code = str(b.code, "Kode", 6);
	const fail = () => bad("Kode salah atau sudah kedaluwarsa", 401);
	if (!allowed(c.env).includes(email)) fail();
	// Naikkan hitungan percobaan dulu, baru cek, supaya tebakan paralel tetap terhitung.
	const row = await c.env.DB.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE email = ? RETURNING code_hash, expires_at, attempts")
		.bind(email)
		.first<{ code_hash: string; expires_at: number; attempts: number }>();
	if (!row || row.expires_at < now() || row.attempts > OTP_MAX_ATTEMPTS) fail();
	if (row!.code_hash !== (await sha256(`${email}:${code}`))) fail();
	await c.env.DB.prepare("DELETE FROM otp_codes WHERE email = ?").bind(email).run();
	let user = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: number }>();
	if (!user) {
		const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
		const name = email.split("@")[0]!.slice(0, 20);
		user = await c.env.DB.prepare("INSERT INTO users (email, name, color) VALUES (?, ?, ?) RETURNING id")
			.bind(email, name.charAt(0).toUpperCase() + name.slice(1), count!.n === 0 ? "ink" : "accent")
			.first<{ id: number }>();
	}
	const token = randomToken();
	const exp = now() + SESSION_DAYS * 86400;
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now()),
		c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), user!.id, exp),
	]);
	setCookie(c, "sid", token, { httpOnly: true, secure: !isDev(c), sameSite: "Lax", path: "/", maxAge: SESSION_DAYS * 86400 });
	return c.json({ ok: true });
});

app.post("/auth/logout", async (c) => {
	const token = getCookie(c, "sid");
	if (token) await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
	deleteCookie(c, "sid", { path: "/" });
	return c.json({ ok: true });
});

// Semua rute di bawah ini wajib login.
app.use("*", async (c, next) => {
	if (c.req.path.startsWith("/api/auth/")) return next();
	if (c.req.path === "/api/quick") {
		// Dipanggil dari Siri / Shortcuts: pakai token pribadi, bukan cookie.
		const h = c.req.header("Authorization") ?? "";
		const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
		const t = tok ? await c.env.DB.prepare("UPDATE api_tokens SET last_used_at = ? WHERE token_hash = ? RETURNING user_id").bind(now(), await sha256(tok)).first<{ user_id: number }>() : null;
		if (!t) return c.json({ ok: false, pesan: "Token tidak valid. Buat token baru di Pengaturan, Catat cepat." }, 401);
		c.set("userId", t.user_id);
		return next();
	}
	const token = getCookie(c, "sid");
	if (!token) bad("Belum masuk", 401);
	const s = await c.env.DB.prepare("SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?")
		.bind(await sha256(token!), now())
		.first<{ user_id: number }>();
	if (!s) bad("Sesi habis, masuk lagi", 401);
	c.set("userId", s!.user_id);
	await next();
});

// ---------- query bersama ----------
const WALLET_SQL = `SELECT w.id, w.name, w.kind, w.owner_id, w.emoji, w.in_total, w.is_wedding, w.initial_balance,
  w.initial_balance
  + COALESCE((SELECT SUM(CASE t.type WHEN 'income' THEN t.amount ELSE -t.amount END) FROM transactions t WHERE t.wallet_id = w.id), 0)
  + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.to_wallet_id = w.id AND t.type = 'transfer'), 0) AS balance
  FROM wallets w WHERE w.archived = 0 ORDER BY w.is_wedding, w.id`;
const TX_SQL = `SELECT t.id, t.type, t.amount, t.title, t.date, t.note, t.source, t.category_id, t.wallet_id, t.to_wallet_id, t.user_id, t.vendor_id, t.vendor_pay_kind, t.method,
  c.name AS category, c.emoji AS emoji, w.name AS wallet, w2.name AS to_wallet, u.name AS user
  FROM transactions t LEFT JOIN categories c ON c.id = t.category_id JOIN wallets w ON w.id = t.wallet_id
  LEFT JOIN wallets w2 ON w2.id = t.to_wallet_id JOIN users u ON u.id = t.user_id`;

async function exists(db: D1Database, table: "wallets" | "categories" | "vendors" | "goals" | "vendor_categories" | "refs" | "transactions", id: number) {
	return !!(await db.prepare(`SELECT 1 AS x FROM ${table} WHERE id = ?`).bind(id).first());
}

// Catat otomatis transaksi berulang yang sudah jatuh tempo bulan ini (dipanggil saat app dibuka).
async function postDueRecurring(c: Ctx, today: string) {
	const ym = today.slice(0, 7);
	const day = Number(today.slice(8, 10));
	const lastDay = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
	const due = await c.env.DB.prepare(
		`SELECT r.* FROM recurring r WHERE r.active = 1 AND r.auto = 1 AND MIN(r.day, ?1) <= ?2
     AND printf('%s-%02d', ?3, MIN(r.day, ?1)) >= r.start_date
     AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.recurring_id = r.id AND t.recurring_month = ?3)`,
	)
		.bind(lastDay, day, ym)
		.all<{ id: number; type: string; title: string; amount: number; day: number; wallet_id: number; to_wallet_id: number | null; category_id: number | null; user_id: number }>();
	if (!due.results.length) return;
	await c.env.DB.batch(
		due.results.map((r) =>
			c.env.DB.prepare(
				`INSERT OR IGNORE INTO transactions (type, amount, title, category_id, wallet_id, to_wallet_id, date, source, user_id, recurring_id, recurring_month)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'berulang', ?, ?, ?)`,
			).bind(r.type, r.amount, r.title, r.category_id, r.wallet_id, r.to_wallet_id, `${ym}-${String(Math.min(r.day, lastDay)).padStart(2, "0")}`, r.user_id, r.id, ym),
		),
	);
}

async function weddingSummary(db: D1Database, today: string) {
	const [settings, cats, paid, saved] = await Promise.all([
		db.prepare("SELECT key, value FROM settings WHERE key IN ('wedding_enabled','wedding_date')").all<{ key: string; value: string }>(),
		db
			.prepare(
				`SELECT vc.id, vc.name, vc.emoji, vc.budget,
        (SELECT COUNT(*) FROM vendors v WHERE v.category_id = vc.id) AS vendor_count,
        (SELECT v.name FROM vendors v WHERE v.category_id = vc.id AND v.status = 'deal' LIMIT 1) AS deal_name,
        (SELECT v.price FROM vendors v WHERE v.category_id = vc.id AND v.status = 'deal' LIMIT 1) AS deal_price,
        COALESCE((SELECT SUM(t.amount) FROM transactions t JOIN vendors v ON v.id = t.vendor_id WHERE v.category_id = vc.id), 0) AS paid
        FROM vendor_categories vc ORDER BY vc.sort, vc.id`,
			)
			.all<{ id: number; name: string; emoji: string; budget: number; vendor_count: number; deal_name: string | null; deal_price: number | null; paid: number }>(),
		db.prepare("SELECT COALESCE(SUM(amount), 0) AS n FROM transactions WHERE vendor_id IS NOT NULL").first<{ n: number }>(),
		db.prepare(`SELECT COALESCE(SUM(balance), 0) AS n FROM (${WALLET_SQL}) WHERE is_wedding = 1`).first<{ n: number }>(),
	]);
	const s = Object.fromEntries(settings.results.map((r) => [r.key, r.value]));
	const total = cats.results.reduce((a, r) => a + r.budget, 0);
	const short = Math.max(0, total - paid!.n - saved!.n);
	let days: number | null = null;
	let months = 0;
	if (s.wedding_date) {
		days = Math.round((Date.parse(s.wedding_date) - Date.parse(today)) / 86400000);
		const [y, m] = [Number(s.wedding_date.slice(0, 4)), Number(s.wedding_date.slice(5, 7))];
		months = Math.max(0, (y - Number(today.slice(0, 4))) * 12 + (m - Number(today.slice(5, 7))) - 1);
	}
	return {
		enabled: s.wedding_enabled === "1",
		date: s.wedding_date ?? null,
		days,
		months,
		total,
		paid: paid!.n,
		saved: saved!.n,
		short,
		perMonth: months > 0 ? Math.ceil(short / months / 50000) * 50000 : short,
		categories: cats.results,
	};
}

// ---------- bootstrap ----------
app.get("/bootstrap", async (c) => {
	const today = date(c.req.query("today"), "today");
	await postDueRecurring(c, today);
	const db = c.env.DB;
	const [users, wallets, categories, wedding] = await Promise.all([
		db.prepare("SELECT id, name, color, onboarded, email FROM users ORDER BY id").all<{ id: number; name: string; color: string; onboarded: number; email: string }>(),
		db.prepare(WALLET_SQL).all(),
		db.prepare("SELECT id, name, emoji, kind, budget FROM categories ORDER BY kind, sort, id").all(),
		weddingSummary(db, today),
	]);
	const me = c.get("userId");
	return c.json({
		me,
		// Email orang lain disamarkan; email sendiri ditampilkan utuh.
		users: users.results.map((u) => ({ ...u, email: u.id === me ? u.email : u.email.replace(/^(.).*(@.*)$/, "$1•••$2") })),
		wallets: wallets.results,
		categories: categories.results,
		wedding,
	});
});

app.put("/me", async (c) => {
	const b = await body(c);
	await c.env.DB.prepare("UPDATE users SET name = ?, color = ?, onboarded = 1 WHERE id = ?")
		.bind(str(b.name, "Nama", 20), oneOf(b.color, "Warna", ["ink", "accent", "warning", "expense"] as const), c.get("userId"))
		.run();
	return c.json({ ok: true });
});

// ---------- ringkasan ----------
app.get("/summary", async (c) => {
	const ym = month(c.req.query("month"));
	const db = c.env.DB;
	const like = `${ym}-%`;
	const [tot, cats, users, flow] = await Promise.all([
		db
			.prepare("SELECT COALESCE(SUM(CASE type WHEN 'income' THEN amount END), 0) AS income, COALESCE(SUM(CASE type WHEN 'expense' THEN amount END), 0) AS expense FROM transactions WHERE date LIKE ?")
			.bind(like)
			.first<{ income: number; expense: number }>(),
		db
			.prepare(
				`SELECT c.id, c.name, c.emoji, c.budget, COALESCE(SUM(t.amount), 0) AS spent FROM categories c
        LEFT JOIN transactions t ON t.category_id = c.id AND t.type = 'expense' AND t.date LIKE ?
        WHERE c.kind = 'expense' GROUP BY c.id ORDER BY c.sort, c.id`,
			)
			.bind(like)
			.all(),
		db.prepare("SELECT u.id, u.name, u.color, COALESCE(SUM(t.amount), 0) AS spent FROM users u LEFT JOIN transactions t ON t.user_id = u.id AND t.type = 'expense' AND t.date LIKE ? GROUP BY u.id ORDER BY u.id").bind(like).all(),
		db
			.prepare(
				`SELECT substr(date, 1, 7) AS month, COALESCE(SUM(CASE type WHEN 'income' THEN amount END), 0) AS income, COALESCE(SUM(CASE type WHEN 'expense' THEN amount END), 0) AS expense
        FROM transactions WHERE date >= date(?1, '-5 months') AND date < date(?1, '+1 month') GROUP BY 1 ORDER BY 1`,
			)
			.bind(`${ym}-01`)
			.all(),
	]);
	return c.json({ month: ym, income: tot!.income, expense: tot!.expense, categories: cats.results, users: users.results, cashflow: flow.results });
});

// ---------- transaksi ----------
app.get("/transactions", async (c) => {
	const q = c.req.query();
	const where: string[] = [];
	const args: (string | number)[] = [];
	if (q.month) (where.push("t.date LIKE ?"), args.push(`${month(q.month)}-%`));
	if (q.q) (where.push("t.title LIKE ? ESCAPE '\\'"), args.push(`%${q.q.slice(0, 60).replace(/[\\%_]/g, "\\$&")}%`));
	for (const [key, col] of [["user", "t.user_id"], ["category", "t.category_id"], ["vendor", "t.vendor_id"]] as const) {
		if (q[key]) (where.push(`${col} = ?`), args.push(int(Number(q[key]), key, 1)));
	}
	if (q.method === "qris") where.push("t.method = 'qris'");
	if (q.wallet) {
		const w = int(Number(q.wallet), "wallet", 1);
		where.push("(t.wallet_id = ? OR t.to_wallet_id = ?)");
		args.push(w, w);
	}
	const rows = await c.env.DB.prepare(`${TX_SQL} ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY t.date DESC, t.id DESC LIMIT 300`)
		.bind(...args)
		.all();
	return c.json(rows.results);
});

app.get("/transactions/:id", async (c) => {
	const id = idParam(c);
	const row = await c.env.DB.prepare(`${TX_SQL} WHERE t.id = ?`).bind(id).first();
	if (!row) bad("Transaksi tidak ditemukan", 404);
	const photos = await c.env.DB.prepare("SELECT id, bytes FROM photos WHERE owner_type = 'transaction' AND owner_id = ?").bind(id).all();
	return c.json({ ...row, photos: photos.results });
});

async function readTx(c: Ctx) {
	const b = await body(c);
	const type = oneOf(b.type, "Jenis", ["expense", "income", "transfer"] as const);
	const tx = {
		type,
		amount: int(b.amount, "Nominal", 1),
		title: str(b.title, "Judul", 80),
		category_id: type === "transfer" ? null : optInt(b.category_id, "Kategori"),
		wallet_id: int(b.wallet_id, "Dompet", 1),
		to_wallet_id: type === "transfer" ? int(b.to_wallet_id, "Dompet tujuan", 1) : null,
		date: date(b.date),
		note: str(b.note, "Catatan", 300, true) || null,
		source: oneOf(b.source ?? "manual", "Sumber", ["manual", "cepat", "suara", "geser"] as const),
		vendor_id: type === "expense" ? optInt(b.vendor_id, "Vendor") : null,
		vendor_pay_kind: type === "expense" && b.vendor_id ? oneOf(b.vendor_pay_kind, "Jenis bayar", ["dp", "termin", "pelunasan"] as const) : null,
		method: type === "expense" && b.method === "qris" ? "qris" : null,
	};
	const db = c.env.DB;
	if (!(await exists(db, "wallets", tx.wallet_id))) bad("Dompet tidak ditemukan");
	if (tx.to_wallet_id !== null) {
		if (tx.to_wallet_id === tx.wallet_id) bad("Dompet asal dan tujuan harus beda");
		if (!(await exists(db, "wallets", tx.to_wallet_id))) bad("Dompet tujuan tidak ditemukan");
	}
	if (tx.category_id !== null && !(await exists(db, "categories", tx.category_id))) bad("Kategori tidak ditemukan");
	if (tx.vendor_id !== null && !(await exists(db, "vendors", tx.vendor_id))) bad("Vendor tidak ditemukan");
	return tx;
}

app.post("/transactions", async (c) => {
	const t = await readTx(c);
	const r = await c.env.DB.prepare(
		`INSERT INTO transactions (type, amount, title, category_id, wallet_id, to_wallet_id, date, note, source, user_id, vendor_id, vendor_pay_kind, method)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
	)
		.bind(t.type, t.amount, t.title, t.category_id, t.wallet_id, t.to_wallet_id, t.date, t.note, t.source, c.get("userId"), t.vendor_id, t.vendor_pay_kind, t.method)
		.first<{ id: number }>();
	return c.json({ id: r!.id }, 201);
});

app.put("/transactions/:id", async (c) => {
	const id = idParam(c);
	const t = await readTx(c);
	const r = await c.env.DB.prepare(
		"UPDATE transactions SET type = ?, amount = ?, title = ?, category_id = ?, wallet_id = ?, to_wallet_id = ?, date = ?, note = ?, vendor_id = ?, vendor_pay_kind = ?, method = ? WHERE id = ?",
	)
		.bind(t.type, t.amount, t.title, t.category_id, t.wallet_id, t.to_wallet_id, t.date, t.note, t.vendor_id, t.vendor_pay_kind, t.method, id)
		.run();
	if (!r.meta.changes) bad("Transaksi tidak ditemukan", 404);
	return c.json({ ok: true });
});

app.delete("/transactions/:id", async (c) => {
	const id = idParam(c);
	await deletePhotos(c, "transaction", id);
	const r = await c.env.DB.prepare("DELETE FROM transactions WHERE id = ?").bind(id).run();
	if (!r.meta.changes) bad("Transaksi tidak ditemukan", 404);
	return c.json({ ok: true });
});

// ---------- dompet & kategori ----------
async function readWallet(c: Ctx, b: Body) {
	const owner = b.owner_id === null || b.owner_id === undefined ? null : int(b.owner_id, "Pemilik", 1);
	if (owner !== null && !(await c.env.DB.prepare("SELECT 1 AS x FROM users WHERE id = ?").bind(owner).first())) bad("Pemilik tidak ditemukan");
	return {
		name: str(b.name, "Nama", 30),
		kind: oneOf(b.kind, "Jenis", ["rekening", "ewallet", "tunai", "tabungan"] as const),
		owner,
		emoji: str(b.emoji, "Emoji", 8),
		initial: int(b.initial_balance, "Saldo", -100_000_000_000),
		in_total: b.in_total === false ? 0 : 1,
		is_wedding: b.is_wedding === true ? 1 : 0,
	};
}
app.post("/wallets", async (c) => {
	const w = await readWallet(c, await body(c));
	const r = await c.env.DB.prepare("INSERT INTO wallets (name, kind, owner_id, emoji, initial_balance, in_total, is_wedding) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
		.bind(w.name, w.kind, w.owner, w.emoji, w.initial, w.in_total, w.is_wedding)
		.first<{ id: number }>();
	return c.json({ id: r!.id }, 201);
});
app.put("/wallets/:id", async (c) => {
	const id = idParam(c);
	const b = await body(c);
	if (b.archived === true) {
		await c.env.DB.prepare("UPDATE wallets SET archived = 1 WHERE id = ?").bind(id).run();
		return c.json({ ok: true });
	}
	// Saldo yang diisi di form adalah saldo sekarang; simpan selisihnya ke saldo awal.
	const cur = await c.env.DB.prepare(`SELECT balance, initial_balance FROM (${WALLET_SQL}) WHERE id = ?`)
		.bind(id)
		.first<{ balance: number; initial_balance: number }>();
	if (!cur) bad("Dompet tidak ditemukan", 404);
	const w = await readWallet(c, b);
	await c.env.DB.prepare("UPDATE wallets SET name = ?, kind = ?, owner_id = ?, emoji = ?, initial_balance = ?, in_total = ?, is_wedding = ? WHERE id = ?")
		.bind(w.name, w.kind, w.owner, w.emoji, cur!.initial_balance + (w.initial - cur!.balance), w.in_total, w.is_wedding, id)
		.run();
	return c.json({ ok: true });
});
app.post("/categories", async (c) => {
	const b = await body(c);
	const r = await c.env.DB.prepare("INSERT INTO categories (name, emoji, kind, sort) VALUES (?, ?, ?, 99) ON CONFLICT DO NOTHING RETURNING id")
		.bind(str(b.name, "Nama", 24), str(b.emoji, "Emoji", 8), oneOf(b.kind, "Jenis", ["expense", "income"] as const))
		.first<{ id: number }>();
	if (!r) bad("Kategori itu sudah ada", 409);
	return c.json({ id: r!.id }, 201);
});
app.put("/budgets", async (c) => {
	const b = await body(c);
	if (!Array.isArray(b.items) || b.items.length > 100) bad("Data budget tidak valid");
	const stmts = (b.items as Body[]).map((it) =>
		c.env.DB.prepare("UPDATE categories SET budget = ? WHERE id = ? AND kind = 'expense'").bind(it.budget === null ? null : int(it.budget, "Budget"), int(it.id, "Kategori", 1)),
	);
	if (stmts.length) await c.env.DB.batch(stmts);
	return c.json({ ok: true });
});

// ---------- goals ----------
app.get("/goals", async (c) => {
	const rows = await c.env.DB.prepare(
		"SELECT g.id, g.name, g.emoji, g.target, g.target_date, COALESCE((SELECT SUM(amount) FROM goal_contribs gc WHERE gc.goal_id = g.id), 0) AS saved FROM goals g ORDER BY g.target_date, g.id",
	).all();
	return c.json(rows.results);
});
app.get("/goals/:id", async (c) => {
	const id = idParam(c);
	const g = await c.env.DB.prepare("SELECT g.id, g.name, g.emoji, g.target, g.target_date, COALESCE((SELECT SUM(amount) FROM goal_contribs gc WHERE gc.goal_id = g.id), 0) AS saved FROM goals g WHERE g.id = ?")
		.bind(id)
		.first();
	if (!g) bad("Goal tidak ditemukan", 404);
	const contribs = await c.env.DB.prepare("SELECT gc.id, gc.amount, gc.date, gc.note, u.name AS user FROM goal_contribs gc JOIN users u ON u.id = gc.user_id WHERE gc.goal_id = ? ORDER BY gc.date DESC, gc.id DESC LIMIT 100")
		.bind(id)
		.all();
	return c.json({ ...g, contribs: contribs.results });
});
app.post("/goals", async (c) => {
	const b = await body(c);
	const r = await c.env.DB.prepare("INSERT INTO goals (name, emoji, target, target_date) VALUES (?, ?, ?, ?) RETURNING id")
		.bind(str(b.name, "Nama", 30), str(b.emoji, "Emoji", 8), int(b.target, "Target", 1), month(b.target_date, "Tanggal target"))
		.first<{ id: number }>();
	return c.json({ id: r!.id }, 201);
});
app.post("/goals/:id/contribs", async (c) => {
	const id = idParam(c);
	const b = await body(c);
	if (!(await exists(c.env.DB, "goals", id))) bad("Goal tidak ditemukan", 404);
	await c.env.DB.prepare("INSERT INTO goal_contribs (goal_id, amount, date, note, user_id) VALUES (?, ?, ?, ?, ?)")
		.bind(id, int(b.amount, "Nominal", 1), date(b.date), str(b.note, "Catatan", 80, true) || null, c.get("userId"))
		.run();
	return c.json({ ok: true }, 201);
});
app.delete("/goals/:id", async (c) => {
	await c.env.DB.prepare("DELETE FROM goals WHERE id = ?").bind(idParam(c)).run();
	return c.json({ ok: true });
});

// ---------- berulang ----------
app.get("/recurring", async (c) => {
	const rows = await c.env.DB.prepare(
		"SELECT r.id, r.type, r.title, r.emoji, r.amount, r.day, r.auto, r.wallet_id, r.to_wallet_id, w.name AS wallet, w2.name AS to_wallet FROM recurring r JOIN wallets w ON w.id = r.wallet_id LEFT JOIN wallets w2 ON w2.id = r.to_wallet_id WHERE r.active = 1 ORDER BY r.type, r.day",
	).all();
	return c.json(rows.results);
});
app.post("/recurring", async (c) => {
	const b = await body(c);
	const type = oneOf(b.type, "Jenis", ["expense", "income", "transfer"] as const);
	const wallet = int(b.wallet_id, "Dompet", 1);
	const to = type === "transfer" ? int(b.to_wallet_id, "Dompet tujuan", 1) : null;
	if (!(await exists(c.env.DB, "wallets", wallet)) || (to !== null && (to === wallet || !(await exists(c.env.DB, "wallets", to))))) bad("Dompet tidak valid");
	const cat = type === "transfer" ? null : optInt(b.category_id, "Kategori");
	if (cat !== null && !(await exists(c.env.DB, "categories", cat))) bad("Kategori tidak ditemukan");
	const r = await c.env.DB.prepare("INSERT INTO recurring (type, title, emoji, amount, day, wallet_id, to_wallet_id, category_id, auto, start_date, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
		.bind(type, str(b.title, "Nama", 40), str(b.emoji, "Emoji", 8), int(b.amount, "Nominal", 1), int(b.day, "Tanggal", 1, 31), wallet, to, cat, b.auto === true ? 1 : 0, date(b.start_date, "Tanggal mulai"), c.get("userId"))
		.first<{ id: number }>();
	return c.json({ id: r!.id }, 201);
});
app.delete("/recurring/:id", async (c) => {
	await c.env.DB.prepare("UPDATE recurring SET active = 0 WHERE id = ?").bind(idParam(c)).run();
	return c.json({ ok: true });
});

// ---------- nikah ----------
app.get("/wedding", async (c) => {
	const today = date(c.req.query("today"), "today");
	const db = c.env.DB;
	const [summary, upcoming, recurringSave] = await Promise.all([
		weddingSummary(db, today),
		db
			.prepare(
				`SELECT v.id, v.name, vc.emoji, vc.name AS category, v.price - COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.vendor_id = v.id), 0) AS remaining
        FROM vendors v JOIN vendor_categories vc ON vc.id = v.category_id WHERE v.status = 'deal' ORDER BY remaining DESC LIMIT 5`,
			)
			.all<{ remaining: number }>(),
		db.prepare("SELECT COALESCE(SUM(r.amount), 0) AS n FROM recurring r JOIN wallets w ON w.id = r.to_wallet_id WHERE r.active = 1 AND r.type = 'transfer' AND w.is_wedding = 1").first<{ n: number }>(),
	]);
	return c.json({ ...summary, upcoming: upcoming.results.filter((u) => u.remaining > 0), monthlySaving: recurringSave!.n });
});
app.put("/wedding", async (c) => {
	const b = await body(c);
	const stmts = [c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('wedding_enabled', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(b.enabled === false ? "0" : "1")];
	if (b.date) stmts.push(c.env.DB.prepare("INSERT INTO settings (key, value) VALUES ('wedding_date', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(date(b.date)));
	if (Array.isArray(b.budgets)) {
		if (b.budgets.length > 50) bad("Data budget tidak valid");
		for (const it of b.budgets as Body[]) stmts.push(c.env.DB.prepare("UPDATE vendor_categories SET budget = ? WHERE id = ?").bind(int(it.budget, "Budget"), int(it.id, "Kategori", 1)));
	}
	await c.env.DB.batch(stmts);
	return c.json({ ok: true });
});

const VENDOR_SQL = `SELECT v.id, v.category_id, v.name, v.price, v.package, v.link, v.status, vc.name AS category, vc.emoji, vc.budget,
  COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.vendor_id = v.id), 0) AS paid,
  (SELECT group_concat(vl.user_id) FROM vendor_likes vl WHERE vl.vendor_id = v.id) AS likes,
  (SELECT group_concat(id) FROM (SELECT p.id FROM photos p WHERE p.owner_type = 'vendor' AND p.owner_id = v.id ORDER BY p.id LIMIT 12)) AS photos,
  (SELECT vn.body FROM vendor_notes vn WHERE vn.vendor_id = v.id ORDER BY vn.id DESC LIMIT 1) AS last_note
  FROM vendors v JOIN vendor_categories vc ON vc.id = v.category_id`;
const splitIds = (s: unknown) => (typeof s === "string" && s ? s.split(",").map(Number) : []);
const vendorOut = (v: Record<string, unknown>) => ({ ...v, likes: splitIds(v.likes), photos: splitIds(v.photos) });

app.get("/vendors", async (c) => {
	const cat = int(Number(c.req.query("category")), "Kategori", 1);
	const rows = await c.env.DB.prepare(`${VENDOR_SQL} WHERE v.category_id = ? ORDER BY (v.status = 'deal') DESC, v.id`).bind(cat).all();
	return c.json(rows.results.map(vendorOut));
});
app.get("/vendors/:id", async (c) => {
	const id = idParam(c);
	const v = await c.env.DB.prepare(`${VENDOR_SQL} WHERE v.id = ?`).bind(id).first();
	if (!v) bad("Vendor tidak ditemukan", 404);
	const [links, notes, payments] = await Promise.all([
		c.env.DB.prepare("SELECT id, label, url FROM vendor_links WHERE vendor_id = ? ORDER BY id").bind(id).all(),
		c.env.DB.prepare("SELECT vn.id, vn.body, vn.user_id FROM vendor_notes vn WHERE vn.vendor_id = ? ORDER BY vn.id").bind(id).all(),
		c.env.DB.prepare("SELECT t.id, t.amount, t.date, t.vendor_pay_kind AS kind FROM transactions t WHERE t.vendor_id = ? ORDER BY t.date, t.id").bind(id).all(),
	]);
	return c.json({ ...vendorOut(v!), links: links.results, notes: notes.results, payments: payments.results });
});
async function readVendor(c: Ctx) {
	const b = await body(c);
	const v = {
		category_id: int(b.category_id, "Kategori", 1),
		name: str(b.name, "Nama vendor", 60),
		price: int(b.price, "Harga"),
		package: str(b.package, "Isi paket", 160, true) || null,
		link: link(b.link),
		status: oneOf(b.status ?? "kandidat", "Status", ["kandidat", "survey", "deal"] as const),
	};
	if (!(await exists(c.env.DB, "vendor_categories", v.category_id))) bad("Kategori tidak ditemukan");
	return v;
}
// Satu kategori hanya boleh punya satu vendor berstatus deal.
const undealOthers = (db: D1Database, cat: number, keep: number) => db.prepare("UPDATE vendors SET status = 'survey' WHERE category_id = ? AND status = 'deal' AND id <> ?").bind(cat, keep);
app.post("/vendors", async (c) => {
	const v = await readVendor(c);
	const r = await c.env.DB.prepare("INSERT INTO vendors (category_id, name, price, package, link, status, user_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
		.bind(v.category_id, v.name, v.price, v.package, v.link, v.status, c.get("userId"))
		.first<{ id: number }>();
	if (v.status === "deal") await undealOthers(c.env.DB, v.category_id, r!.id).run();
	return c.json({ id: r!.id }, 201);
});
app.put("/vendors/:id", async (c) => {
	const id = idParam(c);
	const v = await readVendor(c);
	const stmts = [c.env.DB.prepare("UPDATE vendors SET category_id = ?, name = ?, price = ?, package = ?, link = ?, status = ? WHERE id = ?").bind(v.category_id, v.name, v.price, v.package, v.link, v.status, id)];
	if (v.status === "deal") stmts.push(undealOthers(c.env.DB, v.category_id, id));
	const [r] = await c.env.DB.batch(stmts);
	if (!r!.meta.changes) bad("Vendor tidak ditemukan", 404);
	return c.json({ ok: true });
});
app.delete("/vendors/:id", async (c) => {
	const id = idParam(c);
	await deletePhotos(c, "vendor", id);
	await c.env.DB.prepare("DELETE FROM vendors WHERE id = ?").bind(id).run();
	return c.json({ ok: true });
});
app.post("/vendors/:id/like", async (c) => {
	const id = idParam(c);
	if (!(await exists(c.env.DB, "vendors", id))) bad("Vendor tidak ditemukan", 404);
	const me = c.get("userId");
	const del = await c.env.DB.prepare("DELETE FROM vendor_likes WHERE vendor_id = ? AND user_id = ?").bind(id, me).run();
	if (!del.meta.changes) await c.env.DB.prepare("INSERT INTO vendor_likes (vendor_id, user_id) VALUES (?, ?)").bind(id, me).run();
	return c.json({ liked: !del.meta.changes });
});
app.post("/vendors/:id/notes", async (c) => {
	const id = idParam(c);
	if (!(await exists(c.env.DB, "vendors", id))) bad("Vendor tidak ditemukan", 404);
	await c.env.DB.prepare("INSERT INTO vendor_notes (vendor_id, user_id, body) VALUES (?, ?, ?)").bind(id, c.get("userId"), str((await body(c)).body, "Catatan", 300)).run();
	return c.json({ ok: true }, 201);
});

app.post("/vendors/:id/links", async (c) => {
	const id = idParam(c);
	const b = await body(c);
	if (!(await exists(c.env.DB, "vendors", id))) bad("Vendor tidak ditemukan", 404);
	const url = link(b.url);
	if (!url) bad("Link wajib diisi");
	const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM vendor_links WHERE vendor_id = ?").bind(id).first<{ n: number }>();
	if (n!.n >= 10) bad("Maksimal 10 link tambahan per vendor");
	await c.env.DB.prepare("INSERT INTO vendor_links (vendor_id, label, url, user_id) VALUES (?, ?, ?, ?)").bind(id, str(b.label, "Nama link", 40, true) || null, url, c.get("userId")).run();
	return c.json({ ok: true }, 201);
});
app.delete("/vendor-links/:id", async (c) => {
	await c.env.DB.prepare("DELETE FROM vendor_links WHERE id = ?").bind(idParam(c)).run();
	return c.json({ ok: true });
});

// ---------- catat lewat Siri / Shortcuts ----------
app.get("/token", async (c) => {
	const t = await c.env.DB.prepare("SELECT last_used_at FROM api_tokens WHERE user_id = ?").bind(c.get("userId")).first<{ last_used_at: number | null }>();
	return c.json({ exists: !!t, last_used_at: t?.last_used_at ?? null });
});
app.post("/token", async (c) => {
	const token = randomToken();
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM api_tokens WHERE user_id = ?").bind(c.get("userId")),
		c.env.DB.prepare("INSERT INTO api_tokens (token_hash, user_id, created_at) VALUES (?, ?, ?)").bind(await sha256(token), c.get("userId"), now()),
	]);
	return c.json({ token }, 201); // hanya ditampilkan sekali; yang disimpan cuma hash-nya
});
app.delete("/token", async (c) => {
	await c.env.DB.prepare("DELETE FROM api_tokens WHERE user_id = ?").bind(c.get("userId")).run();
	return c.json({ ok: true });
});
app.post("/quick", async (c) => {
	const b = await body(c);
	const text = str(b.text, "Teks", 200);
	const kind = b.type === "income" ? "income" : "expense";
	const [wallets, cats] = await Promise.all([
		c.env.DB.prepare("SELECT id, name, is_wedding FROM wallets WHERE archived = 0 ORDER BY id").all<{ id: number; name: string; is_wedding: number }>(),
		c.env.DB.prepare("SELECT id, name, kind FROM categories").all<{ id: number; name: string; kind: string }>(),
	]);
	const p = parseQuick(text, wallets.results, cats.results, kind);
	if (!p.amount) return c.json({ ok: false, pesan: "Nominalnya tidak terbaca. Coba sebut seperti: kopi 25 ribu." }, 400);
	const wallet = wallets.results.find((w) => w.id === p.wallet_id) ?? wallets.results.find((w) => !w.is_wedding) ?? wallets.results[0];
	if (!wallet) return c.json({ ok: false, pesan: "Belum ada dompet. Buat dulu di app." }, 400);
	const title = (p.title || (kind === "income" ? "Pemasukan" : "Pengeluaran")).slice(0, 80);
	const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // WIB
	await c.env.DB.prepare("INSERT INTO transactions (type, amount, title, category_id, wallet_id, date, source, user_id, method) VALUES (?, ?, ?, ?, ?, ?, 'suara', ?, ?)")
		.bind(kind, p.amount, title, p.category_id, wallet.id, today, c.get("userId"), kind === "expense" && p.qris ? "qris" : null)
		.run();
	return c.json({ ok: true, pesan: `Tercatat: ${title} Rp ${new Intl.NumberFormat("id-ID").format(p.amount)} ${kind === "income" ? "ke" : "dari"} ${wallet.name}` }, 201);
});

// ---------- inspirasi ----------
app.get("/refs", async (c) => {
	const rows = await c.env.DB.prepare(
		"SELECT r.id, r.title, r.category, r.link, r.user_id, (SELECT p.id FROM photos p WHERE p.owner_type = 'ref' AND p.owner_id = r.id ORDER BY p.id LIMIT 1) AS photo FROM refs r ORDER BY r.id DESC LIMIT 300",
	).all();
	return c.json(rows.results);
});
app.post("/refs", async (c) => {
	const b = await body(c);
	const r = await c.env.DB.prepare("INSERT INTO refs (title, category, link, user_id) VALUES (?, ?, ?, ?) RETURNING id")
		.bind(str(b.title, "Judul", 60), str(b.category, "Kategori", 24), link(b.link), c.get("userId"))
		.first<{ id: number }>();
	return c.json({ id: r!.id }, 201);
});
app.delete("/refs/:id", async (c) => {
	const id = idParam(c);
	await deletePhotos(c, "ref", id);
	await c.env.DB.prepare("DELETE FROM refs WHERE id = ?").bind(id).run();
	return c.json({ ok: true });
});

// ---------- foto (R2) ----------
type OwnerType = "vendor" | "ref" | "transaction";
const OWNER_TABLE = { vendor: "vendors", ref: "refs", transaction: "transactions" } as const;
async function deletePhotos(c: Ctx, type: OwnerType, ownerId: number) {
	const rows = await c.env.DB.prepare("SELECT r2_key, thumb_key FROM photos WHERE owner_type = ? AND owner_id = ?").bind(type, ownerId).all<{ r2_key: string; thumb_key: string | null }>();
	const keys = rows.results.flatMap((r) => (r.thumb_key ? [r.r2_key, r.thumb_key] : [r.r2_key]));
	if (keys.length) await c.env.PHOTOS.delete(keys);
	await c.env.DB.prepare("DELETE FROM photos WHERE owner_type = ? AND owner_id = ?").bind(type, ownerId).run();
}
app.post("/photos", async (c) => {
	const form = await c.req.formData().catch(() => bad("Form tidak valid"));
	const file = form.get("file");
	const thumb = form.get("thumb");
	const type = oneOf(form.get("owner_type"), "Pemilik", ["vendor", "ref", "transaction"] as const);
	const ownerId = int(Number(form.get("owner_id")), "Pemilik", 1);
	if (!(file instanceof File) || !IMAGE_TYPES.includes(file.type)) bad("File harus gambar WebP, JPEG, atau PNG");
	const f = file as File;
	if (f.size > MAX_PHOTO) bad("Foto terlalu besar (maksimal 3 MB)", 413);
	const t = thumb instanceof File && IMAGE_TYPES.includes(thumb.type) && thumb.size <= MAX_THUMB ? thumb : null;
	if (!(await exists(c.env.DB, OWNER_TABLE[type], ownerId))) bad("Data pemilik foto tidak ditemukan", 404);
	const count = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE owner_type = ? AND owner_id = ?").bind(type, ownerId).first<{ n: number }>();
	if (count!.n >= 30) bad("Maksimal 30 foto per item");
	const base = `${type}/${ownerId}/${crypto.randomUUID()}`;
	const ext = f.type.split("/")[1];
	await c.env.PHOTOS.put(`${base}.${ext}`, f.stream(), { httpMetadata: { contentType: f.type } });
	if (t) await c.env.PHOTOS.put(`${base}.thumb`, t.stream(), { httpMetadata: { contentType: t.type } });
	const r = await c.env.DB.prepare("INSERT INTO photos (r2_key, thumb_key, owner_type, owner_id, bytes, user_id) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
		.bind(`${base}.${ext}`, t ? `${base}.thumb` : null, type, ownerId, f.size, c.get("userId"))
		.first<{ id: number }>();
	return c.json({ id: r!.id }, 201);
});
app.get("/photos/:id", async (c) => {
	const p = await c.env.DB.prepare("SELECT r2_key, thumb_key FROM photos WHERE id = ?").bind(idParam(c)).first<{ r2_key: string; thumb_key: string | null }>();
	if (!p) bad("Foto tidak ditemukan", 404);
	const obj = await c.env.PHOTOS.get(c.req.query("thumb") && p!.thumb_key ? p!.thumb_key : p!.r2_key);
	if (!obj) bad("Foto tidak ditemukan", 404);
	return new Response(obj!.body, {
		headers: { "Content-Type": obj!.httpMetadata?.contentType ?? "image/webp", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" },
	});
});
app.delete("/photos/:id", async (c) => {
	const id = idParam(c);
	const p = await c.env.DB.prepare("DELETE FROM photos WHERE id = ? RETURNING r2_key, thumb_key").bind(id).first<{ r2_key: string; thumb_key: string | null }>();
	if (p) await c.env.PHOTOS.delete(p.thumb_key ? [p.r2_key, p.thumb_key] : [p.r2_key]);
	return c.json({ ok: true });
});

// ---------- ekspor ----------
app.get("/export.csv", async (c) => {
	const rows = await c.env.DB.prepare(`${TX_SQL} ORDER BY t.date, t.id LIMIT 20000`).all<Record<string, string | number | null>>();
	// Awali sel yang mirip rumus dengan tanda kutip supaya aman dibuka di Excel/Sheets.
	const cell = (v: string | number | null) => {
		let s = v === null ? "" : String(v);
		if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = "'" + s;
		return `"${s.replace(/"/g, '""')}"`;
	};
	const head = ["tanggal", "jenis", "judul", "kategori", "dompet", "ke_dompet", "nominal", "dicatat_oleh", "catatan"];
	const lines = rows.results.map((r) => [r.date, r.type, r.title, r.category, r.wallet, r.to_wallet, r.amount, r.user, r.note].map((v) => cell(v ?? null)).join(","));
	return new Response("﻿" + [head.join(","), ...lines].join("\n"), {
		headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="tabungan.csv"' },
	});
});

app.all("*", () => bad("Tidak ditemukan", 404));

export default app satisfies ExportedHandler<Env>;
