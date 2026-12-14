import { useState } from "react";
import { type Boot, api, disableLock, enableLock, go, lockEnabled, lockSupported, refresh, setAuth, toast, useQuery } from "../lib";
import { Avatar, Chip, ErrorNote, Field, Header, Icon, IconBtn, Item, Pair, Seg, Sheet, Toggle } from "../ui";

export function Settings({ boot }: { boot: Boot }) {
	async function logout() {
		if (!confirm("Keluar dari HP ini?")) return;
		await api("/auth/logout", { method: "POST" }).catch(() => {});
		refresh();
		setAuth("out");
	}
	return (
		<div className="page has-tab">
			<h1 className="t-l">Pengaturan</h1>
			<button type="button" className="card ink" style={{ flexDirection: "row", alignItems: "center", gap: 14 }} onClick={() => go("/pengaturan/profil")}>
				<Pair boot={boot} size={44} />
				<span className="col gap-2 grow">
					<span className="t-s">{boot.users.map((u) => u.name).join(" & ")}</span>
					<span className="label" style={{ opacity: 0.6 }}>{boot.users.length > 1 ? "Data dibagi berdua" : "Pasanganmu belum masuk"}</span>
				</span>
				<Icon name="right" size={18} />
			</button>
			<div className="card" style={{ gap: 14 }}>
				<Item icon="user" title="Profil" sub="Nama dan warna kamu" onClick={() => go("/pengaturan/profil")} />
				<Item icon="wallet" title="Dompet" sub={`${boot.wallets.length} dompet`} onClick={() => go("/dompet")} />
				<Item icon="tag" title="Kategori" sub={`${boot.categories.length} kategori`} onClick={() => go("/pengaturan/kategori")} />
				<Item icon="zap" title="Catat cepat" sub="Geser, ketik, suara, goyang HP" onClick={() => go("/pengaturan/catat-cepat")} />
				<Item icon="heart" title="Rencana nikah" sub={boot.wedding.enabled ? "Aktif" : "Belum diaktifkan"} onClick={() => go("/nikah/atur")} />
				<Item icon="download" title="Ekspor data" sub="CSV untuk Excel / Sheets" onClick={() => (location.href = "/api/export.csv")} />
			</div>
			<button className="btn ghost danger" onClick={() => void logout()}>Keluar dari HP ini</button>
		</div>
	);
}

const COLORS = ["ink", "accent", "warning", "expense"] as const;
export function Profile({ boot }: { boot: Boot }) {
	const me = boot.users.find((u) => u.id === boot.me)!;
	const [name, setName] = useState(me.name);
	const [color, setColor] = useState(me.color);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [lock, setLock] = useState(lockEnabled);
	async function toggleLock(on: boolean) {
		setError("");
		try {
			if (on) await enableLock(me.name);
			else disableLock();
			setLock(on);
			toast(on ? "Kunci aktif di HP ini" : "Kunci dimatikan");
		} catch {
			setError("Kunci belum bisa diaktifkan. Pastikan HP ini punya sidik jari, Face ID, atau PIN layar.");
		}
	}
	async function save() {
		setBusy(true);
		try {
			await api("/me", { method: "PUT", body: { name, color } });
			refresh();
			toast("Profil tersimpan");
		} catch (e) {
			setError((e as Error).message);
		}
		setBusy(false);
	}
	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void save())}>
			<Header title="Profil berdua" />
			{boot.users.map((u) => (
				<div key={u.id} className="card" style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
					<Avatar user={u.id === me.id ? { name, color } : u} size={56} />
					<span className="col gap-4 grow">
						<span className="t-s">{u.id === me.id ? name : u.name}</span>
						<span className="label muted">{u.email}</span>
						{u.id === me.id && <span className="tag gray" style={{ alignSelf: "flex-start" }}>Kamu</span>}
					</span>
				</div>
			))}
			{boot.users.length < 2 && <div className="note">Pasanganmu muncul di sini setelah dia masuk pakai emailnya sendiri.</div>}
			<Field label="Nama kamu"><input className="input" required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></Field>
			<div className="field">
				<span>Warna kamu</span>
				<div className="row gap-12">
					{COLORS.map((c) => (
						<button key={c} type="button" aria-label={"Warna " + c} aria-pressed={c === color} className={`avatar bg-${c}`} style={{ width: 44, height: 44, boxShadow: c === color ? "0 0 0 2px var(--bg), 0 0 0 4px var(--ink)" : undefined }} onClick={() => setColor(c)}>
							{c === color && <Icon name="check" size={20} />}
						</button>
					))}
				</div>
			</div>
			{lockSupported() && (
				<div className="card">
					<Item icon="lock" title="Kunci dengan sidik jari / Face ID" sub="Diminta tiap buka app di HP ini" right={<Toggle on={lock} onChange={(v) => void toggleLock(v)} label="Kunci app" />} />
				</div>
			)}
			<ErrorNote>{error}</ErrorNote>
			<span className="spacer" />
			<button className="btn" disabled={busy || !name.trim()}>Simpan</button>
		</form>
	);
}

