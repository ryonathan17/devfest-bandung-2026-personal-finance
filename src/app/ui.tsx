import { type CSSProperties, type ReactNode, useEffect } from "react";
import { type Boot, type Tx, back, go, hideToast, rp, signed, usePath, useStore } from "./lib";

const ICONS: Record<string, string> = {
	left: '<path d="m15 6-6 6 6 6"/>',
	right: '<path d="m9 6 6 6-6 6"/>',
	cdown: '<path d="m6 9 6 6 6-6"/>',
	plus: '<path d="M12 5v14M5 12h14"/>',
	x: '<path d="M6 6l12 12M18 6 6 18"/>',
	more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
	eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
	up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
	down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
	swipe: '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>',
	mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
	camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>',
	back: '<path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM17 9.5l-5 5M12 9.5l5 5"/>',
	chart: '<path d="M5 20v-8M12 20V5M19 20v-5"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
	bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7 2.5 7h-17S6 15 6 9zM10 20a2 2 0 0 0 4 0"/>',
	image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.75"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5"/>',
	link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
	heart: '<path d="M12 20.5s-8-4.7-8-10.6A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 8 2.3c0 5.9-8 10.6-8 10.6z"/>',
	info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/>',
	mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7.5 8 5.5 8-5.5"/>',
	lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
	check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
	edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
	trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3"/>',
	user: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
	tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><path d="M7.5 8.5h.01"/>',
	download: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
	repeat: '<path d="M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3"/>',
	logout: '<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>',
	wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z"/><path d="M16.5 14.5h.01"/>',
	zap: '<path d="M13 3 5 13h6l-1 8 8-10h-6l1-8z"/>',
	home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
	list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
	target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
};
export function Icon({ name, size = 24, className }: { name: string; size?: number; className?: string }) {
	return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }} />;
}

export function Link({ to, children, className, ...rest }: { to: string; children: ReactNode; className?: string; "aria-current"?: "page"; "aria-label"?: string }) {
	return (
		<a href={to} className={className} {...rest} onClick={(e) => (e.preventDefault(), go(to))}>
			{children}
		</a>
	);
}
export function IconBtn({ icon, label, onClick, to, muted }: { icon: string; label: string; onClick?: () => void; to?: string; muted?: boolean }) {
	return (
		<button type="button" className={"ibtn" + (muted ? " muted-bg" : "")} aria-label={label} onClick={onClick ?? (() => to && go(to))}>
			<Icon name={icon} size={20} />
		</button>
	);
}
export function Header({ title, sub, left = "left", right, onLeft }: { title: string; sub?: string; left?: "left" | "x"; right?: ReactNode; onLeft?: () => void }) {
	return (
		<div className="header">
			<IconBtn icon={left} label={left === "x" ? "Tutup" : "Kembali"} onClick={onLeft ?? (() => back())} />
			<div className="title">
				<div className="t-s">{title}</div>
				{sub && <div className="caption muted">{sub}</div>}
			</div>
			{right ?? <span style={{ width: 40 }} />}
		</div>
	);
}
export function Avatar({ user, size = 32 }: { user?: { name: string; color: string }; size?: number }) {
	return (
		<span className={`avatar bg-${user?.color ?? "faint"}`} style={{ width: size, height: size, fontSize: size < 30 ? 11 : size > 50 ? 20 : 13 }} title={user?.name}>
			{user?.name[0]?.toUpperCase() ?? "?"}
		</span>
	);
}
export const Pair = ({ boot, size = 32 }: { boot: Boot; size?: number }) => (
	<span className="pair">
		{boot.users.map((u) => (
			<Avatar key={u.id} user={u} size={size} />
		))}
	</span>
);
export function Seg<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
	return (
		<div className="seg" role="group">
			{items.map(([v, label]) => (
				<button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
					{label}
				</button>
			))}
		</div>
	);
}
export function Chip({ on, onClick, children, icon }: { on?: boolean; onClick?: () => void; children: ReactNode; icon?: string }) {
	return (
		<button type="button" className="chip" aria-pressed={!!on} onClick={onClick}>
			{children}
			{icon && <Icon name={icon} size={16} />}
		</button>
	);
}
export const Bar = ({ value, color = "accent", big }: { value: number; color?: string; big?: boolean }) => (
	<div className={"bar" + (big ? " big" : "")} role="progressbar" aria-valuenow={Math.round(Math.min(1, value) * 100)} aria-valuemin={0} aria-valuemax={100}>
		<i style={{ width: `${Math.max(2, Math.min(1, value) * 100)}%`, background: `var(--${color})` }} />
	</div>
);
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
	return (
		<label className="field">
			<span>{label}</span>
			{children}
			{hint && <span className="hint">{hint}</span>}
		</label>
	);
}
/** Input nominal Rupiah: menampilkan titik ribuan, menyimpan angka bulat. */
export function Money({ value, onChange, autoFocus }: { value: number; onChange: (n: number) => void; autoFocus?: boolean }) {
	return (
		<div className="input">
			<span className="muted">Rp</span>
			<input inputMode="numeric" autoFocus={autoFocus} value={value ? new Intl.NumberFormat("id-ID").format(value) : ""} placeholder="0" onChange={(e) => onChange(Math.min(Number(e.target.value.replace(/\D/g, "")) || 0, 99_999_999_999))} />
		</div>
	);
}
export const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => <button type="button" role="switch" aria-checked={on} aria-label={label} className="toggle" onClick={() => onChange(!on)} />;
export function Item({ icon, title, sub, right, onClick }: { icon: string; title: string; sub?: string; right?: ReactNode; onClick?: () => void }) {
	const inner = (
		<>
			<span className="emoji">{ICONS[icon] ? <Icon name={icon} size={20} /> : icon}</span>
			<span className="col gap-2 grow">
				<span className="ttl">{title}</span>
				{sub && <span className="sub">{sub}</span>}
			</span>
			{right ?? (onClick && <Icon name="right" size={18} className="faint" />)}
		</>
	);
	return onClick ? (
		<button type="button" className="trow" style={{ padding: 0 }} onClick={onClick}>
			{inner}
		</button>
	) : (
		<div className="trow" style={{ padding: 0 }}>
			{inner}
		</div>
	);
}
export function TxRow({ t, sub, onClick }: { t: Tx; sub?: string; onClick?: () => void }) {
	const detail = sub ?? (t.type === "transfer" ? `${t.wallet} → ${t.to_wallet}` : `${t.method === "qris" ? "QRIS · " : ""}${t.wallet} · ${t.user}`);
	return (
		<button type="button" className="trow" onClick={onClick ?? (() => go(`/riwayat/${t.id}`))}>
			<span className="emoji">{t.type === "transfer" ? "🔁" : (t.emoji ?? "📦")}</span>
			<span className="col gap-2 grow">
				<span className="ttl">{t.title}</span>
				<span className="sub">{detail}</span>
			</span>
			<span className={"strong " + (t.type === "income" ? "c-income" : t.type === "transfer" ? "muted" : "")}>{signed(t)}</span>
		</button>
	);
}
export function Row({ emoji, title, sub, right, onClick, tone }: { emoji: string; title: string; sub?: string; right?: ReactNode; onClick?: () => void; tone?: "muted" | "income" }) {
	const Tag = onClick ? "button" : "div";
	return (
		<Tag className="trow" {...(onClick ? { type: "button" as const, onClick } : {})}>
			<span className="emoji">{emoji}</span>
			<span className="col gap-2 grow">
				<span className="ttl">{title}</span>
				{sub && <span className="sub">{sub}</span>}
			</span>
			<span className={"strong " + (tone === "income" ? "c-income" : tone === "muted" ? "muted" : "")}>{right}</span>
		</Tag>
	);
}
export const KV = ({ k, children }: { k: string; children: ReactNode }) => (
	<div className="row between gap-12">
		<span className="muted">{k}</span>
		<span className="strong row gap-6" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>{children}</span>
	</div>
);
export const Money2 = ({ label, value, className }: { label: string; value: number; className?: string }) => (
	<div className="col gap-2 grow">
		<span className="label muted">{label}</span>
		<span className={"t-s " + (className ?? "")}>{rp(value)}</span>
	</div>
);
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
	useEffect(() => {
		const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		addEventListener("keydown", f);
		return () => removeEventListener("keydown", f);
	}, [onClose]);
	return (
		<div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
			<div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
				<div className="row between">
					<h2 className="t-m">{title}</h2>
					<IconBtn icon="x" label="Tutup" onClick={onClose} />
				</div>
				{children}
			</div>
		</div>
	);
}
export const Empty = ({ emoji, title, children }: { emoji: string; title: string; children?: ReactNode }) => (
	<div className="col gap-8 center" style={{ alignItems: "center", padding: "40px 12px" }}>
		<span style={{ fontSize: 36 }}>{emoji}</span>
		<span className="t-s">{title}</span>
		{children && <span className="label muted">{children}</span>}
	</div>
);
export const Loading = () => <div className="label faint center" style={{ padding: 40 }}>Memuat…</div>;
export const ErrorNote = ({ children }: { children: ReactNode }) =>
	children ? (
		<div className="note err" role="alert">
			<Icon name="info" size={16} />
			<span>{children}</span>
		</div>
	) : null;
