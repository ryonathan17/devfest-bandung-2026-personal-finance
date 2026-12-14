import { useEffect, useRef, useState, useSyncExternalStore } from "react";

// ---------- tipe data ----------
export type User = { id: number; name: string; color: string; onboarded: number; email: string };
export type Wallet = { id: number; name: string; kind: string; owner_id: number | null; emoji: string; in_total: number; is_wedding: number; balance: number };
export type Category = { id: number; name: string; emoji: string; kind: "expense" | "income"; budget: number | null };
export type VendorCat = { id: number; name: string; emoji: string; budget: number; vendor_count: number; deal_name: string | null; deal_price: number | null; paid: number };
export type Wedding = { enabled: boolean; date: string | null; days: number | null; months: number; total: number; paid: number; saved: number; short: number; perMonth: number; categories: VendorCat[]; upcoming?: { id: number; name: string; emoji: string; category: string; remaining: number }[]; monthlySaving?: number };
export type Boot = { me: number; users: User[]; wallets: Wallet[]; categories: Category[]; wedding: Wedding };
export type Tx = { id: number; type: "expense" | "income" | "transfer"; amount: number; title: string; date: string; note: string | null; source: string; category_id: number | null; wallet_id: number; to_wallet_id: number | null; user_id: number; vendor_id: number | null; vendor_pay_kind: string | null; method: string | null; category: string | null; emoji: string | null; wallet: string; to_wallet: string | null; user: string; photos?: { id: number; bytes: number }[] };
export type Summary = { month: string; income: number; expense: number; categories: (Category & { spent: number })[]; users: { id: number; name: string; color: string; spent: number }[]; cashflow: { month: string; income: number; expense: number }[] };
export type Goal = { id: number; name: string; emoji: string; target: number; target_date: string; saved: number; contribs?: { id: number; amount: number; date: string; note: string | null; user: string }[] };
export type Recurring = { id: number; type: Tx["type"]; title: string; emoji: string; amount: number; day: number; auto: number; wallet_id: number; wallet: string; to_wallet: string | null };
export type Vendor = { id: number; category_id: number; name: string; price: number; package: string | null; link: string | null; status: "kandidat" | "survey" | "deal"; category: string; emoji: string; budget: number; paid: number; likes: number[]; photos: number[]; last_note: string | null; notes?: { id: number; body: string; user_id: number }[]; links?: { id: number; label: string | null; url: string }[]; payments?: { id: number; amount: number; date: string; kind: string }[] };
export type Ref = { id: number; title: string; category: string; link: string | null; user_id: number; photo: number | null };

// ---------- store kecil (auth, toast, cache query) ----------
type State = { auth: "loading" | "in" | "out"; toast: { text: string; undo?: () => void } | null; v: number };
let state: State = { auth: "loading", toast: null, v: 0 };
const subs = new Set<() => void>();
const emit = (patch: Partial<State>) => {
	state = { ...state, ...patch };
	subs.forEach((f) => f());
};
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useStore = () => useSyncExternalStore(subscribe, () => state);
export const setAuth = (auth: State["auth"]) => emit({ auth });
let toastTimer = 0;
export function toast(text: string, undo?: () => void) {
	emit({ toast: { text, undo } });
	clearTimeout(toastTimer);
	toastTimer = window.setTimeout(() => emit({ toast: null }), undo ? 6000 : 3000);
}
export const hideToast = () => emit({ toast: null });

export class ApiError extends Error {
	constructor(message: string, public status: number) {
		super(message);
	}
}
export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
	let res: Response;
	try {
		res = await fetch("/api" + path, {
			method: opts.method ?? (opts.body || opts.form ? "POST" : "GET"),
			headers: opts.body ? { "Content-Type": "application/json" } : undefined,
			body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
			credentials: "same-origin",
		});
	} catch {
		throw new ApiError("Tidak ada koneksi. Cek internet kamu.", 0);
	}
	const data = (await res.json().catch(() => ({}))) as { error?: string };
	if (res.status === 401 && !path.startsWith("/auth/")) setAuth("out");
	if (!res.ok) throw new ApiError(data.error ?? "Ada masalah. Coba lagi.", res.status);
	return data as T;
}

