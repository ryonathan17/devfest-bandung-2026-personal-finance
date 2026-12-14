import { existsSync, readFileSync } from "node:fs";
import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

// Email yang boleh masuk disimpan di .env (tidak ikut ke git). Contoh: lihat .env.example.
function fromDotEnv(key: string) {
	if (process.env[key]) return process.env[key]!;
	if (!existsSync(".env")) return "";
	const line = readFileSync(".env", "utf8").split("\n").find((l) => l.trim().startsWith(key + "="));
	return line ? line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "") : "";
}
const ALLOWED_EMAILS = fromDotEnv("ALLOWED_EMAILS");
const MAIL_FROM = fromDotEnv("MAIL_FROM") || "masuk@tabungan.ryoodesign.com"; // Email Sending harus aktif untuk domain ini

export default defineConfig(({ mode }) => {
	// Tanpa daftar email, tidak ada yang bisa masuk. Hentikan deploy daripada mengunci kalian berdua.
	if (mode === "production" && !ALLOWED_EMAILS) throw new Error("ALLOWED_EMAILS kosong. Salin .env.example jadi .env lalu isi email kalian.");
	return {
	worker: {
		name: "tabungan",
		compatibilityDate: "2026-11-23",
		entrypoint,
		assets: {
			notFoundHandling: "single-page-application",
			runWorkerFirst: ["/api/*"],
		},
		domains: ["tabungan.ryoodesign.com"],
		env: {
			DB: bindings.d1({ name: "tabungan-db" }),
			PHOTOS: bindings.r2({ name: "tabungan-photos" }),
			EMAIL: bindings.sendEmail(),
			ALLOWED_EMAILS: bindings.text(ALLOWED_EMAILS),
			MAIL_FROM: bindings.text(MAIL_FROM),
			// "1" hanya saat `cf dev`: kode masuk ditampilkan di layar, tidak dikirim lewat email.
			DEV_MODE: bindings.text(mode === "production" ? "0" : "1"),
		},
	},
	};
});
