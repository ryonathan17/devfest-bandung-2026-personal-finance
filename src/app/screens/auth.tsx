import { useEffect, useRef, useState } from "react";
import { type Boot, api, refresh, rp, setAuth, today } from "../lib";
import { ErrorNote, Field, Header, Icon, Money, Row, Toggle } from "../ui";

export function Login() {
	const [email, setEmail] = useState("");
	const [step, setStep] = useState<"email" | "code">("email");
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [wait, setWait] = useState(0);
	const [devCode, setDevCode] = useState("");
	const first = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (wait <= 0) return;
		const t = setTimeout(() => setWait(wait - 1), 1000);
		return () => clearTimeout(t);
	}, [wait]);

	async function request() {
		setBusy(true);
		setError("");
		try {
			const r = await api<{ wait: number; devCode?: string }>("/auth/request", { body: { email } });
			setWait(r.wait);
			setDevCode(r.devCode ?? "");
			setCode("");
			setStep("code");
			setTimeout(() => first.current?.focus(), 50);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	}
	async function verify(c = code) {
		if (c.length !== 6 || busy) return;
		setBusy(true);
		setError("");
		try {
			await api("/auth/verify", { body: { email, code: c } });
			refresh();
			setAuth("loading");
		} catch (e) {
			setError((e as Error).message);
			setCode("");
			first.current?.focus();
		} finally {
			setBusy(false);
		}
	}

	if (step === "email")
		return (
			<form className="page" onSubmit={(e) => (e.preventDefault(), void request())}>
				<div className="col gap-16 grow" style={{ justifyContent: "center" }}>
					<span className="pair" aria-hidden="true">
						<span className="avatar bg-ink" style={{ width: 56, height: 56 }} />
						<span className="avatar bg-accent" style={{ width: 56, height: 56, marginLeft: -18, boxShadow: "0 0 0 3px var(--bg)" }} />
					</span>
					<div className="col gap-6">
						<h1 className="t-l">
							Uang kita,
							<br />
							satu tempat.
						</h1>
						<p className="muted">Cuma buat kalian berdua. Masuk pakai email, tanpa password.</p>
					</div>
				</div>
				<ErrorNote>{error}</ErrorNote>
				<Field label="Email">
					<div className="input">
						<Icon name="mail" size={20} className="muted" />
						<input type="email" autoComplete="email" inputMode="email" required placeholder="nama@email.com" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
					</div>
				</Field>
				<button className="btn" disabled={busy || !email}>
					{busy ? "Mengirim…" : "Kirim kode masuk"}
				</button>
				<p className="label faint center row gap-8" style={{ justifyContent: "center" }}>
					<Icon name="lock" size={16} /> Hanya 2 email terdaftar yang bisa masuk
				</p>
			</form>
		);

	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), void verify())}>
			<Header title="" onLeft={() => setStep("email")} />
			<div className="col gap-6" style={{ paddingTop: 16 }}>
				<h1 className="t-l">Cek email kamu</h1>
				<p className="muted">Kalau {email} terdaftar, kode 6 angka sudah dikirim ke sana. Berlaku 10 menit.</p>
			</div>
			<div className="otp">
				<input
					ref={first}
					aria-label="Kode 6 angka"
					inputMode="numeric"
					autoComplete="one-time-code"
					maxLength={6}
					value={code}
					style={{ letterSpacing: "0.5em", textIndent: "0.5em" }}
					onChange={(e) => {
						const v = e.target.value.replace(/\D/g, "").slice(0, 6);
						setCode(v);
						if (v.length === 6) void verify(v);
					}}
				/>
			</div>
			{devCode && <div className="note warn">Mode pengembangan: kode kamu {devCode}. Di versi online kode dikirim lewat email.</div>}
			<ErrorNote>{error}</ErrorNote>
			<p className="label muted">
				Belum dapat kodenya?{" "}
				<button type="button" className="strong" style={{ color: wait ? "var(--ink-faint)" : "var(--ink)" }} disabled={wait > 0 || busy} onClick={() => void request()}>
					Kirim ulang{wait > 0 ? ` (${wait} dtk)` : ""}
				</button>
			</p>
			<span className="spacer" />
			<button className="btn" disabled={busy || code.length !== 6}>
				{busy ? "Memeriksa…" : "Masuk"}
			</button>
			<p className="label faint center">Tetap masuk di HP ini selama 30 hari</p>
		</form>
	);
}

const COLORS = ["ink", "accent", "warning", "expense"] as const;
const STARTER = [
	{ name: "Rekening", kind: "rekening", emoji: "🏦", mine: true },
	{ name: "E-wallet", kind: "ewallet", emoji: "📱", mine: false },
	{ name: "Tunai", kind: "tunai", emoji: "💵", mine: false },
];

