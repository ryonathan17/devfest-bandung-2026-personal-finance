import { useState } from "react";
import { type Boot, type Goal, type Recurring, type Summary, addMonths, api, back, celebrate, fmtDate, fmtMonth, go, monthsUntil, refresh, roundUp, rp, thisMonth, toast, today, useQuery } from "../lib";
import { Bar, Chip, Empty, ErrorNote, Field, Header, Icon, IconBtn, Item, Loading, Money, Row, Seg, Sheet, Toggle } from "../ui";

const TABS = [["budget", "Budget"], ["goals", "Goals"], ["berulang", "Berulang"]] as const;
type Tab = (typeof TABS)[number][0];
const ADD: Record<Tab, string> = { budget: "/rencana/budget/atur", goals: "/goal/baru", berulang: "/berulang/baru" };

export function Plan({ boot, tab }: { boot: Boot; tab: string }) {
	const t = (TABS.some((x) => x[0] === tab) ? tab : "budget") as Tab;
	return (
		<div className="page has-tab">
			<div className="row between">
				<h1 className="t-l">Rencana</h1>
				<IconBtn icon={t === "budget" ? "edit" : "plus"} label={t === "budget" ? "Atur budget" : "Tambah"} to={ADD[t]} />
			</div>
			<Seg items={TABS} value={t} onChange={(v) => go(`/rencana/${v}`, true)} />
			{t === "budget" && <Budget />}
			{t === "goals" && <Goals boot={boot} />}
			{t === "berulang" && <RecurringList />}
		</div>
	);
}

function Budget() {
	const ym = thisMonth();
	const { data: s, error } = useQuery<Summary>(`/summary?month=${ym}`);
	if (error) return <ErrorNote>{error}</ErrorNote>;
	if (!s) return <Loading />;
	const cats = s.categories.filter((c) => c.budget);
	if (!cats.length)
		return (
			<>
				<Empty emoji="🎯" title="Belum ada budget">Tentukan batas pengeluaran per kategori supaya kelihatan sisa uang bulan ini.</Empty>
				<button className="btn" onClick={() => go(ADD.budget)}>Atur budget</button>
			</>
		);
	const total = cats.reduce((a, c) => a + c.budget!, 0);
	const used = cats.reduce((a, c) => a + c.spent, 0);
	const now = new Date();
	const left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
	return (
		<>
			<div className="card" style={{ gap: 10 }}>
				<div className="row between">
					<span className="label muted">Budget {fmtMonth(ym)}</span>
					<span className="tag gray">Sisa {left} hari</span>
				</div>
				<span className={"t-m" + (used > total ? " c-expense" : "")}>{used > total ? `Lewat ${rp(used - total)}` : `${rp(total - used)} tersisa`}</span>
				<Bar value={used / total} color={used > total ? "expense" : "ink"} big />
				<span className="label muted">Terpakai {rp(used)} dari {rp(total)}</span>
			</div>
			<div className="card" style={{ gap: 16 }}>
				{cats.map((c) => {
					const r = c.spent / c.budget!;
					return (
						<div key={c.id} className="col gap-8">
							<div className="row gap-8">
								<span>{c.emoji}</span>
								<span className="strong grow">{c.name}</span>
								<span className={"label strong " + (r > 1 ? "c-expense" : "muted")}>{r > 1 ? `Lewat ${rp(c.spent - c.budget!)}` : `${rp(c.spent).slice(3)} / ${rp(c.budget!).slice(3)}`}</span>
							</div>
							<Bar value={r} color={r > 1 ? "expense" : r > 0.85 ? "warning" : "accent"} />
						</div>
					);
				})}
			</div>
		</>
	);
}

