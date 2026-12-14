import { type ReactElement, StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { type Boot, api, disableLock, go, lockEnabled, match, refresh, setAuth, today, unlock, usePath, useQuery, useStore } from "./lib";
import { ErrorNote, Icon, Loading, TabBar, Toast } from "./ui";
import { Login, Onboarding } from "./screens/auth";
import { Add, Home } from "./screens/home";
import { Analytics, History, TxDetail, WalletForm, Wallets } from "./screens/money";
import { BudgetEdit, GoalDetail, GoalForm, Plan, RecurringForm } from "./screens/plan";
import { Candidates, VendorDetail, VendorForm, WeddingHome, WeddingSetup } from "./screens/wedding";
import { Categories, Profile, QuickCapture, Settings } from "./screens/settings";

function route(path: string, boot: Boot): [ReactElement, boolean] {
	const p = path.split("?")[0]!;
	let m: Record<string, string> | null;
	if (p === "/") return [<Home boot={boot} />, true];
	if (p === "/catat") return [<Add key={path} boot={boot} />, false];
	if (p === "/riwayat") return [<History boot={boot} />, true];
	if ((m = match("/riwayat/:id", p))) return [<TxDetail boot={boot} id={m.id!} />, false];
	if (p === "/analitik") return [<Analytics />, true];
	if (p === "/dompet") return [<Wallets boot={boot} />, true];
	if (match("/dompet/:id", p)) return [<WalletForm key={p} boot={boot} />, false];
	if (p === "/rencana/budget/atur") return [<BudgetEdit boot={boot} />, false];
	if ((m = match("/rencana/:tab", p))) return [<Plan boot={boot} tab={m.tab!} />, true];
	if (p === "/goal/baru") return [<GoalForm />, false];
	if ((m = match("/goal/:id", p))) return [<GoalDetail id={m.id!} />, false];
	if (p === "/berulang/baru") return [<RecurringForm boot={boot} />, false];
	if (p === "/nikah") return [<WeddingHome boot={boot} tab="ringkasan" />, true];
	if (p === "/nikah/atur") return [<WeddingSetup boot={boot} />, false];
	if (p === "/nikah/vendor-baru") return [<VendorForm key={path} boot={boot} />, false];
	if ((m = match("/nikah/kategori/:id", p))) return [<Candidates boot={boot} id={m.id!} />, true];
	if ((m = match("/nikah/vendor/:id", p))) return [<VendorDetail key={p} boot={boot} id={m.id!} />, false];
	if ((m = match("/nikah/:tab", p))) return [<WeddingHome boot={boot} tab={m.tab!} />, true];
	if (p === "/pengaturan") return [<Settings boot={boot} />, true];
	if (p === "/pengaturan/profil") return [<Profile boot={boot} />, false];
	if (p === "/pengaturan/kategori") return [<Categories boot={boot} />, false];
	if (p === "/pengaturan/catat-cepat") return [<QuickCapture />, false];
	return [<Home boot={boot} />, true];
}

/** Goyang HP membuka layar Catat (hanya selama app terbuka). */
function useShake() {
	useEffect(() => {
		if (localStorage.getItem("shake") !== "1") return;
		let last = 0;
		const f = (e: DeviceMotionEvent) => {
			const a = e.accelerationIncludingGravity;
			if (!a) return;
			const force = Math.abs(a.x ?? 0) + Math.abs(a.y ?? 0) + Math.abs(a.z ?? 0);
			if (force > 42 && Date.now() - last > 2000 && location.pathname !== "/catat") {
				last = Date.now();
				go("/catat");
			}
		};
		addEventListener("devicemotion", f);
		return () => removeEventListener("devicemotion", f);
	}, []);
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
	const [error, setError] = useState("");
	const tryUnlock = () => unlock().then((ok) => ok && onUnlock()).catch(() => setError("Belum berhasil. Coba lagi."));
	useEffect(() => void tryUnlock(), []);
	async function relogin() {
		await api("/auth/logout", { method: "POST" }).catch(() => {});
		disableLock();
		refresh();
		setAuth("out");
		onUnlock();
	}
	return (
		<div className="page" style={{ alignItems: "center", justifyContent: "center", gap: 20 }}>
			<span className="emoji" style={{ width: 72, height: 72, background: "var(--surface)" }}><Icon name="lock" size={30} /></span>
			<div className="col gap-4 center"><h1 className="t-m">Tabungan terkunci</h1><p className="label muted">Buka pakai sidik jari atau Face ID.</p></div>
			<ErrorNote>{error}</ErrorNote>
			<button className="btn" style={{ maxWidth: 280 }} onClick={() => void tryUnlock()}>Buka kunci</button>
			<button type="button" className="label strong muted" onClick={() => void relogin()}>Masuk ulang pakai email</button>
		</div>
	);
}

function App() {
	const { auth } = useStore();
	const [locked, setLocked] = useState(lockEnabled);
	useEffect(() => {
		let hiddenAt = 0;
		const f = () => {
			if (document.hidden) hiddenAt = Date.now();
			else if (hiddenAt && Date.now() - hiddenAt > 60000 && lockEnabled()) setLocked(true);
		};
		document.addEventListener("visibilitychange", f);
		return () => document.removeEventListener("visibilitychange", f);
	}, []);
	const path = usePath();
	const { data: boot, error } = useQuery<Boot>(auth === "out" ? null : `/bootstrap?today=${today()}`);
	useShake();
	useEffect(() => {
		if (boot && auth !== "in") setAuth("in");
	}, [boot, auth]);
	if (auth === "out") return <Login />;
	if (locked && lockEnabled()) return <LockScreen onUnlock={() => setLocked(false)} />;
	if (!boot) return <div className="page">{error ? <ErrorNote>{error}</ErrorNote> : <Loading />}</div>;
	if (!boot.users.find((u) => u.id === boot.me)?.onboarded) return <Onboarding boot={boot} />;
	const [screen, tabs] = route(path, boot);
	return (
		<>
			{screen}
			{tabs && <TabBar wedding={boot.wedding.enabled} />}
			<Toast />
		</>
	);
}

createRoot(document.getElementById("root")!).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
if ("serviceWorker" in navigator && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") void navigator.serviceWorker.register("/sw.js");
