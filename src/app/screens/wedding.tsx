import { useState } from "react";
import { type Boot, type Ref, type Vendor, type Wedding, api, back, buzz, celebrate, fmtDate, go, kb, query, refresh, rp, short, toast, today, uploadPhoto, useCountUp, usePath, useQuery } from "../lib";
import { Avatar, Bar, Chip, Empty, ErrorNote, Field, Header, Icon, IconBtn, KV, Loading, Money, Pair, Photo, Row, Seg, Sheet } from "../ui";

const TABS = [["ringkasan", "Ringkasan"], ["vendor", "Vendor"], ["inspirasi", "Inspirasi"]] as const;
const STATUS = { kandidat: "Kandidat", survey: "Sudah survey", deal: "Pilihan kita" } as const;
const REF_CATS = ["Dekor", "Busana", "Makeup", "Foto", "Lainnya"];

export function WeddingHome({ boot, tab }: { boot: Boot; tab: string }) {
	const { data: w, error } = useQuery<Wedding>(`/wedding?today=${today()}`);
	const t = (TABS.some((x) => x[0] === tab) ? tab : "ringkasan") as (typeof TABS)[number][0];
	return (
		<div className="page has-tab">
			<div className="row between">
				<h1 className="t-l">Nikah</h1>
				<div className="row gap-12">
					<Pair boot={boot} />
					<IconBtn icon="edit" label="Atur rencana nikah" to="/nikah/atur" />
				</div>
			</div>
			<Seg items={TABS} value={t} onChange={(v) => go(v === "ringkasan" ? "/nikah" : `/nikah/${v}`, true)} />
			<ErrorNote>{error}</ErrorNote>
			{!w && !error && <Loading />}
			{w && t === "ringkasan" && <Summary w={w} />}
			{w && t === "vendor" && <VendorCats w={w} />}
			{t === "inspirasi" && <Inspiration boot={boot} />}
		</div>
	);
}

function Summary({ w }: { w: Wedding }) {
	const shortShown = useCountUp(w.short, 600);
	if (!w.total)
		return (
			<>
				<Empty emoji="💍" title="Mulai dari budget">Isi tanggal dan perkiraan budget per kategori. Dari situ app ini menghitung kurangnya berapa.</Empty>
				<button className="btn" onClick={() => go("/nikah/atur")}>Atur rencana nikah</button>
			</>
		);
	const gap = w.perMonth - (w.monthlySaving ?? 0);
	return (
		<>
			{w.date && (
				<div className="card ink row" style={{ flexDirection: "row", gap: 16, alignItems: "center", padding: "16px 20px" }}>
					<span className="t-l">{w.days! >= 0 ? `H-${w.days}` : "Selesai"}</span>
					<span className="col gap-2">
						<span className="strong">{fmtDate(w.date, { weekday: "long", day: "numeric", month: "short", year: "numeric" })}</span>
						<span className="label" style={{ opacity: 0.6 }}>{w.months > 0 ? `${w.months} bulan lagi buat nabung` : "Sudah dekat"}</span>
					</span>
				</div>
			)}
			<div className="card" style={{ gap: 10 }}>
				<KV k="Kebutuhan total">{rp(w.total)}</KV>
				<KV k="Sudah dibayar ke vendor">{rp(-w.paid)}</KV>
				<KV k="Tabungan nikah sekarang">{rp(-w.saved)}</KV>
				<div className="divider" />
				<div className="row between">
					<span className="t-m">{w.short ? "Masih kurang" : "Sudah cukup 🎉"}</span>
					<span className="t-m">{rp(shortShown)}</span>
				</div>
				<Bar value={(w.paid + w.saved) / w.total} big />
				<span className="label muted">{Math.round(((w.paid + w.saved) / w.total) * 100)}% terkumpul. Saldo ikut berubah dari dompet tabungan nikah.</span>
			</div>
			{w.short > 0 && w.months > 0 && (
				<div className="note warn col" style={{ gap: 4 }}>
					<span className="strong" style={{ fontSize: 15 }}>Perlu nabung {rp(w.perMonth)}/bulan</span>
					<span>{w.monthlySaving ? `Nabung rutin sekarang ${rp(w.monthlySaving)}/bulan. ${gap > 0 ? `Tambah ${rp(gap)} lagi biar pas di hari-H.` : "Itu sudah cukup."}` : "Belum ada nabung rutin ke tabungan nikah. Bisa diatur di Rencana › Berulang."}</span>
				</div>
			)}
			{!!w.upcoming?.length && (
				<div className="card tight" style={{ paddingTop: 14 }}>
					<span className="label strong muted">Sisa tagihan vendor</span>
					{w.upcoming.map((u) => <Row key={u.id} emoji={u.emoji} title={u.name} sub={u.category} right={rp(u.remaining)} onClick={() => go(`/nikah/vendor/${u.id}`)} />)}
				</div>
			)}
		</>
	);
}