const cache = new Map<string, { data?: unknown; error?: string; at: number; pending?: Promise<void> }>();
function load(url: string) {
	const e = cache.get(url) ?? { at: 0 };
	if (e.pending) return;
	e.pending = api(url)
		.then((data) => void Object.assign(e, { data, error: undefined, at: Date.now() }))
		.catch((err: Error) => void Object.assign(e, { error: err.message, at: Date.now() }))
		.finally(() => {
			e.pending = undefined;
			emit({ v: state.v + 1 });
		});
	cache.set(url, e);
}
/** Ambil data GET dengan cache. Data lama tetap tampil selama data baru dimuat. */
export function useQuery<T>(url: string | null): { data?: T; error?: string; loading: boolean } {
	useStore();
	const e = url ? cache.get(url) : undefined;
	useEffect(() => {
		if (url && (!cache.get(url) || cache.get(url)!.at === 0)) load(url);
	}, [url, e?.at]);
	return { data: e?.data as T | undefined, error: e?.error, loading: !!url && !e?.data && !e?.error };
}
/** Tandai semua cache usang lalu muat ulang yang sedang dipakai. */
export function refresh() {
	for (const e of cache.values()) e.at = 0;
	emit({ v: state.v + 1 });
}

// ---------- router ----------
const navSubs = new Set<() => void>();
const onNav = () => navSubs.forEach((f) => f());
let depth = 0; // berapa langkah navigasi di dalam app, supaya "kembali" tidak keluar dari app
window.addEventListener("popstate", () => {
	depth = Math.max(0, depth - 1);
	onNav();
});
export function go(path: string, replace = false) {
	if (replace) history.replaceState(null, "", path);
	else (history.pushState(null, "", path), depth++);
	window.scrollTo(0, 0);
	onNav();
}
export const back = (fallback = "/") => (depth > 0 ? history.back() : go(fallback, true));
export function usePath() {
	return useSyncExternalStore(
		(f) => (navSubs.add(f), () => void navSubs.delete(f)),
		() => location.pathname + location.search,
	);
}
export function match(pattern: string, path: string): Record<string, string> | null {
	const a = pattern.split("/"), b = path.split("?")[0]!.split("/");
	if (a.length !== b.length) return null;
	const out: Record<string, string> = {};
	for (let i = 0; i < a.length; i++) {
		if (a[i]!.startsWith(":")) out[a[i]!.slice(1)] = decodeURIComponent(b[i]!);
		else if (a[i] !== b[i]) return null;
	}
	return out;
}
export const query = (path: string) => new URLSearchParams(path.split("?")[1] ?? "");

// ---------- format ----------
const nf = new Intl.NumberFormat("id-ID");
export const num = (n: number) => nf.format(Math.abs(Math.round(n)));
export const rp = (n: number) => (n < 0 ? "−" : "") + "Rp " + num(n);
export const signed = (t: Pick<Tx, "type" | "amount">) => (t.type === "income" ? "+" : t.type === "expense" ? "−" : "") + "Rp " + num(t.amount);
export function short(n: number) {
	const a = Math.abs(n);
	if (a >= 1e6) return (a / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " jt";
	if (a >= 1e3) return Math.round(a / 1e3) + " rb";
	return String(a);
}
const pad = (n: number) => String(n).padStart(2, "0");
export const today = () => {
	const d = new Date();
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const thisMonth = () => today().slice(0, 7);
export const addMonths = (ym: string, n: number) => {
	const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const parse = (s: string) => new Date(s.length === 7 ? s + "-01T00:00:00" : s + "T00:00:00");
export const fmtDate = (s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) => new Intl.DateTimeFormat("id-ID", opts).format(parse(s));
export const fmtMonth = (ym: string, long = true) => new Intl.DateTimeFormat("id-ID", { month: long ? "long" : "short", year: "numeric" }).format(parse(ym));
export const monthShort = (ym: string) => new Intl.DateTimeFormat("id-ID", { month: "short" }).format(parse(ym));
export function dayLabel(s: string) {
	const diff = Math.round((parse(today()).getTime() - parse(s).getTime()) / 86400000);
	return (diff === 0 ? "Hari ini · " : diff === 1 ? "Kemarin · " : "") + fmtDate(s);
}
export const monthsUntil = (ym: string) => Math.max(1, (Number(ym.slice(0, 4)) - new Date().getFullYear()) * 12 + Number(ym.slice(5, 7)) - (new Date().getMonth() + 1));
export const roundUp = (n: number, step = 50000) => Math.ceil(n / step) * step;

export { parseQuick, parseReceipt } from "../shared/parse";

// ---------- kompres foto ke WebP di HP ----------
async function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
	const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", quality));
	if (blob && blob.type === "image/webp") return blob;
	// Safari tidak bisa membuat WebP dari canvas (diam-diam mengembalikan PNG), jadi pakai encoder WASM.
	try {
		const { encode } = await import("@jsquash/webp");
		const data = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
		return new Blob([await encode(data, { quality: quality * 100 })], { type: "image/webp" });
	} catch {
		return await new Promise<Blob>((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("Gagal memproses foto"))), "image/jpeg", quality));
	}
}
async function resize(img: ImageBitmap, max: number, quality: number) {
	const scale = Math.min(1, max / Math.max(img.width, img.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(img.width * scale);
	canvas.height = Math.round(img.height * scale);
	canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
	return encode(canvas, quality);
}
export async function compressPhoto(file: File) {
	const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
		throw new Error("File ini bukan gambar yang bisa dibaca");
	});
	const [full, thumb] = await Promise.all([resize(img, 1600, 0.8), resize(img, 480, 0.7)]);
	img.close();
	return { full, thumb, before: file.size, after: full.size };
}
export async function uploadPhoto(file: File, ownerType: "vendor" | "ref" | "transaction", ownerId: number) {
	const { full, thumb, before, after } = await compressPhoto(file);
	const form = new FormData();
	form.append("file", full, "foto." + full.type.split("/")[1]);
	form.append("thumb", thumb, "thumb");
	form.append("owner_type", ownerType);
	form.append("owner_id", String(ownerId));
	await api("/photos", { form });
	return { before, after };
}
export const kb = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1).replace(".", ",") + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");