const KINDS = [["expense", "Pengeluaran"], ["income", "Pemasukan"]] as const;
const EMOJIS = ["📦", "🐾", "👶", "☕", "🎮", "💇", "🧺", "🏋️", "📱", "✈️", "🙏", "💡"];
export function Categories({ boot }: { boot: Boot }) {
	const [kind, setKind] = useState<"expense" | "income">("expense");
	const [sheet, setSheet] = useState(false);
	const [name, setName] = useState("");
	const [emoji, setEmoji] = useState(EMOJIS[0]!);
	const [error, setError] = useState("");
	async function add() {
		setError("");
		try {
			await api("/categories", { body: { name, emoji, kind } });
			refresh();
			setSheet(false);
			setName("");
		} catch (e) {
			setError((e as Error).message);
		}
	}
	return (
		<div className="page">
			<Header title="Kategori" right={<IconBtn icon="plus" label="Kategori baru" onClick={() => setSheet(true)} />} />
			<Seg items={KINDS} value={kind} onChange={setKind} />
			<div className="card" style={{ gap: 14 }}>
				{boot.categories.filter((c) => c.kind === kind).map((c) => (
					<Item key={c.id} icon={c.emoji} title={c.name} sub={kind === "income" ? undefined : c.budget ? `Budget Rp ${new Intl.NumberFormat("id-ID").format(c.budget)}` : "Tanpa budget"} right={<span />} />
				))}
			</div>
			{kind === "expense" && <button className="btn ghost" onClick={() => go("/rencana/budget/atur")}>Atur budget per kategori</button>}
			{sheet && (
				<Sheet title="Kategori baru" onClose={() => setSheet(false)}>
					<div className="row gap-8 wrap">{EMOJIS.map((x) => <Chip key={x} on={x === emoji} onClick={() => setEmoji(x)}>{x}</Chip>)}</div>
					<Field label={`Nama kategori ${kind === "income" ? "pemasukan" : "pengeluaran"}`}><input className="input" autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} /></Field>
					<ErrorNote>{error}</ErrorNote>
					<button className="btn" disabled={!name.trim()} onClick={() => void add()}>Tambah</button>
				</Sheet>
			)}
		</div>
	);
}

