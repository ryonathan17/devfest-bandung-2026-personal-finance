import { useEffect, useMemo, useRef, useState } from "react";
import { type Boot, type Summary, type Tx, type Vendor, api, back, buzz, celebrate, fmtDate, go, greeting, num, parseQuick, query, refresh, rp, signed, thisMonth, toast, today, uploadPhoto, useCountUp, usePath, useQuery } from "../lib";
import { Bar, Chip, ErrorNote, Header, Icon, IconBtn, Link, Loading, Pair, Seg, Sheet } from "../ui";

const SWIPE = 70;
const SWIPE_TYPE = { out: "expense", in: "income", transfer: "transfer", qris: "expense&method=qris" } as const;
const SWIPE_LABEL = { out: "pengeluaran", in: "pemasukan", transfer: "transfer", qris: "bayar QRIS" } as const;

export function Home({ boot }: { boot: Boot }) {
	const { data: sum } = useQuery<Summary>(`/summary?month=${thisMonth()}`);
	const [hide, setHide] = useState(() => localStorage.getItem("hide") === "1");
	const [drag, setDrag] = useState({ x: 0, y: 0 });
	const start = useRef<{ x: number; y: number; axis: "" | "x" | "y" } | null>(null);
	const { x: dx, y: dy } = drag;
	const total = boot.wallets.filter((w) => w.in_total).reduce((a, w) => a + w.balance, 0);
	const empty = boot.wallets.length === 0 || (total === 0 && sum && sum.income + sum.expense === 0);
	const diff = sum ? sum.income - sum.expense : 0;
	const w = boot.wedding;
	// Geser bawah = pengeluaran, atas = pemasukan, kiri = bayar QRIS (searah jempol kanan), kanan = transfer.
	const dir = dy > SWIPE ? "out" : dy < -SWIPE ? "in" : dx < -SWIPE ? "qris" : dx > SWIPE ? "transfer" : "";
	const shown = useCountUp(total);
	useEffect(() => {
		if (dir) buzz(14);
	}, [dir]);

	const end = () => {
		if (start.current === null) return;
		start.current = null;
		if (dir) go(`/catat?type=${SWIPE_TYPE[dir]}&src=geser`);
		setDrag({ x: 0, y: 0 });
	};
	return (
		<div className={"page has-tab" + (dir ? " swipe-" + dir : "")}>
			<div className="row between">
				<div className="col gap-2">
					<span className="label muted">{new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short" }).format(new Date())}</span>
					<span className="t-s">{greeting()}, {boot.users.length > 1 ? "kalian berdua" : boot.users[0]!.name} 👋</span>
				</div>
				<div className="row gap-12">
					<Link to="/pengaturan" aria-label="Pengaturan">
						<Pair boot={boot} />
					</Link>
					<IconBtn icon="eye" label={hide ? "Tampilkan saldo" : "Sembunyikan saldo"} onClick={() => (localStorage.setItem("hide", hide ? "0" : "1"), setHide(!hide))} />
				</div>
			</div>
			<div
				className={"home-total" + (start.current !== null ? " dragging" : "")}
				style={{ transform: `translate(${Math.max(-28, Math.min(28, dx * 0.2))}px, ${Math.max(-110, Math.min(110, dy * 0.6))}px)` }}
				onPointerDown={(e) => ((start.current = { x: e.clientX, y: e.clientY, axis: "" }), e.currentTarget.setPointerCapture(e.pointerId))}
				onPointerMove={(e) => {
					const s0 = start.current;
					if (!s0) return;
					const mx = e.clientX - s0.x, my = e.clientY - s0.y;
					// Kunci arah setelah jari bergerak sedikit, supaya geser miring tidak salah baca.
					if (!s0.axis && Math.max(Math.abs(mx), Math.abs(my)) > 10) s0.axis = Math.abs(mx) > Math.abs(my) ? "x" : "y";
					setDrag(s0.axis === "x" ? { x: mx, y: 0 } : s0.axis === "y" ? { x: 0, y: my } : { x: 0, y: 0 });
				}}
				onPointerUp={end}
				onPointerCancel={() => ((start.current = null), setDrag({ x: 0, y: 0 }))}
			>
				{dir && (
					<span className={"pill solid pop" + (dir === "in" ? " in" : dir === "transfer" ? " tf" : "")}>
						<Icon name={dir === "in" ? "up" : dir === "transfer" ? "right" : dir === "qris" ? "left" : "down"} size={18} /> Lepas buat catat {SWIPE_LABEL[dir]}
					</span>
				)}
				<span className="label strong muted">Total uang {boot.users.length > 1 ? "berdua" : "kamu"}</span>
				<button type="button" className="row gap-6" style={{ alignItems: "flex-start" }} onClick={() => !dx && !dy && go("/dompet")} aria-label="Lihat dompet">
					<span className={"t-m " + (dir === "out" || dir === "qris" ? "c-expense" : dir === "in" ? "c-accent" : "muted")}>Rp</span>
					<span className={"t-total " + (dir === "out" || dir === "qris" ? "c-expense" : dir === "in" ? "c-accent" : "")}>{hide ? "•••••" : (shown < 0 ? "−" : "") + num(shown)}</span>
				</button>
				{!dir && !empty && sum && (
					<span className={"pill" + (diff < 0 ? " neg" : "")}>
						<Icon name={diff < 0 ? "down" : "up"} size={16} /> {hide ? "•••" : rp(Math.abs(diff))} bulan ini
					</span>
				)}
				{!dir && empty && <span className="label muted center">Belum ada catatan. Mulai dari transaksi pertama kalian.</span>}
			</div>
			{empty ? (
				<button className="btn" onClick={() => go("/catat")}>
					Catat transaksi pertama
				</button>
			) : (
				<p className="label faint row gap-8 hint-swipe" style={{ justifyContent: "center", paddingBottom: w.enabled ? 0 : 8 }}>
					<Icon name="swipe" size={16} /> Geser: ↓ keluar · ↑ masuk · ← QRIS · → transfer
				</p>
			)}
			{w.enabled && !empty && (
				<Link to="/nikah" className="card">
					<span className="row gap-12">
						<span style={{ fontSize: 22 }}>💍</span>
						<span className="col gap-2 grow">
							<span className="label muted">Tabungan nikah{w.days !== null && w.days >= 0 ? ` · H-${w.days}` : ""}</span>
							<span className="strong">{w.total ? (w.short ? `Kurang ${hide ? "•••" : rp(w.short)}` : "Dana sudah cukup 🎉") : "Atur budget nikah dulu"}</span>
						</span>
						<Icon name="right" size={20} className="faint" />
					</span>
					<Bar value={w.total ? (w.paid + w.saved) / w.total : 0} />
				</Link>
			)}
		</div>
	);
}

// ---------- Catat ----------
type SR = { lang: string; interimResults: boolean; onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start(): void; stop(): void };
const SpeechRec = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
const TYPES = [["expense", "Pengeluaran"], ["income", "Pemasukan"], ["transfer", "Transfer"]] as const;
const PAY = [["dp", "DP"], ["termin", "Termin"], ["pelunasan", "Pelunasan"]] as const;

export function Add({ boot }: { boot: Boot }) {
	const q = query(usePath());
	const editId = q.get("id");
	const vendorId = q.get("vendor");
	const { data: editing } = useQuery<Tx>(editId ? `/transactions/${editId}` : null);
	const { data: vendor } = useQuery<Vendor>(vendorId ? `/vendors/${vendorId}` : null);
	const [type, setType] = useState<Tx["type"]>((q.get("type") as Tx["type"]) ?? "expense");
	const [amount, setAmount] = useState(0);
	const [text, setText] = useState("");
	const [cat, setCat] = useState<number | null>(null);
	// QRIS itu cara bayar, bukan dompet. HP ini mengingat dompet yang terakhir dipakai buat QRIS.
	const [qris, setQris] = useState(q.get("method") === "qris");
	const lastQris = boot.wallets.find((w) => String(w.id) === localStorage.getItem("qris_wallet"))?.id;
	const [wallet, setWallet] = useState<number | null>((q.get("method") === "qris" ? lastQris : undefined) ?? boot.wallets.find((w) => !w.is_wedding)?.id ?? boot.wallets[0]?.id ?? null);
	const [toWallet, setToWallet] = useState<number | null>(null);
	const [date, setDate] = useState(today());
	const [payKind, setPayKind] = useState<(typeof PAY)[number][0]>("dp");
	const [sheet, setSheet] = useState<"" | "cat" | "wallet" | "to">("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [listening, setListening] = useState(false);
	const [receipt, setReceipt] = useState<File | null>(null);
	const [scan, setScan] = useState<{ pct: number; note?: string } | null>(null);
	async function scanFile(file?: File) {
		if (!file) return;
		setReceipt(file);
		setError("");
		setScan({ pct: 0 });
		try {
			const { scanReceipt } = await import("../ocr");
			const r = await scanReceipt(file, (p) => setScan({ pct: p }));
			if (r.amount) setAmount(r.amount);
			if (r.merchant && !text.trim()) setText(r.merchant[0]!.toUpperCase() + r.merchant.slice(1).toLowerCase());
			if (r.date) setDate(r.date);
			setScan({ pct: 1, note: r.amount ? `Terbaca dari foto: Rp ${num(r.amount)}. Cek dulu sebelum simpan.` : "Totalnya tidak terbaca. Isi nominalnya manual, fotonya tetap dilampirkan." });
		} catch {
			setScan({ pct: 1, note: "Foto belum bisa dibaca. Isi manual saja, fotonya tetap dilampirkan." });
		}
	}
	const rec = useRef<SR | null>(null);
	const loaded = useRef(false);

	useEffect(() => {
		if (editing && !loaded.current) {
			loaded.current = true;
			setType(editing.type);
			setAmount(editing.amount);
			setText(editing.title);
			setCat(editing.category_id);
			setWallet(editing.wallet_id);
			setToWallet(editing.to_wallet_id);
			setDate(editing.date);
			setQris(editing.method === "qris");
		}
	}, [editing]);
	useEffect(() => {
		if (vendor && !loaded.current) {
			loaded.current = true;
			const remaining = Math.max(0, vendor.price - vendor.paid);
			setText(`${vendor.name}`);
			setAmount(vendor.paid === 0 ? Math.round(remaining * 0.3) : remaining);
			setPayKind(vendor.paid === 0 ? "dp" : "pelunasan");
			setCat(boot.categories.find((c) => c.kind === "expense" && c.name === "Nikah")?.id ?? null);
			setWallet(boot.wallets.find((w) => w.is_wedding)?.id ?? boot.wallets[0]?.id ?? null);
		}
	}, [vendor, boot]);

	const cats = useMemo(() => boot.categories.filter((c) => c.kind === (type === "income" ? "income" : "expense")), [boot, type]);
	const category = cats.find((c) => c.id === cat);
	const w1 = boot.wallets.find((w) => w.id === wallet);
	const w2 = boot.wallets.find((w) => w.id === toWallet);

	function onText(v: string) {
		setText(v);
		if (editId || vendorId || type === "transfer") return;
		const p = parseQuick(v, boot.wallets, boot.categories, type === "income" ? "income" : "expense");
		if (p.amount) setAmount(p.amount);
		if (p.qris) setQris(true);
		if (p.wallet_id) setWallet(p.wallet_id);
		if (p.category_id) setCat(p.category_id);
	}
	function key(k: string) {
		buzz(6);
		setAmount((a) => (k === "⌫" ? Math.floor(a / 10) : Math.min(Number(String(a) + k), 99_999_999_999)));
	}
	function listen() {
		if (!SpeechRec) return;
		if (listening) return rec.current?.stop();
		const r = new SpeechRec();
		r.lang = "id-ID";
		r.interimResults = false;
		r.onresult = (e) => onText(e.results[0]![0].transcript.replace(/ribu/gi, "rb").replace(/juta/gi, "jt"));
		r.onend = r.onerror = () => setListening(false);
		rec.current = r;
		setListening(true);
		r.start();
	}
	async function save() {
		if (!amount) return setError("Isi nominalnya dulu");
		if (!wallet) return setError("Pilih dompet dulu");
		if (type === "transfer" && (!toWallet || toWallet === wallet)) return setError("Pilih dompet tujuan yang berbeda");
		setBusy(true);
		setError("");
		const parsed = editId || vendorId || type === "transfer" ? null : parseQuick(text, boot.wallets, boot.categories, type === "income" ? "income" : "expense");
		const title = (parsed?.title || text.trim() || category?.name || (type === "transfer" ? `Transfer ke ${w2?.name}` : type === "income" ? "Pemasukan" : qris ? "Bayar QRIS" : "Pengeluaran")).slice(0, 80);
		const body = {
			type, amount, title: vendor ? `${PAY.find((p) => p[0] === payKind)![1]} ${vendor.name}`.slice(0, 80) : title,
			category_id: type === "transfer" ? null : cat, wallet_id: wallet, to_wallet_id: type === "transfer" ? toWallet : null, date,
			source: q.get("src") === "geser" ? "geser" : parsed?.amount ? "cepat" : "manual",
			method: type === "expense" && qris ? "qris" : null,
			vendor_id: vendor ? vendor.id : (editing?.vendor_id ?? null), vendor_pay_kind: vendor ? payKind : (editing?.vendor_pay_kind ?? null),
		};
		try {
			if (editId) await api(`/transactions/${editId}`, { method: "PUT", body });
			else {
				const r = await api<{ id: number }>("/transactions", { body });
				if (receipt) await uploadPhoto(receipt, "transaction", r.id).catch(() => toast("Transaksi tersimpan, tapi fotonya gagal di-upload"));
				toast(`${body.title} ${signed({ type, amount })} tersimpan`, () => void api(`/transactions/${r.id}`, { method: "DELETE" }).then(refresh));
			}
			buzz(18);
			if (type === "expense" && qris) localStorage.setItem("qris_wallet", String(wallet));
			if (vendor && amount >= vendor.price - vendor.paid) (celebrate(["🎉", "✅", "💍", "✨"]), toast(`${vendor.name} lunas!`));
			refresh();
			back();
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	if ((editId && !editing) || (vendorId && !vendor)) return <div className="page"><Header title="Catat" left="x" /><Loading /></div>;

	return (
		<div className="page" style={{ gap: 14 }}>
			<Header title={editId ? "Ubah transaksi" : vendor ? "Catat pembayaran" : qris && type === "expense" ? "Catat QRIS" : "Catat"} sub={vendor ? `${vendor.category} · ${vendor.name}`.toUpperCase() : undefined} left="x" right={<span className="chip" style={{ padding: "4px 12px 4px 4px", gap: 6 }}><span className={`avatar bg-${boot.users.find((u) => u.id === boot.me)!.color}`} style={{ width: 28, height: 28, fontSize: 13 }}>{boot.users.find((u) => u.id === boot.me)!.name[0]}</span>{boot.users.find((u) => u.id === boot.me)!.name}</span>} />
			{vendor ? <Seg items={PAY} value={payKind} onChange={setPayKind} /> : <Seg items={TYPES} value={type} onChange={(t) => (setType(t), setCat(null))} />}
			<div className="col grow" style={{ alignItems: "center", justifyContent: "center", minHeight: 72 }}>
				<div className="row gap-6" style={{ alignItems: "flex-start" }}>
					<span className="t-m muted">Rp</span>
					<span key={amount} className={"t-amount bump" + (type === "income" ? " c-income" : "")} aria-live="polite">{num(amount)}</span>
				</div>
			</div>
			{!vendor && (
				<div className="input" style={{ borderRadius: 999, height: 52, paddingRight: 6 }}>
					<input aria-label="Ketik cepat" placeholder={type === "transfer" ? "catatan (opsional)" : type === "income" ? "gaji 10jt bca" : "makan siang 45rb tunai"} value={text} onChange={(e) => onText(e.target.value)} enterKeyHint="done" />
					{type !== "transfer" && !editId && (
						<label className="ibtn muted-bg" aria-label="Foto struk" style={{ cursor: "pointer", ...(receipt ? { background: "var(--accent-soft)", color: "var(--accent)" } : {}) }}>
							<Icon name="camera" size={20} />
							<input type="file" accept="image/*" hidden onChange={(e) => void scanFile(e.target.files?.[0])} />
						</label>
					)}
					{SpeechRec && type !== "transfer" && <button type="button" aria-label={listening ? "Berhenti mendengarkan" : "Catat pakai suara"} onClick={listen} className={"ibtn muted-bg" + (listening ? " listening" : "")} style={listening ? { background: "var(--expense)", color: "var(--on-ink)" } : undefined}><Icon name="mic" size={20} /></button>}
				</div>
			)}
			{scan && (scan.note ? <div className="note ok"><Icon name="camera" size={16} /><span>{scan.note}</span></div> : <div className="col gap-6"><span className="label muted center">Membaca struk… {Math.round(scan.pct * 100)}%</span><Bar value={scan.pct} /></div>)}
			{vendor && <div className="note ok"><Icon name="link" size={16} /><span>Sisa tagihan {rp(Math.max(0, vendor.price - vendor.paid - amount))}. Otomatis masuk Riwayat dan mengurangi saldo dompet yang dipilih.</span></div>}
			<div className="chiprow scroll-x">
				{type === "expense" && !vendor && <Chip on={qris} onClick={() => setQris(!qris)}>QRIS</Chip>}
				{type !== "transfer" && <Chip onClick={() => setSheet("cat")}><span className="tx">{category ? `${category.emoji} ${category.name}` : "Kategori"}</span></Chip>}
				<Chip onClick={() => setSheet("wallet")}><span className="tx">{w1 ? `${w1.emoji} ${w1.name}` : "Dompet"}</span></Chip>
				{type === "transfer" && <Chip onClick={() => setSheet("to")}><span className="tx">{w2 ? `→ ${w2.emoji} ${w2.name}` : "→ Ke dompet"}</span></Chip>}
				<label className="chip" style={{ position: "relative" }}>
					<span className="tx">{date === today() ? "Hari ini" : fmtDate(date, { day: "numeric", month: "short" })}</span>
					<input type="date" aria-label="Tanggal" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, border: 0, padding: 0 }} />
				</label>
			</div>
			<ErrorNote>{error}</ErrorNote>
			<div className="keypad">
				{["1", "2", "3", "4", "5", "6", "7", "8", "9", "000", "0", "⌫"].map((k) => (
					<button key={k} type="button" className={k === "⌫" ? "plain" : ""} aria-label={k === "⌫" ? "Hapus" : k} onClick={() => key(k)}>
						{k === "⌫" ? <Icon name="back" /> : k}
					</button>
				))}
			</div>
			<button className="btn" disabled={busy} onClick={() => void save()}>
				{busy ? "Menyimpan…" : editId ? "Simpan perubahan" : vendor ? "Simpan pembayaran" : qris && type === "expense" ? "Simpan QRIS" : `Simpan ${TYPES.find((t) => t[0] === type)![1].toLowerCase()}`}
			</button>
			{sheet === "cat" && (
				<Sheet title="Kategori" onClose={() => setSheet("")}>
					<div className="grid4">
						{cats.map((c) => (
							<button key={c.id} type="button" className="cat" aria-pressed={c.id === cat} onClick={() => (setCat(c.id), setSheet(""))}>
								<i>{c.emoji}</i>
								{c.name}
							</button>
						))}
					</div>
				</Sheet>
			)}
			{(sheet === "wallet" || sheet === "to") && (
				<Sheet title={sheet === "to" ? "Ke dompet" : "Dompet"} onClose={() => setSheet("")}>
					<div className="card tight">
						{boot.wallets.filter((w) => sheet !== "to" || w.id !== wallet).map((w) => (
							<button key={w.id} type="button" className="trow" onClick={() => ((sheet === "to" ? setToWallet : setWallet)(w.id), setSheet(""))}>
								<span className="emoji">{w.emoji}</span>
								<span className="ttl grow">{w.name}</span>
								<span className="muted">{rp(w.balance)}</span>
							</button>
						))}
					</div>
				</Sheet>
			)}
		</div>
	);
}