function VendorCats({ w }: { w: Wedding }) {
	const deals = w.categories.filter((c) => c.deal_name).length;
	return (
		<>
			<div className="row between">
				<span className="strong">Budget {rp(w.total)}</span>
				<span className="tag">{deals} dari {w.categories.length} sudah deal</span>
			</div>
			<div className="card tight stagger">
				{w.categories.map((c) => (
					<Row key={c.id} emoji={c.emoji} title={c.name} tone={c.deal_name ? undefined : "muted"} right={rp(c.budget)} onClick={() => go(`/nikah/kategori/${c.id}`)}
						sub={c.deal_name ? `Deal · ${c.deal_name}${c.paid ? ` · dibayar ${short(c.paid)}` : ""}` : c.vendor_count ? `${c.vendor_count} kandidat` : "Belum ada kandidat"} />
				))}
			</div>
		</>
	);
}

export function WeddingSetup({ boot }: { boot: Boot }) {
	const w = boot.wedding;
	const [date, setDate] = useState(w.date ?? "");
	const [values, setValues] = useState<Record<number, number>>(() => Object.fromEntries(w.categories.map((c) => [c.id, c.budget])));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const total = Object.values(values).reduce((a, b) => a + b, 0);
	async function save() {
		setBusy(true);
		try {
			await api("/wedding", { method: "PUT", body: { enabled: true, date: date || undefined, budgets: w.categories.map((c) => ({ id: c.id, budget: values[c.id] ?? 0 })) } });
			refresh();
			toast("Rencana nikah tersimpan");
			back("/nikah");
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title="Atur rencana nikah" />
			<Field label="Tanggal"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
			<div className="card" style={{ gap: 6 }}>
				<span className="label muted">Total budget</span>
				<span className="t-l">{rp(total)}</span>
			</div>
			{w.categories.map((c) => (
				<Field key={c.id} label={`${c.emoji} ${c.name}`}><Money value={values[c.id] ?? 0} onChange={(n) => setValues({ ...values, [c.id]: n })} /></Field>
			))}
			{!boot.wallets.some((x) => x.is_wedding) && <div className="note warn">Belum ada dompet tabungan nikah. Tandai salah satu dompet di menu Dompet supaya saldonya ikut dihitung.</div>}
			<ErrorNote>{error}</ErrorNote>
			<button className="btn" disabled={busy}>Simpan</button>
		</form>
	);
}

function Likes({ boot, v }: { boot: Boot; v: Vendor }) {
	const both = boot.users.length > 1 && boot.users.every((u) => v.likes.includes(u.id));
	const mine = v.likes.includes(boot.me);
	return (
		<button type="button" className="row gap-8 label muted" aria-pressed={mine} aria-label={mine ? "Batal suka" : "Suka vendor ini"} onClick={(e) => (e.stopPropagation(), buzz(10), void api<{ liked: boolean }>(`/vendors/${v.id}/like`, { method: "POST" }).then((r) => (r.liked && boot.users.length > 1 && boot.users.every((u) => u.id === boot.me || v.likes.includes(u.id)) && celebrate(["💚", "❤️", "💕"]), refresh())))}>
			<Icon key={String(mine)} name="heart" size={18} className={mine ? "c-expense pop" : "faint"} />
			<span className="pair">{boot.users.filter((u) => v.likes.includes(u.id)).map((u) => <Avatar key={u.id} user={u} size={22} />)}</span>
			{both ? "Disukai berdua" : v.likes.length ? `${boot.users.find((u) => v.likes.includes(u.id))?.name} suka` : "Belum ada yang suka"}
		</button>
	);
}
const Delta = ({ v }: { v: Vendor }) => (v.budget && v.price ? <span className={"tag" + (v.price > v.budget ? " red" : "")}>{v.price > v.budget ? "Lewat" : "Hemat"} {short(v.price - v.budget)}</span> : null);
const handle = (link: string) => {
	try {
		const u = new URL(link);
		return u.hostname.includes("instagram") ? "@" + u.pathname.split("/").filter(Boolean)[0] : u.hostname.replace(/^www\./, "");
	} catch {
		return "Link";
	}
};

export function Candidates({ boot, id }: { boot: Boot; id: string }) {
	const cat = boot.wedding.categories.find((c) => String(c.id) === id);
	const { data: rows, error } = useQuery<Vendor[]>(`/vendors?category=${id}`);
	const [filter, setFilter] = useState<"all" | "both" | "survey">("all");
	const list = (rows ?? []).filter((v) => (filter === "both" ? boot.users.every((u) => v.likes.includes(u.id)) : filter === "survey" ? v.status !== "kandidat" : true));
	return (
		<div className="page has-tab" style={{ gap: 12 }}>
			<Header title={cat?.name ?? "Vendor"} sub={cat ? `BUDGET ${rp(cat.budget).toUpperCase()}` : undefined} onLeft={() => back("/nikah/vendor")} right={<IconBtn icon="plus" label="Tambah vendor" to={`/nikah/vendor-baru?cat=${id}`} />} />
			<div className="row gap-8 scroll-x">
				<Chip on={filter === "all"} onClick={() => setFilter("all")}>Semua · {rows?.length ?? 0}</Chip>
				<Chip on={filter === "both"} onClick={() => setFilter("both")}>Disukai berdua</Chip>
				<Chip on={filter === "survey"} onClick={() => setFilter("survey")}>Sudah survey</Chip>
			</div>
			<ErrorNote>{error}</ErrorNote>
			{!rows && !error && <Loading />}
			{rows?.length === 0 && (
				<>
					<Empty emoji={cat?.emoji ?? "📋"} title="Belum ada kandidat">Simpan vendor yang kalian temukan, lengkap dengan harga, link, dan foto, supaya gampang dibandingkan.</Empty>
					<button className="btn" onClick={() => go(`/nikah/vendor-baru?cat=${id}`)}>Tambah vendor</button>
				</>
			)}
			{list.map((v) => (
				<div key={v.id} className="card" style={{ gap: 8, padding: "14px 16px", cursor: "pointer" }} onClick={() => go(`/nikah/vendor/${v.id}`)}>
					<div className="row gap-8">
						<span className="strong grow">{v.name}</span>
						<span className={"tag" + (v.status === "kandidat" ? " gray" : "")}>{STATUS[v.status]}</span>
					</div>
					{v.photos.length > 0 && (
						<div className="row gap-6">
							{v.photos.slice(0, 3).map((p, i) => (
								<div key={p} className="grow" style={{ position: "relative" }}>
									<Photo id={p} h={60} />
									{i === 2 && v.photos.length > 3 && <span className="photo strong" style={{ position: "absolute", inset: 0, background: "rgba(20,20,19,.5)", color: "#fff" }}>+{v.photos.length - 3}</span>}
								</div>
							))}
						</div>
					)}
					<div className="row gap-8"><span className="t-m">{rp(v.price)}</span><Delta v={v} /></div>
					{v.package && <span className="label muted">{v.package}</span>}
					{v.last_note && <span className="label">“{v.last_note}”</span>}
					<div className="row between gap-8">
						<Likes boot={boot} v={v} />
						{v.link && <a className="label strong c-accent" href={v.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>{handle(v.link)}</a>}
					</div>
				</div>
			))}
		</div>
	);
}

export function VendorDetail({ boot, id }: { boot: Boot; id: string }) {
	const { data: v, error } = useQuery<Vendor>(`/vendors/${id}`);
	const [note, setNote] = useState("");
	const [newLink, setNewLink] = useState("");
	const [busy, setBusy] = useState(false);
	const [err, setErr] = useState("");
	if (error) return <div className="page"><Header title="Vendor" /><ErrorNote>{error}</ErrorNote></div>;
	if (!v) return <div className="page"><Header title="Vendor" /><Loading /></div>;
	const act = async (f: () => Promise<unknown>, msg?: string) => {
		setBusy(true);
		setErr("");
		try {
			await f();
			refresh();
			if (msg) toast(msg);
		} catch (e) {
			setErr((e as Error).message);
		}
		setBusy(false);
	};
	const base = { category_id: v.category_id, name: v.name, price: v.price, package: v.package, link: v.link };
	async function addPhotos(files: FileList | null) {
		if (!files?.length) return;
		await act(async () => {
			let before = 0, after = 0;
			for (const f of [...files].slice(0, 10)) {
				const r = await uploadPhoto(f, "vendor", v!.id);
				before += r.before;
				after += r.after;
			}
			toast(`Foto tersimpan (${kb(before)} → ${kb(after)})`);
		});
	}
	return (
		<div className="page" style={{ gap: 12 }}>
			<Header title={v.name} sub={v.category.toUpperCase()} right={<IconBtn icon="edit" label="Ubah vendor" to={`/nikah/vendor-baru?id=${v.id}`} />} />
			{v.photos[0] ? <a href={`/api/photos/${v.photos[0]}`} target="_blank" rel="noreferrer"><Photo id={v.photos[0]} h={170} thumb={false} style={{ borderRadius: "var(--r-lg)" }} /></a> : <Photo h={120} style={{ borderRadius: "var(--r-lg)" }} />}
			<div className="row gap-8 scroll-x">
				{v.photos.slice(1).map((p) => <a key={p} href={`/api/photos/${p}`} target="_blank" rel="noreferrer"><Photo id={p} h={60} style={{ width: 60 }} /></a>)}
				<label className="dashed" style={{ width: v.photos.length ? 60 : "100%", minHeight: 60, flexShrink: 0, cursor: "pointer" }}>
					<Icon name="plus" size={20} />{!v.photos.length && "Tambah foto portofolio"}
					<input type="file" accept="image/*" multiple hidden onChange={(e) => void addPhotos(e.target.files)} />
				</label>
			</div>
			<div className="col gap-6">
				<span className={"tag" + (v.status === "kandidat" ? " gray" : "")} style={{ alignSelf: "flex-start" }}>{STATUS[v.status]}</span>
				<div className="row gap-8"><span className="t-l">{rp(v.price)}</span><Delta v={v} /></div>
				{v.package && <span className="label muted">{v.package}</span>}
				<Likes boot={boot} v={v} />
			</div>
			<div className="card" style={{ gap: 10, padding: "14px 16px" }}>
				<span className="label strong muted">Referensi tersimpan</span>
				{[...(v.link ? [{ id: 0, label: null as string | null, url: v.link }] : []), ...(v.links ?? [])].map((l) => (
					<div key={l.id} className="row gap-8">
						<a className="row gap-8 grow" href={l.url} target="_blank" rel="noreferrer">
							<span className="emoji" style={{ width: 32, height: 32, borderRadius: 8 }}><Icon name="link" size={16} /></span>
							<span className="col grow"><span className="label strong">{l.label ?? handle(l.url)}</span><span className="caption muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.url}</span></span>
						</a>
						{l.id > 0 && <button type="button" aria-label="Hapus link" className="faint" onClick={() => void act(() => api(`/vendor-links/${l.id}`, { method: "DELETE" }))}><Icon name="x" size={16} /></button>}
					</div>
				))}
				<form className="row gap-8" onSubmit={(e) => (e.preventDefault(), newLink.trim() && void act(() => api(`/vendors/${v.id}/links`, { body: { url: newLink } })).then(() => setNewLink("")))}>
					<input className="input" style={{ height: 44 }} inputMode="url" maxLength={500} aria-label="Tambah link" placeholder="Tempel link lain (pricelist, video, TikTok)" value={newLink} onChange={(e) => setNewLink(e.target.value.trim())} />
					<button className="ibtn muted-bg" aria-label="Simpan link" disabled={busy || !newLink.trim()}><Icon name="plus" size={20} /></button>
				</form>
			</div>
			{v.status === "deal" && (
				<div className="card" style={{ gap: 10 }}>
					<KV k="Harga deal">{rp(v.price)}</KV>
					<KV k="Sudah dibayar">{rp(v.paid)}</KV>
					<KV k="Sisa">{rp(Math.max(0, v.price - v.paid))}</KV>
					{v.payments?.map((p) => <span key={p.id} className="label muted">{fmtDate(p.date)} · {p.kind?.toUpperCase()} · {rp(p.amount)}</span>)}
				</div>
			)}
			<div className="card" style={{ gap: 10, padding: "14px 16px" }}>
				<span className="label strong muted">Catatan berdua</span>
				{v.notes?.map((n) => <div key={n.id} className="row gap-8" style={{ alignItems: "flex-start" }}><Avatar user={boot.users.find((u) => u.id === n.user_id)} size={22} /><span className="label grow">{n.body}</span></div>)}
				<form className="row gap-8" onSubmit={(e) => (e.preventDefault(), note.trim() && void act(() => api(`/vendors/${v.id}/notes`, { body: { body: note } })).then(() => setNote("")))}>
					<input className="input" style={{ height: 44 }} maxLength={300} aria-label="Tulis catatan" placeholder="Tulis catatan…" value={note} onChange={(e) => setNote(e.target.value)} />
					<button className="ibtn muted-bg" aria-label="Kirim catatan" disabled={busy || !note.trim()}><Icon name="up" size={20} /></button>
				</form>
			</div>
			<ErrorNote>{err}</ErrorNote>
			<span className="spacer" />
			{v.status === "deal" ? (
				<button className="btn" disabled={busy || v.paid >= v.price} onClick={() => go(`/catat?vendor=${v.id}`)}>{v.paid >= v.price ? "Sudah lunas" : "Catat pembayaran"}</button>
			) : (
				<>
					<button className="btn" disabled={busy} onClick={() => void act(() => api(`/vendors/${v.id}`, { method: "PUT", body: { ...base, status: "deal" } }).then(() => celebrate(["🎉", "💍", "✨", "🥂"])), "Jadi pilihan kalian 🎉")}>Jadikan pilihan kita</button>
					{v.status === "kandidat" && <button className="btn ghost" disabled={busy} onClick={() => void act(() => api(`/vendors/${v.id}`, { method: "PUT", body: { ...base, status: "survey" } }), "Ditandai sudah survey")}>Tandai sudah survey</button>}
				</>
			)}
		</div>
	);
}

export function VendorForm({ boot }: { boot: Boot }) {
	const q = query(usePath());
	const editId = q.get("id");
	const { data: v } = useQuery<Vendor>(editId ? `/vendors/${editId}` : null);
	if (editId && !v) return <div className="page"><Header title="Vendor" left="x" /><Loading /></div>;
	return <VendorFormInner boot={boot} v={v} cat={Number(q.get("cat")) || boot.wedding.categories[0]?.id || 0} />;
}
function VendorFormInner({ boot, v, cat }: { boot: Boot; v?: Vendor; cat: number }) {
	const [category, setCategory] = useState(v?.category_id ?? cat);
	const [name, setName] = useState(v?.name ?? "");
	const [price, setPrice] = useState(v?.price ?? 0);
	const [pkg, setPkg] = useState(v?.package ?? "");
	const [link, setLink] = useState(v?.link ?? "");
	const [status, setStatus] = useState<Vendor["status"]>(v?.status ?? "kandidat");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function save() {
		setBusy(true);
		setError("");
		try {
			const body = { category_id: category, name, price, package: pkg, link, status };
			const r = v ? (await api(`/vendors/${v.id}`, { method: "PUT", body }), { id: v.id }) : await api<{ id: number }>("/vendors", { body });
			refresh();
			toast("Vendor tersimpan");
			go(`/nikah/vendor/${r.id}`, true);
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	async function remove() {
		if (!confirm(`Hapus vendor "${v!.name}" beserta foto dan catatannya?`)) return;
		await api(`/vendors/${v!.id}`, { method: "DELETE" });
		refresh();
		go(`/nikah/kategori/${v!.category_id}`, true);
	}
	return (
		<form className="page" style={{ gap: 14 }} onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title={v ? "Ubah vendor" : "Vendor baru"} left="x" />
			<Field label="Kategori">
				<select className="input" value={category} onChange={(e) => setCategory(Number(e.target.value))}>{boot.wedding.categories.map((c) => <option key={c.id} value={c.id}>{c.emoji} {c.name}</option>)}</select>
			</Field>
			<Field label="Nama vendor"><input className="input" required maxLength={60} autoFocus={!v} value={name} onChange={(e) => setName(e.target.value)} /></Field>
			<Field label="Harga paket"><Money value={price} onChange={setPrice} /></Field>
			<Field label="Isi paket"><input className="input" maxLength={160} placeholder="8 jam · 2 fotografer + video" value={pkg} onChange={(e) => setPkg(e.target.value)} /></Field>
			<Field label="Link" hint="Instagram, website, atau link pricelist."><div className="input"><Icon name="link" size={20} className="muted" /><input inputMode="url" maxLength={500} placeholder="instagram.com/namavendor" value={link} onChange={(e) => setLink(e.target.value.trim())} /></div></Field>
			<div className="field"><span>Status</span><div className="row gap-8 wrap">{(Object.keys(STATUS) as Vendor["status"][]).map((s) => <Chip key={s} on={s === status} onClick={() => setStatus(s)}>{s === "deal" ? "Deal" : STATUS[s]}</Chip>)}</div></div>
			{!v && <p className="label faint">Foto portofolio bisa ditambah setelah vendor disimpan.</p>}
			<ErrorNote>{error}</ErrorNote>
			<span className="spacer" />
			<button className="btn" disabled={busy || !name.trim()}>Simpan vendor</button>
			{v && <button type="button" className="btn ghost danger" onClick={() => void remove()}>Hapus vendor</button>}
		</form>
	);
}

function Inspiration({ boot }: { boot: Boot }) {
	const { data: refs, error } = useQuery<Ref[]>("/refs");
	const [filter, setFilter] = useState("");
	const [sheet, setSheet] = useState(false);
	const list = (refs ?? []).filter((r) => !filter || r.category === filter);
	async function remove(r: Ref) {
		if (!confirm(`Hapus referensi "${r.title}"?`)) return;
		await api(`/refs/${r.id}`, { method: "DELETE" });
		refresh();
	}
	return (
		<>
			<div className="row gap-8 scroll-x">
				<Chip on={!filter} onClick={() => setFilter("")}>Semua · {refs?.length ?? 0}</Chip>
				{REF_CATS.map((c) => <Chip key={c} on={filter === c} onClick={() => setFilter(c)}>{c}</Chip>)}
			</div>
			<ErrorNote>{error}</ErrorNote>
			<div className="masonry">
				<button type="button" className="dashed col" style={{ minHeight: 104, padding: 12 }} onClick={() => setSheet(true)}>
					<Icon name="plus" size={22} />
					<span className="label strong muted center">Tempel link atau upload foto</span>
				</button>
				{list.map((r) => (
					<div key={r.id} className="col gap-6">
						{r.photo ? <a href={r.link ?? `/api/photos/${r.photo}`} target="_blank" rel="noreferrer"><div className="photo"><img src={`/api/photos/${r.photo}?thumb=1`} alt={r.title} loading="lazy" style={{ height: "auto" }} /></div></a> : <a className="photo" style={{ height: 96 }} href={r.link ?? "#"} target="_blank" rel="noreferrer"><Icon name="link" size={22} /></a>}
						<span className="label strong">{r.title}</span>
						<button type="button" className="row gap-6 caption muted" onClick={() => void remove(r)} aria-label={`Hapus ${r.title}`}>
							<Avatar user={boot.users.find((u) => u.id === r.user_id)} size={18} /> {r.category} · hapus
						</button>
					</div>
				))}
			</div>
			{sheet && <RefSheet onClose={() => setSheet(false)} />}
		</>
	);
}

function RefSheet({ onClose }: { onClose: () => void }) {
	const [title, setTitle] = useState("");
	const [category, setCategory] = useState(REF_CATS[0]!);
	const [link, setLink] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	async function save() {
		if (!file && !link) return setError("Pilih foto atau tempel link dulu");
		setBusy(true);
		setError("");
		try {
			const r = await api<{ id: number }>("/refs", { body: { title, category, link } });
			let msg = "Referensi tersimpan";
			if (file) {
				const c = await uploadPhoto(file, "ref", r.id).catch(async (e: Error) => {
					await api(`/refs/${r.id}`, { method: "DELETE" });
					throw e;
				});
				msg = `Tersimpan (${kb(c.before)} → ${kb(c.after)})`;
			}
			refresh();
			toast(msg);
			onClose();
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	return (
		<Sheet title="Simpan referensi" onClose={onClose}>
			<label className="dashed" style={{ minHeight: 84, cursor: "pointer" }}>
				<Icon name="image" size={22} />
				<span className="label strong">{file ? `${file.name.slice(0, 24)} · ${kb(file.size)}` : "Pilih foto atau screenshot"}</span>
				<input type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
			</label>
			<Field label="Link (opsional)"><div className="input"><Icon name="link" size={20} className="muted" /><input inputMode="url" maxLength={500} placeholder="Tempel link Instagram, TikTok, Pinterest" value={link} onChange={(e) => setLink(e.target.value.trim())} /></div></Field>
			<Field label="Judul"><input className="input" required maxLength={60} placeholder="Pelaminan rustic" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
			<div className="field"><span>Kategori</span><div className="row gap-8 wrap">{REF_CATS.map((c) => <Chip key={c} on={c === category} onClick={() => setCategory(c)}>{c}</Chip>)}</div></div>
			<p className="label faint">Foto dikecilkan otomatis ke WebP sebelum di-upload supaya hemat kuota.</p>
			<ErrorNote>{error}</ErrorNote>
			<button className="btn" disabled={busy || !title.trim()} onClick={() => void save()}>{busy ? "Menyimpan…" : "Simpan"}</button>
		</Sheet>
	);
}