type MotionCtor = { requestPermission?: () => Promise<"granted" | "denied"> };
export function QuickCapture() {
	const [shake, setShake] = useState(() => localStorage.getItem("shake") === "1");
	const [error, setError] = useState("");
	const { data: tok } = useQuery<{ exists: boolean; last_used_at: number | null }>("/token");
	const [token, setToken] = useState("");
	async function makeToken() {
		if (tok?.exists && !confirm("Token lama akan berhenti berfungsi. Buat yang baru?")) return;
		try {
			setToken((await api<{ token: string }>("/token", { method: "POST" })).token);
			refresh();
		} catch (e) {
			setError((e as Error).message);
		}
	}
	const ios = /iPhone|iPad/.test(navigator.userAgent);
	const hasVoice = "SpeechRecognition" in window || "webkitSpeechRecognition" in window;
	async function toggleShake(on: boolean) {
		setError("");
		if (on) {
			const M = (window as unknown as { DeviceMotionEvent?: MotionCtor }).DeviceMotionEvent;
			if (!M) return setError("HP ini tidak punya sensor gerak yang bisa dibaca browser.");
			if (M.requestPermission && (await M.requestPermission().catch(() => "denied")) !== "granted") return setError("Izin sensor gerak ditolak. Izinkan dulu di pengaturan browser.");
		}
		localStorage.setItem("shake", on ? "1" : "0");
		setShake(on);
		toast(on ? "Goyang HP aktif. Muat ulang app supaya mulai jalan." : "Goyang HP dimatikan");
	}
	return (
		<div className="page">
			<Header title="Catat cepat" />
			<div className="col gap-4">
				<h1 className="t-m">Nyatat tanpa ribet</h1>
				<p className="label muted">Cara yang jalan di {ios ? "iPhone" : "HP"} ini.</p>
			</div>
			<div className="card" style={{ gap: 16 }}>
				<Item icon="swipe" title="Geser angka di Beranda" sub="Bawah keluar, atas masuk, kiri QRIS, kanan transfer" right={<span className="tag">Aktif</span>} />
				<Item icon="edit" title="Ketik cepat" sub="“kopi 25rb gopay” langsung terisi" right={<span className="tag">Aktif</span>} />
				<Item icon="mic" title="Suara" sub={hasVoice ? "Tombol mic di layar Catat" : "Browser ini belum mendukung"} right={<span className={"tag" + (hasVoice ? "" : " gray")}>{hasVoice ? "Aktif" : "Tidak ada"}</span>} />
				<Item icon="zap" title="Goyang HP" sub="Buka layar Catat saat app terbuka" right={<Toggle on={shake} onChange={(v) => void toggleShake(v)} label="Goyang HP" />} />
				{!ios && <Item icon="plus" title="Tahan ikon app" sub="Menu cepat catat keluar / masuk" right={<span className="tag">Aktif</span>} />}
			</div>
			<ErrorNote>{error}</ErrorNote>
			<div className="card" style={{ gap: 12 }}>
				<Item icon="mic" title="Siri: “Catat pengeluaran”" sub={tok?.exists ? (tok.last_used_at ? "Aktif, sudah pernah dipakai" : "Token sudah dibuat, belum dipakai") : "Catat tanpa buka app (iPhone)"} right={<span />} />
				{token ? (
					<>
						<div className="note warn col" style={{ gap: 6 }}>
							<span className="strong">Salin token ini sekarang. Tidak ditampilkan lagi.</span>
							<code style={{ wordBreak: "break-all", fontSize: 12 }}>{token}</code>
						</div>
						<button className="btn ghost" onClick={() => void navigator.clipboard.writeText(token).then(() => toast("Token disalin"))}>Salin token</button>
					</>
				) : (
					<button className="btn ghost" onClick={() => void makeToken()}>{tok?.exists ? "Buat token baru" : "Buat token"}</button>
				)}
				<ol className="label muted" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 4 }}>
					<li>Buka app Shortcuts, buat pintasan baru bernama “Catat pengeluaran”.</li>
					<li>Tambah aksi “Minta Input” (Teks), pertanyaan: “Catat apa?”.</li>
					<li>Tambah aksi “Dapatkan Konten URL”: URL https://{location.host}/api/quick, metode POST.</li>
					<li>Di Header tambah Authorization = Bearer lalu token di atas. Di Badan Permintaan (JSON) tambah text = Input yang Diberikan.</li>
					<li>Tambah aksi “Dapatkan Nilai Kamus” untuk kunci pesan, lalu “Ucapkan Teks”.</li>
					<li>Bilang “Hey Siri, catat pengeluaran”, lalu sebut misalnya “kopi 25 ribu gopay”.</li>
				</ol>
			</div>
			<div className="note">
				<Icon name="info" size={16} />
				<span>{ios ? "Buka app dari mana saja: buat Shortcut berisi “Open URLs” ke webapp://" + location.host + ", lalu pasang di Ketuk Belakang (Pengaturan › Aksesibilitas › Sentuh)." : "Buka app dari mana saja: Pengaturan › Fitur lanjutan › Tombol samping › Tekan dua kali, lalu pilih app ini."}</span>
			</div>
		</div>
	);
}
