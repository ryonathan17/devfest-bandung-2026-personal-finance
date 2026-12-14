// Parser yang dipakai di app (ketik cepat, struk) dan di server (Siri).
export type PWallet = { id: number; name: string };
export type PCategory = { id: number; name: string; kind: string };

const KEYWORDS: Record<string, string[]> = {
	Makan: ["makan", "kopi", "sarapan", "jajan", "minum", "resto", "warung", "bakso", "nasi", "ayam", "mie", "snack", "roti"],
	Transportasi: ["ojol", "gojek", "grab", "bensin", "parkir", "tol", "kereta", "bus", "taksi", "angkot"],
	Belanja: ["belanja", "beli", "shopee", "tokopedia", "baju", "sepatu"],
	Tagihan: ["listrik", "air", "internet", "wifi", "pulsa", "kos", "sewa", "netflix", "spotify", "token", "cicilan"],
	Hiburan: ["nonton", "bioskop", "game", "konser", "karaoke"],
	Kesehatan: ["obat", "dokter", "apotek", "vitamin"],
	Gaji: ["gaji", "gajian"],
	Freelance: ["freelance", "proyek", "project", "klien"],
};

/** "makan siang 45rb tunai" -> { amount: 45000, title: "Makan siang", wallet, category } */
export function parseQuick(text: string, wallets: PWallet[], categories: PCategory[], kind: "expense" | "income") {
	let rest = " " + text.toLowerCase().replace(/\brp\.?\s*/g, " ") + " ";
	const qris = /\bqris\b/.test(rest);
	rest = rest.replace(/\bqris\b/g, " ");
	let amount = 0;
	const m = rest.match(/(\d[\d.,]*)\s*(rb|ribu|k|jt|juta)?(?=[\s.,])/);
	if (m) {
		const unit = m[2];
		let raw = m[1]!.replace(/[.,]+$/, "");
		if (unit) raw = raw.replace(",", ".");
		else raw = raw.replace(/[.,]\d{2}$/, "").replace(/[.,]/g, "");
		const n = Number(raw);
		if (Number.isFinite(n)) amount = Math.round(n * (unit ? (/^(jt|juta)$/.test(unit) ? 1e6 : 1e3) : 1));
		rest = rest.replace(m[0], " ");
	}
	let wallet_id: number | null = null;
	for (const w of wallets) {
		const words = w.name.toLowerCase().split(/\s+/).filter((x) => x.length > 2);
		const hit = words.find((x) => rest.includes(" " + x + " "));
		if (hit) {
			wallet_id = w.id;
			rest = rest.replace(" " + hit + " ", " ");
			break;
		}
	}
	let category_id: number | null = null;
	for (const c of categories.filter((c) => c.kind === kind)) {
		const keys = [c.name.toLowerCase(), ...(KEYWORDS[c.name] ?? [])];
		if (keys.some((k) => rest.includes(" " + k))) {
			category_id = c.id;
			break;
		}
	}
	const title = rest.replace(/\b(pakai|pake|dari|bayar|lewat|via)\s*$/g, "").trim().replace(/\s+/g, " ").replace(/[.,]+$/, "");
	return { amount, wallet_id, category_id, qris, title: title ? title[0]!.toUpperCase() + title.slice(1) : "" };
}

const toAmount = (s: string) => Number(s.replace(/[.,]\d{2}$/, "").replace(/[.,\s]/g, ""));
const AMOUNT = /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,9}/g;

/** Ambil total, nama tempat, dan tanggal dari teks hasil baca struk. */
export function parseReceipt(text: string) {
	const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
	const amountsIn = (l: string) => (l.match(AMOUNT) ?? []).map(toAmount).filter((n) => n >= 500 && n < 1e9);
	let amount = 0;
	// Urutan prioritas: "grand total" / "total bayar", lalu baris "total" terakhir, lalu angka terbesar.
	const pick = (re: RegExp, skip?: RegExp) => {
		for (let i = lines.length - 1; i >= 0; i--) {
			const l = lines[i]!.toLowerCase();
			if (!re.test(l) || (skip && skip.test(l))) continue;
			const found = [...amountsIn(lines[i]!), ...(amountsIn(lines[i]!).length ? [] : amountsIn(lines[i + 1] ?? ""))];
			if (found.length) return Math.max(...found);
		}
		return 0;
	};
	amount = pick(/grand\s*total|total\s*(bayar|belanja|tagihan|harga|akhir)|jumlah\s*(bayar|total)/) || pick(/\btotal\b|\bjumlah\b|tagihan/, /sub\s*total|total\s*(item|qty|disc|diskon)|kembali/);
	if (!amount) {
		const all = lines.filter((l) => !/tunai|cash|kembali|change|bayar|debit|kartu|npwp|telp|no\./i.test(l)).flatMap(amountsIn);
		amount = all.length ? Math.max(...all) : 0;
	}
	const merchant = (lines.find((l) => /[a-zA-Z]{3,}/.test(l) && !/struk|receipt|npwp|jl\.|jalan|telp|kasir/i.test(l)) ?? "").replace(/[^\p{L}\p{N}\s&.'-]/gu, "").trim().slice(0, 40);
	let date: string | null = null;
	const d = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
	if (d) {
		const y = d[3]!.length === 2 ? 2000 + Number(d[3]) : Number(d[3]);
		const iso = `${y}-${d[2]!.padStart(2, "0")}-${d[1]!.padStart(2, "0")}`;
		if (!Number.isNaN(Date.parse(iso)) && Number(d[2]) <= 12 && Number(d[1]) <= 31 && Date.parse(iso) <= Date.now() + 86400000) date = iso;
	}
	return { amount, merchant, date };
}
