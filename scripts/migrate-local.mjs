// Menjalankan semua file di migrations/ ke database lokal. Jalankan saat `npm run dev` sedang hidup.
import { readdirSync, readFileSync } from "node:fs";
const base = process.env.DEV_URL ?? "http://127.0.0.1:8788";
const api = `${base}/cdn-cgi/local/explorer/api/d1/database`;
const run = async (id, sql) => {
	const r = await fetch(`${api}/${id}/raw`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sql }) });
	const j = await r.json();
	if (!j.success) throw new Error(JSON.stringify(j.errors));
	return j.result;
};
const dbs = (await (await fetch(api)).json()).result;
const id = dbs.find((d) => d.name === "DB")?.uuid;
if (!id) throw new Error("Database lokal tidak ditemukan. Pastikan `npm run dev` sedang jalan.");
await run(id, "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT NOT NULL DEFAULT (datetime('now')))");
const done = new Set((await run(id, "SELECT name FROM d1_migrations"))[0].results.rows.map((r) => r[0]));
for (const f of readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort()) {
	if (done.has(f)) continue;
	await run(id, readFileSync(`migrations/${f}`, "utf8"));
	await run(id, `INSERT INTO d1_migrations (name) VALUES ('${f.replace(/'/g, "")}')`);
	console.log("diterapkan:", f);
}
console.log("Database lokal siap.");