export function BudgetEdit({ boot }: { boot: Boot }) {
	const cats = boot.categories.filter((c) => c.kind === "expense");
	const [values, setValues] = useState<Record<number, number>>(() => Object.fromEntries(cats.map((c) => [c.id, c.budget ?? 0])));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const total = Object.values(values).reduce((a, b) => a + b, 0);
	async function save() {
		setBusy(true);
		try {
			await api("/budgets", { method: "PUT", body: { items: cats.map((c) => ({ id: c.id, budget: values[c.id] || null })) } });
			refresh();
			toast("Budget tersimpan");
			back("/rencana/budget");
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title="Atur budget" sub="BERLAKU TIAP BULAN" />
			<div className="card" style={{ gap: 6 }}>
				<span className="label muted">Total budget per bulan</span>
				<span className="t-l">{rp(total)}</span>
			</div>
			{cats.map((c) => (
				<Field key={c.id} label={`${c.emoji} ${c.name}`}>
					<Money value={values[c.id] ?? 0} onChange={(n) => setValues({ ...values, [c.id]: n })} />
				</Field>
			))}
			<p className="label faint">Kosongkan kategori yang tidak mau dibatasi.</p>
			<ErrorNote>{error}</ErrorNote>
			<button className="btn" disabled={busy}>Simpan budget</button>
		</form>
	);
}

function Goals({ boot }: { boot: Boot }) {
	const { data: goals, error } = useQuery<Goal[]>("/goals");
	if (error) return <ErrorNote>{error}</ErrorNote>;
	if (!goals) return <Loading />;
	const w = boot.wedding;
	const total = boot.wallets.filter((x) => x.in_total).reduce((a, x) => a + x.balance, 0);
	const set = goals.reduce((a, g) => a + Math.min(g.saved, g.target), 0) + (w.enabled ? w.saved : 0);
	return (
		<>
			<div className="row gap-12">
				{([["Disisihkan", set], ["Bebas dipakai", total - set]] as const).map(([l, v]) => (
					<div key={l} className="card grow" style={{ padding: 14, gap: 2 }}>
						<span className="label muted">{l}</span>
						<span className="t-s">{rp(v)}</span>
					</div>
				))}
			</div>
			{w.enabled && w.total > 0 && (
				<button type="button" className="card" style={{ gap: 10 }} onClick={() => go("/nikah")}>
					<div className="row gap-8">
						<span style={{ fontSize: 18 }}>💍</span>
						<span className="strong grow">Dana nikah</span>
						{w.date && <span className="tag gray">{fmtDate(w.date, { month: "short", year: "numeric" })}</span>}
					</div>
					<div className="row gap-6" style={{ alignItems: "baseline" }}>
						<span className="t-m">{rp(w.paid + w.saved)}</span>
						<span className="label muted">/ {rp(w.total)}</span>
					</div>
					<Bar value={(w.paid + w.saved) / w.total} big />
					<span className="label muted">{Math.round(((w.paid + w.saved) / w.total) * 100)}% · kurang {rp(w.short)}{w.short > 0 && w.months > 0 ? ` · ${rp(w.perMonth)}/bln` : ""}</span>
					<span className="row gap-6"><span className="tag">Terhubung ke Nikah</span><span className="caption muted">Tabungan {rp(w.saved)} + dibayar {rp(w.paid)}</span></span>
				</button>
			)}
			{goals.map((g) => {
				const left = Math.max(0, g.target - g.saved);
				return (
					<button key={g.id} type="button" className="card" style={{ gap: 10 }} onClick={() => go(`/goal/${g.id}`)}>
						<div className="row gap-8">
							<span style={{ fontSize: 18 }}>{g.emoji}</span>
							<span className="strong grow">{g.name}</span>
							<span className="tag gray">{fmtMonth(g.target_date, false)}</span>
						</div>
						<div className="row gap-6" style={{ alignItems: "baseline" }}>
							<span className="t-m">{rp(g.saved)}</span>
							<span className="label muted">/ {rp(g.target)}</span>
						</div>
						<Bar value={g.saved / g.target} big />
						<span className="label muted">{Math.round((g.saved / g.target) * 100)}%{left ? ` · kurang ${rp(left)} · ${rp(roundUp(left / monthsUntil(g.target_date)))}/bln` : " · tercapai 🎉"}</span>
					</button>
				);
			})}
			{goals.length === 0 && !w.enabled && <Empty emoji="🎯" title="Belum ada goal">Buat target nabung, misalnya dana darurat atau liburan.</Empty>}
		</>
	);
}

const EMOJIS = ["🎯", "🛟", "💻", "🏝️", "🚗", "🏠", "📱", "🎓", "🎁", "✈️"];

export function GoalForm() {
	const [name, setName] = useState("");
	const [emoji, setEmoji] = useState(EMOJIS[0]!);
	const [target, setTarget] = useState(0);
	const [date, setDate] = useState(addMonths(thisMonth(), 6));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function save() {
		setBusy(true);
		try {
			await api("/goals", { body: { name, emoji, target, target_date: date } });
			refresh();
			toast("Goal dibuat");
			back("/rencana/goals");
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title="Goal baru" left="x" />
			<div className="row gap-8 scroll-x">{EMOJIS.map((x) => <Chip key={x} on={x === emoji} onClick={() => setEmoji(x)}>{x}</Chip>)}</div>
			<Field label="Nama goal"><input className="input" required maxLength={30} autoFocus placeholder="Liburan Bali" value={name} onChange={(e) => setName(e.target.value)} /></Field>
			<Field label="Target"><Money value={target} onChange={setTarget} /></Field>
			<Field label="Tercapai pada"><input className="input" type="month" required min={addMonths(thisMonth(), 1)} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
			{target > 0 && date && (
				<div className="note ok col" style={{ gap: 4 }}>
					<span className="strong" style={{ fontSize: 15 }}>Perlu nabung {rp(roundUp(target / monthsUntil(date)))}/bulan</span>
					<span>Selama {monthsUntil(date)} bulan sampai {fmtMonth(date)}.</span>
				</div>
			)}
			<ErrorNote>{error}</ErrorNote>
			<span className="spacer" />
			<button className="btn" disabled={busy || !name.trim() || !target}>Buat goal</button>
		</form>
	);
}

export function GoalDetail({ id }: { id: string }) {
	const { data: g, error } = useQuery<Goal>(`/goals/${id}`);
	const [sheet, setSheet] = useState(false);
	const [amount, setAmount] = useState(0);
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState("");
	if (error) return <div className="page"><Header title="Goal" /><ErrorNote>{error}</ErrorNote></div>;
	if (!g) return <div className="page"><Header title="Goal" /><Loading /></div>;
	const left = Math.max(0, g.target - g.saved);
	async function add() {
		setBusy(true);
		try {
			await api(`/goals/${id}/contribs`, { body: { amount, date: today() } });
			refresh();
			setSheet(false);
			if (g!.saved < g!.target && g!.saved + amount >= g!.target) (celebrate(), toast(`${g!.name} tercapai! 🎉`));
			else toast("Tabungan goal bertambah");
			setAmount(0);
		} catch (e) {
			setErr((e as Error).message);
		}
		setBusy(false);
	}
	async function remove() {
		if (!confirm(`Hapus goal "${g!.name}" beserta riwayat nabungnya?`)) return;
		await api(`/goals/${id}`, { method: "DELETE" });
		refresh();
		back("/rencana/goals");
	}
	return (
		<div className="page">
			<Header title={g.name} right={<IconBtn icon="trash" label="Hapus goal" onClick={() => void remove()} />} />
			<div className="col gap-8" style={{ alignItems: "center", paddingTop: 8 }}>
				<span style={{ fontSize: 36 }}>{g.emoji}</span>
				<span className="t-amount">{rp(g.saved)}</span>
				<span className="label muted">dari {rp(g.target)} · target {fmtMonth(g.target_date)}</span>
				<div style={{ width: "100%" }}><Bar value={g.saved / g.target} big /></div>
			</div>
			<div className="row gap-12">
				{([["Kurang", left], ["Per bulan", left ? roundUp(left / monthsUntil(g.target_date)) : 0]] as const).map(([l, v]) => (
					<div key={l} className="card grow" style={{ padding: 14, gap: 2 }}>
						<span className="label muted">{l}</span>
						<span className="t-s">{rp(v)}</span>
					</div>
				))}
			</div>
			<span className="label strong muted">Riwayat nabung</span>
			{g.contribs?.length ? (
				<div className="card tight">{g.contribs.map((c) => <Row key={c.id} emoji="💰" title={c.note ?? "Nabung"} sub={`${fmtDate(c.date)} · ${c.user}`} right={"+" + rp(c.amount)} tone="income" />)}</div>
			) : (
				<span className="label muted">Belum ada. Catat tiap kali kalian menyisihkan uang buat goal ini.</span>
			)}
			<p className="label faint">Goal ini pencatatan alokasi saja, saldo dompet tidak berubah.</p>
			<span className="spacer" />
			<button className="btn" onClick={() => setSheet(true)}>Nabung sekarang</button>
			{sheet && (
				<Sheet title="Nabung buat goal ini" onClose={() => setSheet(false)}>
					<Money value={amount} onChange={setAmount} autoFocus />
					<ErrorNote>{err}</ErrorNote>
					<button className="btn" disabled={busy || !amount} onClick={() => void add()}>Simpan</button>
				</Sheet>
			)}
		</div>
	);
}

function RecurringList() {
	const { data: rows, error } = useQuery<Recurring[]>("/recurring");
	if (error) return <ErrorNote>{error}</ErrorNote>;
	if (!rows) return <Loading />;
	if (!rows.length) return <Empty emoji="🔁" title="Belum ada yang berulang">Tambah tagihan bulanan, gaji, atau nabung rutin.</Empty>;
	const day = new Date().getDate();
	const bills = rows.filter((r) => r.type === "expense");
	const others = rows.filter((r) => r.type !== "expense");
	const next = [...bills].sort((a, b) => ((a.day - day + 31) % 31) - ((b.day - day + 31) % 31))[0];
	const nextIn = next ? (next.day - day + 31) % 31 : 0;
	async function remove(r: Recurring) {
		if (!confirm(`Hentikan "${r.title}"?`)) return;
		await api(`/recurring/${r.id}`, { method: "DELETE" });
		refresh();
	}
	const row = (r: Recurring) => <Row key={r.id} emoji={r.emoji} title={r.title} sub={`Tiap tgl ${r.day} · ${r.type === "transfer" ? `ke ${r.to_wallet}` : r.wallet}${r.auto ? " · otomatis" : ""}`} right={(r.type === "income" ? "+" : r.type === "expense" ? "−" : "") + rp(r.amount)} tone={r.type === "income" ? "income" : r.type === "transfer" ? "muted" : undefined} onClick={() => void remove(r)} />;
	return (
		<>
			<div className="card" style={{ gap: 10 }}>
				<span className="label muted">Tagihan rutin per bulan</span>
				<span className="t-m">{rp(bills.reduce((a, r) => a + r.amount, 0))}</span>
				{next && <div className="note warn"><Icon name="bell" size={16} /><span className="strong">{next.title} jatuh tempo {nextIn === 0 ? "hari ini" : `${nextIn} hari lagi`}</span></div>}
			</div>
			{bills.length > 0 && <><span className="label strong muted">Tagihan</span><div className="card tight">{bills.map(row)}</div></>}
			{others.length > 0 && <><span className="label strong muted">Masuk & nabung</span><div className="card tight">{others.map(row)}</div></>}
			<p className="label faint">Ketuk salah satu untuk menghentikannya.</p>
		</>
	);
}

const RTYPES = [["expense", "Tagihan"], ["income", "Pemasukan"], ["transfer", "Nabung"]] as const;

export function RecurringForm({ boot }: { boot: Boot }) {
	const [type, setType] = useState<Recurring["type"]>("expense");
	const [title, setTitle] = useState("");
	const [amount, setAmount] = useState(0);
	const [day, setDay] = useState(1);
	const [wallet, setWallet] = useState(boot.wallets[0]?.id ?? 0);
	const [to, setTo] = useState(boot.wallets.find((w) => w.is_wedding)?.id ?? 0);
	const [auto, setAuto] = useState(true);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const cat = boot.categories.find((c) => (type === "income" ? c.kind === "income" && c.name === "Gaji" : c.kind === "expense" && c.name === "Tagihan"));
	async function save() {
		setBusy(true);
		try {
			await api("/recurring", { body: { type, title, emoji: type === "income" ? "💰" : type === "transfer" ? "🐷" : "🧾", amount, day, wallet_id: wallet, to_wallet_id: type === "transfer" ? to : null, category_id: type === "transfer" ? null : (cat?.id ?? null), auto, start_date: today() } });
			refresh();
			toast("Transaksi berulang tersimpan");
			back("/rencana/berulang");
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	const select = (value: number, onChange: (n: number) => void) => (
		<select className="input" value={value} onChange={(e) => onChange(Number(e.target.value))}>
			{boot.wallets.map((w) => <option key={w.id} value={w.id}>{w.emoji} {w.name}</option>)}
		</select>
	);
	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title="Transaksi berulang" left="x" />
			<Seg items={RTYPES} value={type} onChange={setType} />
			<Field label="Nama"><input className="input" required maxLength={40} autoFocus placeholder={type === "income" ? "Gaji" : type === "transfer" ? "Nabung nikah" : "Listrik"} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
			<Field label="Nominal"><Money value={amount} onChange={setAmount} /></Field>
			<Field label="Tiap bulan tanggal" hint="Kalau bulannya lebih pendek, dipakai tanggal terakhir bulan itu.">
				<input className="input" type="number" inputMode="numeric" min={1} max={31} required value={day} onChange={(e) => setDay(Math.max(1, Math.min(31, Number(e.target.value) || 1)))} />
			</Field>
			<Field label={type === "income" ? "Masuk ke dompet" : "Dari dompet"}>{select(wallet, setWallet)}</Field>
			{type === "transfer" && <Field label="Ke dompet">{select(to, setTo)}</Field>}
			<div className="card"><Item icon="zap" title="Catat otomatis" sub="Masuk Riwayat sendiri mulai jatuh tempo berikutnya" right={<Toggle on={auto} onChange={setAuto} label="Catat otomatis" />} /></div>
			<ErrorNote>{error}</ErrorNote>
			<span className="spacer" />
			<button className="btn" disabled={busy || !title.trim() || !amount || !wallet}>Simpan</button>
		</form>
	);
}