export function Photo({ id, h, thumb = true, style }: { id?: number | null; h: number | string; thumb?: boolean; style?: CSSProperties }) {
	return <div className="photo" style={{ height: h, ...style }}>{id ? <img src={`/api/photos/${id}${thumb ? "?thumb=1" : ""}`} alt="" loading="lazy" /> : <Icon name="image" size={22} />}</div>;
}

const TABS = [
	["/", "Beranda", "home"],
	["/riwayat", "Riwayat", "list"],
	["/rencana/budget", "Rencana", "target"],
	["/nikah", "Nikah", "heart"],
] as const;
export function TabBar({ wedding }: { wedding: boolean }) {
	const path = usePath().split("?")[0]!;
	const active = (to: string) => (to === "/" ? path === "/" : path.startsWith("/" + to.split("/")[1]));
	const tabs = TABS.filter((t) => wedding || t[0] !== "/nikah");
	const half = Math.ceil(tabs.length / 2);
	const tab = (t: (typeof TABS)[number]) => (
		<Link key={t[0]} to={t[0]} aria-current={active(t[0]) ? "page" : undefined}>
			<Icon name={t[2]} />
			{t[1]}
		</Link>
	);
	return (
		<nav className="tabbar" aria-label="Menu utama">
			{tabs.slice(0, half).map(tab)}
			<Link to="/catat" className="fab" aria-label="Catat transaksi">
				<Icon name="plus" />
			</Link>
			{tabs.slice(half).map(tab)}
		</nav>
	);
}
export function Toast() {
	const { toast } = useStore();
	if (!toast) return null;
	return (
		<div className="toast" role="status">
			<Icon name="check" size={18} />
			<span>{toast.text}</span>
			{toast.undo && (
				<button type="button" style={{ textDecoration: "underline" }} onClick={() => (toast.undo!(), hideToast())}>
					Batal
				</button>
			)}
		</div>
	);
}
