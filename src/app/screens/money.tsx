import { useMemo, useState } from "react";
import { type Boot, type Summary, type Tx, type Wallet, addMonths, api, back, dayLabel, fmtDate, fmtMonth, go, kb, monthShort, refresh, rp, signed, thisMonth, toast, uploadPhoto, usePath, useQuery, match } from "../lib";
import { Avatar, Chip, Empty, ErrorNote, Field, Header, Icon, IconBtn, Item, KV, Loading, Money, Money2, Photo, Row, Seg, Toggle, TxRow } from "../ui";

export function History({ boot }: { boot: Boot }) {
	const [ym, setYm] = useState(thisMonth());
	const [user, setUser] = useState<number | null>(null);
	const [search, setSearch] = useState<string | null>(null);
	const [cat, setCat] = useState("");
	const [wallet, setWallet] = useState("");
	const [qris, setQris] = useState(false);
	const params = new URLSearchParams({ month: ym });
	if (qris) params.set("method", "qris");
	if (user) params.set("user", String(user));
	if (cat) params.set("category", cat);
	if (wallet) params.set("wallet", wallet);
	if (search) params.set("q", search);
	const { data: rows, error } = useQuery<Tx[]>(`/transactions?${params}`);
	const { data: sum } = useQuery<Summary>(`/summary?month=${ym}`);
	const groups = useMemo(() => {
		const m = new Map<string, Tx[]>();
		for (const t of rows ?? []) m.set(t.date, [...(m.get(t.date) ?? []), t]);
		return [...m];
	}, [rows]);
	const net = (list: Tx[]) => list.reduce((a, t) => a + (t.type === "income" ? t.amount : t.type === "expense" ? -t.amount : 0), 0);

	return (
		<div className="page has-tab">
			{search === null ? (
				<div className="row between">
					<h1 className="t-l">Riwayat</h1>
					<div className="row gap-8">
						<IconBtn icon="chart" label="Analitik" to="/analitik" />
						<IconBtn icon="search" label="Cari" onClick={() => setSearch("")} />
					</div>
				</div>
			) : (
				<div className="row gap-12">
					<div className="input grow" style={{ borderRadius: 999, height: 48 }}>
						<Icon name="search" size={18} className="muted" />
						<input autoFocus aria-label="Cari transaksi" placeholder="Cari judul transaksi" value={search} onChange={(e) => setSearch(e.target.value)} />
					</div>
					<button type="button" className="label strong" onClick={() => setSearch(null)}>
						Batal
					</button>
				</div>
			)}
			<div className="card" style={{ gap: 14 }}>
				<div className="row between">
					<IconBtn icon="left" label="Bulan sebelumnya" onClick={() => setYm(addMonths(ym, -1))} />
					<span className="strong">{fmtMonth(ym)}</span>
					<button type="button" className="ibtn" aria-label="Bulan berikutnya" disabled={ym >= thisMonth()} style={{ opacity: ym >= thisMonth() ? 0.3 : 1 }} onClick={() => setYm(addMonths(ym, 1))}>
						<Icon name="right" size={20} />
					</button>
				</div>
				<div className="row gap-12">
					<Money2 label="Masuk" value={sum?.income ?? 0} className="c-income" />
					<Money2 label="Keluar" value={sum?.expense ?? 0} />
				</div>
			</div>
			<div className="row gap-8 scroll-x">
				<Chip on={user === null} onClick={() => setUser(null)}>
					Semua
				</Chip>
				{boot.users.map((u) => (
					<Chip key={u.id} on={user === u.id} onClick={() => setUser(u.id)}>
						{u.name}
					</Chip>
				))}
				<Chip on={qris} onClick={() => setQris(!qris)}>QRIS</Chip>
				<select className="chip" aria-label="Filter kategori" aria-pressed={!!cat} value={cat} onChange={(e) => setCat(e.target.value)}>
					<option value="">Semua kategori</option>
					{boot.categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}{c.kind === "income" ? " (masuk)" : ""}</option>)}
				</select>
				<select className="chip" aria-label="Filter dompet" aria-pressed={!!wallet} value={wallet} onChange={(e) => setWallet(e.target.value)}>
					<option value="">Semua dompet</option>
					{boot.wallets.map((w) => <option key={w.id} value={w.id}>{w.emoji} {w.name}</option>)}
				</select>
			</div>
			<ErrorNote>{error}</ErrorNote>
			{!rows && !error && <Loading />}
			{rows?.length === 0 && (
				<Empty emoji="🧾" title={search ? "Tidak ada yang cocok" : "Belum ada transaksi"}>
					{search ? "Coba kata lain atau ganti bulannya." : "Transaksi bulan ini akan muncul di sini."}
				</Empty>
			)}
			{groups.map(([date, list]) => (
				<div key={date} className="col stagger">
					<div className="row between label strong muted" style={{ padding: "4px 0 2px" }}>
						<span>{dayLabel(date)}</span>
						<span>{rp(net(list)).replace(/^Rp/, "+Rp")}</span>
					</div>
					{list.map((t) => (
						<TxRow key={t.id} t={t} />
					))}
				</div>
			))}
		</div>
	);
}