export function Onboarding({ boot }: { boot: Boot }) {
	const me = boot.users.find((u) => u.id === boot.me)!;
	const [step, setStep] = useState(1);
	const [name, setName] = useState(me.name);
	const [color, setColor] = useState(me.color);
	const [wallets, setWallets] = useState(STARTER.map((w) => ({ ...w, balance: 0 })));
	const [wedding, setWedding] = useState(true);
	const [date, setDate] = useState("");
	const [saving, setSaving] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const hasData = boot.wallets.length > 0; // pasangan sudah mengisi lebih dulu

	async function finish() {
		setBusy(true);
		setError("");
		try {
			if (!hasData) {
				for (const w of wallets.filter((w) => w.name.trim()))
					await api("/wallets", { body: { name: w.name.trim() + (w.mine ? " " + name : ""), kind: w.kind, emoji: w.emoji, owner_id: w.mine ? boot.me : null, initial_balance: w.balance } });
				if (wedding) {
					await api("/wallets", { body: { name: "Tabungan nikah", kind: "tabungan", emoji: "💍", owner_id: null, initial_balance: saving, is_wedding: true } });
					await api("/wedding", { method: "PUT", body: { enabled: true, date: date || undefined } });
				}
			}
			await api("/me", { method: "PUT", body: { name, color } });
			refresh();
		} catch (e) {
			setError((e as Error).message);
			setBusy(false);
		}
	}
	const last = hasData ? 1 : 3;
	const next = () => (step === last ? void finish() : setStep(step + 1));
	const total = wallets.reduce((a, w) => a + w.balance, 0) + (wedding ? saving : 0);

	return (
		<form className="page" onSubmit={(e) => (e.preventDefault(), next())}>
			<div className="row gap-6">
				{Array.from({ length: last }, (_, i) => (
					<span key={i} className="grow" style={{ height: 4, borderRadius: 2, background: i < step ? "var(--ink)" : "var(--line)" }} />
				))}
			</div>
			{step === 1 && (
				<>
					<div className="col gap-6" style={{ paddingTop: 8 }}>
						<h1 className="t-l">Kenalan dulu</h1>
						<p className="muted">Nama dan warna ini muncul di tiap transaksi yang kamu catat.</p>
					</div>
					<Field label="Nama kamu">
						<input className="input" required maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
					</Field>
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
					{hasData && <div className="note ok">Pasanganmu sudah menyiapkan dompetnya. Kamu langsung lihat data yang sama.</div>}
				</>
			)}
			{step === 2 && (
				<>
					<div className="col gap-6" style={{ paddingTop: 8 }}>
						<h1 className="t-l">Uang kalian ada di mana?</h1>
						<p className="muted">Isi saldo sekarang supaya total di Beranda langsung benar. Dompet lain bisa ditambah nanti.</p>
					</div>
					{wallets.map((w, i) => (
						<Field key={i} label={`${w.emoji} ${w.name}${w.mine ? " " + name : ""}`}>
							<Money value={w.balance} onChange={(n) => setWallets(wallets.map((x, j) => (j === i ? { ...x, balance: n } : x)))} />
						</Field>
					))}
				</>
			)}
			{step === 3 && (
				<>
					<div className="col gap-6" style={{ paddingTop: 8 }}>
						<h1 className="t-l">Lagi nyiapin sesuatu?</h1>
						<p className="muted">Kalau iya, app ini bantu hitung kurangnya berapa.</p>
					</div>
					<div className="card">
						<Row emoji="💍" title="Kami lagi nyiapin nikah" sub="Munculkan tab Nikah" right={<Toggle on={wedding} onChange={setWedding} label="Mode nikah" />} />
					</div>
					{wedding && (
						<>
							<Field label="Tanggal" hint="Boleh dikosongkan dulu.">
								<input className="input" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
							</Field>
							<Field label="Tabungan nikah sekarang" hint="Dibuat sebagai dompet sendiri dan dihitung sebagai dana nikah.">
								<Money value={saving} onChange={setSaving} />
							</Field>
						</>
					)}
				</>
			)}
			<ErrorNote>{error}</ErrorNote>
			<span className="spacer" />
			{step > 1 && (
				<div className="row between">
					<span className="muted">Total sekarang</span>
					<span className="t-m">{rp(total)}</span>
				</div>
			)}
			<button className="btn" disabled={busy || !name.trim()}>
				{busy ? "Menyimpan…" : step === last ? "Selesai" : "Lanjut"}
			</button>
		</form>
	);
}