// ---------- mikrointeraksi ----------
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Getar pendek (Android). iPhone tidak mendukung, jadi diam saja di sana. */
export const buzz = (ms: number | number[] = 8) => void navigator.vibrate?.(ms);
/** Angka yang "berjalan" dari nilai lama ke nilai baru. */
export function useCountUp(value: number, ms = 450) {
	const [shown, setShown] = useState(value);
	const from = useRef(value);
	useEffect(() => {
		const start = from.current;
		if (start === value || calm()) return (from.current = value), setShown(value);
		const t0 = performance.now();
		let raf = 0;
		const tick = (t: number) => {
			const k = Math.min(1, (t - t0) / ms);
			const cur = Math.round(start + (value - start) * (1 - Math.pow(1 - k, 3)));
			from.current = cur;
			setShown(cur);
			if (k < 1) raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	}, [value, ms]);
	return shown;
}
/** Hujan emoji kecil buat momen yang layak dirayakan. */
export function celebrate(emojis = ["🎉", "✨", "💚", "🥳"]) {
	buzz([12, 40, 12]);
	if (calm()) return;
	for (let i = 0; i < 16; i++) {
		const el = document.createElement("span");
		el.className = "confetti";
		el.textContent = emojis[i % emojis.length]!;
		const angle = (i / 16) * Math.PI * 2;
		el.style.setProperty("--dx", `${Math.cos(angle) * (90 + Math.random() * 80)}px`);
		el.style.setProperty("--dy", `${Math.sin(angle) * (90 + Math.random() * 80) + 60}px`);
		el.style.setProperty("--rot", `${Math.random() * 360 - 180}deg`);
		el.style.animationDelay = `${Math.random() * 0.12}s`;
		document.body.appendChild(el);
		setTimeout(() => el.remove(), 1400);
	}
}
export function greeting() {
	const h = new Date().getHours();
	return h < 4 ? "Masih melek" : h < 11 ? "Pagi" : h < 15 ? "Siang" : h < 19 ? "Sore" : "Malam";
}

// ---------- kunci app (sidik jari / Face ID lewat WebAuthn) ----------
// Ini kunci layar di HP ini saja: mencegah orang yang memegang HP membuka app. Keamanan akun tetap dari login email.
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const lockEnabled = () => !!localStorage.getItem("lock");
export const lockSupported = () => "credentials" in navigator && "PublicKeyCredential" in window;
export async function enableLock(name: string) {
	const cred = (await navigator.credentials.create({
		publicKey: {
			challenge: rand(32),
			rp: { name: "Tabungan", id: location.hostname },
			user: { id: rand(16), name, displayName: name },
			pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
			authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" },
			timeout: 60000,
		},
	})) as PublicKeyCredential | null;
	if (!cred) throw new Error("Kunci tidak jadi dibuat");
	localStorage.setItem("lock", b64(cred.rawId));
}
export const disableLock = () => localStorage.removeItem("lock");
export async function unlock() {
	const id = localStorage.getItem("lock");
	if (!id) return true;
	const res = await navigator.credentials.get({ publicKey: { challenge: rand(32), rpId: location.hostname, allowCredentials: [{ type: "public-key", id: unb64(id) }], userVerification: "required", timeout: 60000 } });
	return !!res;
}