const SOURCE: Record<string, string> = { manual: "Keypad", cepat: "Ketik cepat", suara: "Suara", geser: "Geser angka", berulang: "Otomatis (berulang)" };

export function TxDetail({ boot, id }: { boot: Boot; id: string }) {
	const { data: t, error } = useQuery<Tx>(`/transactions/${id}`);
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState("");
	if (error) return <div className="page"><Header title="Detail" /><ErrorNote>{error}</ErrorNote></div>;
	if (!t) return <div className="page"><Header title="Detail" /><Loading /></div>;
	const user = boot.users.find((u) => u.id === t.user_id);
	async function remove() {
		if (!confirm(`Hapus "${t!.title}"? Ini tidak bisa dibatalkan.`)) return;
		setBusy(true);
		try {
			await api(`/transactions/${id}`, { method: "DELETE" });
			refresh();
			toast("Transaksi dihapus");
			back("/riwayat");
		} catch (e) {
			setErr((e as Error).message);
			setBusy(false);
		}
	}
	async function addPhoto(file?: File) {
		if (!file) return;
		setBusy(true);
		setErr("");
		try {
			const r = await uploadPhoto(file, "transaction", t!.id);
			toast(`Foto tersimpan (${kb(r.before)} → ${kb(r.after)})`);
			refresh();
		} catch (e) {
			setErr((e as Error).message);
		}
		setBusy(false);
	}
	return (
		<div className="page">
			<Header title="Detail" />
			<div className="col gap-8" style={{ alignItems: "center", padding: "12px 0 8px" }}>
				<span className="emoji" style={{ width: 64, height: 64, fontSize: 28, background: "var(--surface)" }}>{t.type === "transfer" ? "🔁" : (t.emoji ?? "📦")}</span>
				<span className={"t-amount" + (t.type === "income" ? " c-income" : "")}>{signed(t)}</span>
				<span className="strong muted">{t.title}</span>
			</div>
			<div className="card" style={{ gap: 14 }}>
				{t.type !== "transfer" && <KV k="Kategori">{t.category ? `${t.emoji} ${t.category}` : "Tanpa kategori"}</KV>}
				{t.method === "qris" && <KV k="Cara bayar">QRIS</KV>}
				<KV k={t.type === "transfer" ? "Dari" : "Dompet"}>{t.wallet}</KV>
				{t.type === "transfer" && <KV k="Ke">{t.to_wallet}</KV>}
				<KV k="Tanggal">{fmtDate(t.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</KV>
				<KV k="Dicatat oleh"><Avatar user={user} size={22} /> {t.user}</KV>
				<KV k="Cara catat">{SOURCE[t.source] ?? t.source}</KV>
				{t.vendor_id && <KV k="Vendor"><button type="button" className="c-accent strong" onClick={() => go(`/nikah/vendor/${t.vendor_id}`)}>Lihat vendor</button></KV>}
			</div>
			<div className="row gap-8 wrap">
				{t.photos?.map((p) => (
					<a key={p.id} href={`/api/photos/${p.id}`} target="_blank" rel="noreferrer">
						<Photo id={p.id} h={72} style={{ width: 72 }} />
					</a>
				))}
				<label className="dashed" style={{ width: t.photos?.length ? 72 : "100%", height: t.photos?.length ? 72 : 52, cursor: "pointer" }}>
					<Icon name="camera" size={20} />
					{!t.photos?.length && "Tambah foto struk"}
					<input type="file" accept="image/*" hidden onChange={(e) => void addPhoto(e.target.files?.[0])} />
				</label>
			</div>
			<ErrorNote>{err}</ErrorNote>
			<span className="spacer" />
			<button className="btn" disabled={busy} onClick={() => go(`/catat?id=${t.id}`)}>Ubah</button>
			<button className="btn ghost danger" disabled={busy} onClick={() => void remove()}>Hapus transaksi</button>
		</div>
	);
}

const PALETTE = ["ink", "accent", "warning", "expense", "ink-faint", "ink-muted", "income"];

export function Analytics() {
	const [ym, setYm] = useState(thisMonth());
	const { data: s, error } = useQuery<Summary>(`/summary?month=${ym}`);
	if (error) return <div className="page has-tab"><Header title="Analitik" /><ErrorNote>{error}</ErrorNote></div>;
	if (!s) return <div className="page has-tab"><Header title="Analitik" /><Loading /></div>;
	const months = Array.from({ length: 6 }, (_, i) => addMonths(ym, i - 5)).map((m) => s.cashflow.find((c) => c.month === m) ?? { month: m, income: 0, expense: 0 });
	const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
	const cats = s.categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
	const diff = s.income - s.expense;
	return (
		<div className="page has-tab">
			<Header title="Analitik" right={<input type="month" className="chip" aria-label="Bulan" value={ym} max={thisMonth()} onChange={(e) => e.target.value && setYm(e.target.value)} style={{ border: 0, maxWidth: 150 }} />} />
			<div className="card">
				<div className="row between" style={{ alignItems: "flex-end" }}>
					<div className="col gap-2">
						<span className="label muted">Selisih {fmtMonth(ym)}</span>
						<span className={"t-m " + (diff < 0 ? "c-expense" : "c-income")}>{(diff < 0 ? "−" : "+") + rp(Math.abs(diff))}</span>
					</div>
					<div className="row gap-12 caption muted">
						<span className="row gap-4"><i className="dot bg-accent" /> Masuk</span>
						<span className="row gap-4"><i className="dot bg-faint" /> Keluar</span>
					</div>
				</div>
				<div className="chart" role="img" aria-label="Grafik pemasukan dan pengeluaran 6 bulan terakhir">
					{months.map((m) => (
						<div key={m.month} className="m" title={`${fmtMonth(m.month)}: masuk ${rp(m.income)}, keluar ${rp(m.expense)}`}>
							<div className="bars">
								<i style={{ height: `${(m.income / max) * 100}%` }} />
								<i style={{ height: `${(m.expense / max) * 100}%` }} />
							</div>
							<span className={"caption " + (m.month === ym ? "" : "faint")}>{monthShort(m.month)}</span>
						</div>
					))}
				</div>
			</div>
			<div className="card">
				<span className="strong">Pengeluaran per kategori</span>
				{cats.length === 0 ? (
					<span className="label muted">Belum ada pengeluaran bulan ini.</span>
				) : (
					<>
						<div className="stack">{cats.map((c, i) => <i key={c.id} style={{ flex: c.spent, background: `var(--${PALETTE[i % PALETTE.length]})` }} />)}</div>
						<div className="col gap-8">
							{cats.map((c, i) => (
								<div key={c.id} className="row gap-8 label">
									<i className="dot" style={{ background: `var(--${PALETTE[i % PALETTE.length]})` }} />
									<span className="grow">{c.emoji} {c.name}</span>
									<span className="muted">{Math.round((c.spent / s.expense) * 100)}%</span>
									<span className="strong" style={{ minWidth: 96, textAlign: "right" }}>{rp(c.spent)}</span>
								</div>
							))}
						</div>
					</>
				)}
			</div>
			{s.users.length > 1 && s.expense > 0 && (
				<div className="card" style={{ gap: 10 }}>
					<span className="strong">Siapa yang keluar</span>
					<div className="stack">{s.users.map((u) => <i key={u.id} style={{ flex: u.spent || 0.001, background: `var(--${u.color})` }} />)}</div>
					{s.users.map((u) => (
						<span key={u.id} className="label row gap-8"><i className="dot" style={{ background: `var(--${u.color})` }} /> {u.name} · {Math.round((u.spent / s.expense) * 100)}% · {rp(u.spent)}</span>
					))}
				</div>
			)}
		</div>
	);
}

const KIND_LABEL: Record<string, string> = { rekening: "Rekening", ewallet: "E-wallet", tunai: "Uang tunai", tabungan: "Tabungan" };
const KINDS = [["rekening", "Rekening", "🏦"], ["ewallet", "E-wallet", "📱"], ["tunai", "Tunai", "💵"], ["tabungan", "Tabungan", "🐷"]] as const;

export function Wallets({ boot }: { boot: Boot }) {
	const owner = (w: Wallet) => boot.users.find((u) => u.id === w.owner_id)?.name ?? "berdua";
	const daily = boot.wallets.filter((w) => w.kind !== "tabungan");
	const saving = boot.wallets.filter((w) => w.kind === "tabungan");
	const sum = (l: Wallet[]) => l.reduce((a, w) => a + w.balance, 0);
	const list = (l: Wallet[]) => (
		<div className="card tight">
			{l.map((w) => (
				<Row key={w.id} emoji={w.emoji} title={w.name} sub={`${KIND_LABEL[w.kind]} · ${owner(w)}${w.is_wedding ? " · dana nikah" : ""}${w.in_total ? "" : " · tidak dihitung"}`} right={rp(w.balance)} onClick={() => go(`/dompet/${w.id}`)} />
			))}
		</div>
	);
	return (
		<div className="page has-tab">
			<Header title="Dompet" right={<IconBtn icon="plus" label="Dompet baru" to="/dompet/baru" />} />
			<div className="col gap-2">
				<span className="label muted">Total uang</span>
				<span className="t-l">{rp(sum(boot.wallets.filter((w) => w.in_total)))}</span>
			</div>
			{boot.wallets.length === 0 && <Empty emoji="👛" title="Belum ada dompet">Tambah rekening, e-wallet, atau uang tunai kalian.</Empty>}
			{daily.length > 0 && <><span className="label strong muted">Harian · {rp(sum(daily))}</span>{list(daily)}</>}
			{saving.length > 0 && <><span className="label strong muted">Tabungan · {rp(sum(saving))}</span>{list(saving)}</>}
		</div>
	);
}

export function WalletForm({ boot }: { boot: Boot }) {
	const m = match("/dompet/:id", usePath());
	const existing = boot.wallets.find((w) => String(w.id) === m?.id);
	const [name, setName] = useState(existing?.name ?? "");
	const [kind, setKind] = useState<string>(existing?.kind ?? "rekening");
	const [owner, setOwner] = useState<string>(existing ? String(existing.owner_id ?? 0) : "0");
	const [balance, setBalance] = useState(existing?.balance ?? 0);
	const [inTotal, setInTotal] = useState(existing ? !!existing.in_total : true);
	const [isWedding, setIsWedding] = useState(existing ? !!existing.is_wedding : false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function save(archive = false) {
		setBusy(true);
		setError("");
		const body = archive ? { archived: true } : { name, kind, emoji: isWedding ? "💍" : KINDS.find((k) => k[0] === kind)![2], owner_id: Number(owner) || null, initial_balance: balance, in_total: inTotal, is_wedding: isWedding };
		try {
			await api(existing ? `/wallets/${existing.id}` : "/wallets", { method: existing ? "PUT" : "POST", body });
			refresh();
			toast(archive ? "Dompet diarsipkan" : "Dompet tersimpan");
			back("/dompet");
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title={existing ? "Ubah dompet" : "Dompet baru"} left="x" />
			<Field label="Nama"><input className="input" required maxLength={30} autoFocus={!existing} placeholder="Bank Jago" value={name} onChange={(e) => setName(e.target.value)} /></Field>
			<div className="field">
				<span>Jenis</span>
				<div className="row gap-8 wrap">{KINDS.map(([k, l]) => <Chip key={k} on={k === kind} onClick={() => setKind(k)}>{l}</Chip>)}</div>
			</div>
			<div className="field">
				<span>Punya siapa</span>
				<Seg items={[...boot.users.map((u) => [String(u.id), u.name] as const), ["0", "Berdua"] as const]} value={owner} onChange={setOwner} />
			</div>
			<Field label="Saldo sekarang" hint={existing ? "Kalau diubah, selisihnya dicatat sebagai penyesuaian saldo." : undefined}><Money value={balance} onChange={setBalance} /></Field>
			<div className="card" style={{ gap: 14 }}>
				<Item icon="eye" title="Hitung di total Beranda" sub="Matikan kalau cuma mau dipantau" right={<Toggle on={inTotal} onChange={setInTotal} label="Hitung di total" />} />
				<Item icon="heart" title="Jadikan tabungan nikah" sub="Saldo dihitung sebagai dana nikah" right={<Toggle on={isWedding} onChange={setIsWedding} label="Tabungan nikah" />} />
			</div>
			<ErrorNote>{error}</ErrorNote>
			<span className="spacer" />
			<button className="btn" disabled={busy || !name.trim()}>Simpan dompet</button>
			{existing && <button type="button" className="btn ghost danger" disabled={busy} onClick={() => confirm(`Arsipkan dompet "${existing.name}"? Riwayat transaksinya tetap ada.`) && void save(true)}>Arsipkan dompet</button>}
		</form>
	);
}
