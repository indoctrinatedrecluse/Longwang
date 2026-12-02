import {
	CheckCircle2,
	ChevronDown,
	ChevronRight,
	Copy,
	Eye,
	EyeOff,
	KeyRound,
	RefreshCw,
	ShieldAlert,
	Trash2,
	UserCheck,
	X,
} from "lucide-solid";
import { Show, createEffect, createMemo, createSignal, onMount } from "solid-js";
import type { LicenseSnapshot } from "../../shared/licenseTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";
import LicenseBadge from "./LicenseBadge";

export interface LicenseModalProps {
	open: boolean;
	snapshot: LicenseSnapshot | null;
	onActivate: (input: {
		licenseKey: string;
		username?: string;
		password?: string;
		productId?: string;
		serverUrl?: string;
	}) => Promise<{ ok: boolean; error?: string; message: string }>;
	onValidate: () => Promise<{ ok: boolean; error?: string; message: string }>;
	onRemove: (password?: string) => Promise<{ ok: boolean; error?: string; message: string }>;
	onRevealKey: () => Promise<{ ok: boolean; licenseKey: string | null; error?: string }>;
	onToast: (msg: string) => void;
	onClose: () => void;
}

export default function LicenseModal(props: LicenseModalProps) {
	let dialogEl!: HTMLDialogElement;

	const [licenseKey, setLicenseKey] = createSignal("");
	const [username, setUsername] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [productId, setProductId] = createSignal("longwang");
	const [serverUrl, setServerUrl] = createSignal("https://licensor-h5zdysrkqa-uc.a.run.app");
	const [showAdvanced, setShowAdvanced] = createSignal(false);

	const [revealedKey, setRevealedKey] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);
	const [feedback, setFeedback] = createSignal<{ ok: boolean; text: string } | null>(null);
	const [removeConfirming, setRemoveConfirming] = createSignal(false);
	const [removePassword, setRemovePassword] = createSignal("");

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			setRevealedKey(null);
			setFeedback(null);
			setRemoveConfirming(false);
			setRemovePassword("");
			if (props.snapshot) {
				setServerUrl(props.snapshot.serverUrl);
				setProductId(props.snapshot.productId);
			}
			dialogEl.showModal();
		} else if (!props.open && dialogEl.open) {
			setRevealedKey(null);
			dialogEl.close();
		}
	});

	const detectedInputPrefix = createMemo<"ADM" | "DEV" | "USER" | null>(() => {
		const upper = licenseKey().trim().toUpperCase();
		if (upper.startsWith("ADM-")) return "ADM";
		if (upper.startsWith("DEV-")) return "DEV";
		if (upper.startsWith("USER-")) return "USER";
		return null;
	});

	const isAdminKeyInput = () => detectedInputPrefix() === "ADM";

	async function handleActivateSubmit(e: Event) {
		e.preventDefault();
		setBusy(true);
		setFeedback(null);
		try {
			const res = await props.onActivate({
				licenseKey: licenseKey().trim(),
				username: username().trim() || undefined,
				password: isAdminKeyInput() ? undefined : password(),
				productId: productId().trim() || "longwang",
				serverUrl: serverUrl().trim(),
			});
			setFeedback({
				ok: res.ok,
				text: res.ok ? res.message : res.error || res.message,
			});
			if (res.ok) {
				setLicenseKey("");
				setPassword("");
				setRevealedKey(null);
				props.onToast(res.message);
			}
		} finally {
			setBusy(false);
		}
	}

	async function handleValidateNow() {
		setBusy(true);
		setFeedback(null);
		try {
			const res = await props.onValidate();
			setFeedback({
				ok: res.ok,
				text: res.ok ? res.message : res.error || res.message,
			});
			props.onToast(res.message);
		} finally {
			setBusy(false);
		}
	}

	async function handleToggleReveal() {
		if (revealedKey()) {
			setRevealedKey(null);
			return;
		}
		const res = await props.onRevealKey();
		if (res.ok && res.licenseKey) {
			setRevealedKey(res.licenseKey);
		} else {
			props.onToast(res.error || "No key to reveal");
		}
	}

	async function handleRemoveLicense() {
		setBusy(true);
		setFeedback(null);
		try {
			const res = await props.onRemove(removePassword() || undefined);
			setRevealedKey(null);
			setRemoveConfirming(false);
			setRemovePassword("");
			setFeedback({
				ok: res.ok,
				text: res.ok ? res.message : res.error || res.message,
			});
			props.onToast(res.message);
		} finally {
			setBusy(false);
		}
	}

	function copyText(text: string, label: string) {
		void navigator.clipboard?.writeText(text);
		props.onToast(`Copied ${label}`);
	}

	const snap = () => props.snapshot;

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-license-modal-title"
			{...({ closedby: "any" } as any)}
			class="w-[740px] max-w-[94vw] max-h-[86vh] mx-auto mt-[6vh] overflow-hidden lw-corner-ornament flex flex-col"
		>
			{/* Header */}
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5 min-w-0">
					<div class="w-7 h-7 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-sm font-bold shrink-0">
						印
					</div>
					<div class="min-w-0">
						<h1 id="lw-license-modal-title" class="text-sm font-semibold flex items-center gap-2 flex-wrap">
							<span>Longwang Licensing &amp; Entitlements</span>
							<Show when={snap()}>
								{(s) => (
									<LicenseBadge
										mode={s().mode}
										trialDaysRemaining={s().trialDaysRemaining}
										expired={s().status === "trial-expired" || s().status === "expired"}
										variant="compact"
									/>
								)}
							</Show>
						</h1>
						<div class="text-[11px] text-[var(--lw-muted)] truncate">
							DPAPI-Encrypted Win32 Registry Vault · Persists across updates &amp; reinstalls
						</div>
					</div>
				</div>
				<form method="dialog">
					<button
						type="submit"
						autofocus
						aria-label="Close License Modal"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			{/* Scrollable Body */}
			<div class="flex-1 min-h-0 overflow-y-auto lw-scroll p-4 space-y-4 bg-[var(--lw-bg-panel)] text-xs">
				<Show when={snap()}>
					{(s) => (
						<>
							{/* Active License Summary & User Details */}
							<div class="p-3.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-3">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<LicenseBadge
										mode={s().mode}
										trialDaysRemaining={s().trialDaysRemaining}
										expired={s().status === "trial-expired" || s().status === "expired"}
										variant="hero"
									/>
									<div class="flex items-center gap-1.5">
										<Show when={s().isPaid}>
											<button
												type="button"
												disabled={busy()}
												onClick={() => void handleValidateNow()}
												class="px-2.5 py-1 rounded-[var(--lw-radius)] lw-btn-theme flex items-center gap-1 text-[11px]"
												title="Verify seat and expiration heartbeat with Licensor"
											>
												<RefreshCw class={`w-3 h-3 text-[var(--lw-jade)] ${busy() ? "animate-spin" : ""}`} />
												Heartbeat
											</button>
										</Show>
										<Show when={s().hasKey}>
											<button
												type="button"
												disabled={busy()}
												onClick={() => setRemoveConfirming((v) => !v)}
												class="px-2.5 py-1 rounded-[var(--lw-radius)] border border-rose-500/45 text-rose-300 hover:bg-rose-500/15 flex items-center gap-1 text-[11px]"
												title="Deactivate seat and revert to Trial mode"
											>
												<Trash2 class="w-3 h-3" />
												Remove License
											</button>
										</Show>
									</div>
								</div>

								<Show when={removeConfirming()}>
									<div class="p-2.5 rounded border border-rose-500/45 bg-rose-500/10 space-y-2">
										<div class="text-[11px] font-medium text-rose-200">
											Remove active license and revert to 60-day Trial mode?
										</div>
										<Show when={s().mode === "user" || s().mode === "dev"}>
											<input
												type="password"
												value={removePassword()}
												onInput={(e) => setRemovePassword(e.currentTarget.value)}
												placeholder="Optional: password to release remote seat in Licensor"
												class="w-full px-2.5 py-1 text-[11px] rounded border border-rose-400/40 bg-[var(--lw-bg-void)] text-[var(--lw-text)]"
											/>
										</Show>
										<div class="flex justify-end gap-2">
											<button
												type="button"
												onClick={() => setRemoveConfirming(false)}
												class="px-2.5 py-1 text-[11px] rounded lw-btn-theme"
											>
												Cancel
											</button>
											<button
												type="button"
												disabled={busy()}
												onClick={() => void handleRemoveLicense()}
												class="px-2.5 py-1 text-[11px] rounded bg-rose-600 text-white font-semibold hover:bg-rose-500"
											>
												Confirm Remove
											</button>
										</div>
									</div>
								</Show>

								<div class="text-[11.5px] text-[var(--lw-text)] flex items-center gap-1.5">
									<Show
										when={s().isPaid}
										fallback={<ShieldAlert class="w-3.5 h-3.5 text-[var(--lw-amber)] shrink-0" />}
									>
										<CheckCircle2 class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
									</Show>
									<span>{s().statusMessage}</span>
								</div>

								{/* Identity & Key Grid */}
								<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-[11px]">
									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] space-y-0.5">
										<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)]">
											Assigned Licensee
										</div>
										<div class="font-semibold text-[var(--lw-text)] flex items-center gap-1.5">
											<UserCheck class="w-3.5 h-3.5 text-[var(--lw-jade)] shrink-0" />
											<span class="truncate">{s().username}</span>
										</div>
									</div>

									<div class="p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] space-y-0.5">
										<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)]">
											Machine HWID (Node-Locked)
										</div>
										<div class="flex items-center justify-between gap-2 font-mono-code text-[var(--lw-jade)]">
											<span class="truncate">{s().hwid}</span>
											<button
												type="button"
												onClick={() => copyText(s().hwid, "HWID")}
												class="p-1 rounded hover:bg-[var(--lw-bg-void)] text-[var(--lw-muted)] hover:text-[var(--lw-text)] shrink-0"
												title="Copy Hardware ID"
											>
												<Copy class="w-3 h-3" />
											</button>
										</div>
									</div>

									<div class="sm:col-span-2 p-2 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] flex flex-wrap items-center justify-between gap-2">
										<div class="min-w-0">
											<div class="text-[10px] uppercase tracking-wider text-[var(--lw-muted)]">
												License ID / Encrypted Key
											</div>
											<div class="font-mono-code text-[11.5px] text-[var(--lw-amber)] truncate">
												{s().hasKey
													? revealedKey() ?? s().maskedKey
													: "TRIAL-EVALUATION-60D (No Paid Key Bound)"}
											</div>
										</div>
										<Show when={s().hasKey}>
											<div class="flex items-center gap-1.5 shrink-0">
												<button
													type="button"
													onClick={() => void handleToggleReveal()}
													class="px-2 py-1 rounded lw-btn-theme flex items-center gap-1 text-[11px]"
												>
													{revealedKey() ? (
														<>
															<EyeOff class="w-3 h-3" /> Hide
														</>
													) : (
														<>
															<Eye class="w-3 h-3 text-[var(--lw-amber)]" /> Reveal
														</>
													)}
												</button>
												<Show when={revealedKey()}>
													{(k) => (
														<button
															type="button"
															onClick={() => copyText(k(), "License Key")}
															class="px-2 py-1 rounded lw-btn-theme flex items-center gap-1 text-[11px]"
														>
															<Copy class="w-3 h-3" /> Copy
														</button>
													)}
												</Show>
											</div>
										</Show>
									</div>
								</div>

								{/* Tier Entitlement Scope Note */}
								<div class="text-[10.5px] text-[var(--lw-muted)] leading-relaxed border-t border-[var(--lw-border)]/70 pt-2">
									<Show
										when={s().isPaid}
										fallback={
											<span>
												<strong class="text-[var(--lw-amber)]">Trial Mode Scope:</strong> All{" "}
												<strong>Languages, Syntax Grammars, Snippets &amp; ConPTY Terminal</strong>{" "}
												are unlocked ({s().trialDaysRemaining}/{s().trialDaysTotal} days left). Activate a{" "}
												<strong>USER</strong>, <strong>DEV</strong>, or <strong>ADM</strong> key below to unlock all UI Studios &amp; IDE extensions immediately.
											</span>
										}
									>
										<span>
											<strong class="text-[var(--lw-jade)]">Paid Entitlement Active:</strong> All
											Studio panels, C++23 Debugger/ASM Explorer, AI Oracle UI, and Editor UI extensions are unlocked live.{" "}
											{s().expiresAt ? `Expires ${new Date(s().expiresAt!).toLocaleDateString()}.` : "Perpetual / No expiration."}
										</span>
									</Show>
								</div>
							</div>

							{/* Activate / Upgrade License Form */}
							<form
								onSubmit={handleActivateSubmit}
								class="p-3.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2.5"
							>
								<div class="flex items-center justify-between gap-2">
									<div class="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--lw-jade)]">
										<KeyRound class="w-3.5 h-3.5" />
										<span>Activate or Switch License Key</span>
									</div>
									<Show when={detectedInputPrefix()}>
										{(pfx) => (
											<span class="px-2 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-jade)]/45 text-[var(--lw-jade)]">
												Detected: {pfx()} Tier
											</span>
										)}
									</Show>
								</div>

								<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
									<label class="block space-y-1 sm:col-span-2">
										<span class="text-[10.5px] text-[var(--lw-muted)]">
											License Key (<code>ADM-xxxx-xxxx-xxxx</code>, <code>DEV-xxxx-xxxx-xxxx</code>, or <code>USER-xxxx-xxxx-xxxx</code>)
										</span>
										<input
											type="text"
											value={licenseKey()}
											onInput={(e) => setLicenseKey(e.currentTarget.value)}
											placeholder="USER-XXXX-XXXX-XXXX / DEV-XXXX-XXXX-XXXX / ADM-XXXX-XXXX-XXXX"
											class="w-full px-2.5 py-1.5 text-xs font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
										/>
									</label>

									<label class="block space-y-1">
										<span class="text-[10.5px] text-[var(--lw-muted)]">
											Assigned Username {isAdminKeyInput() ? "(optional hint — verified from server)" : "(required)"}
										</span>
										<input
											type="text"
											value={username()}
											onInput={(e) => setUsername(e.currentTarget.value)}
											placeholder={isAdminKeyInput() ? "Auto-loaded from Licensor assignment" : "License owner username"}
											class="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
										/>
									</label>

									<Show
										when={!isAdminKeyInput()}
										fallback={
											<div class="p-2 rounded border border-[var(--lw-amber)]/40 bg-[color-mix(in_srgb,var(--lw-amber)_8%,var(--lw-bg-panel))] text-[10.5px] text-[var(--lw-amber)] flex items-center">
												ADM license: no password verification required; server assignment to a username &amp; HWID binding are verified automatically.
											</div>
										}
									>
										<label class="block space-y-1">
											<span class="text-[10.5px] text-[var(--lw-muted)]">
												Password (required for USER &amp; DEV)
											</span>
											<input
												type="password"
												value={password()}
												onInput={(e) => setPassword(e.currentTarget.value)}
												placeholder="Account password"
												class="w-full px-2.5 py-1.5 text-xs rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)] focus:outline-none focus:border-[var(--lw-jade)]"
											/>
										</label>
									</Show>
								</div>

								<div>
									<button
										type="button"
										onClick={() => setShowAdvanced((v) => !v)}
										class="flex items-center gap-1 text-[10.5px] text-[var(--lw-muted)] hover:text-[var(--lw-text)]"
									>
										{showAdvanced() ? <ChevronDown class="w-3 h-3" /> : <ChevronRight class="w-3 h-3" />}
										Licensor Endpoint &amp; Product ID
									</button>
									<Show when={showAdvanced()}>
										<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
											<input
												type="text"
												value={serverUrl()}
												onInput={(e) => setServerUrl(e.currentTarget.value)}
												placeholder="https://licensor-h5zdysrkqa-uc.a.run.app"
												class="px-2 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)]"
											/>
											<input
												type="text"
												value={productId()}
												onInput={(e) => setProductId(e.currentTarget.value)}
												placeholder="longwang"
												class="px-2 py-1 text-[11px] font-mono-code rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[var(--lw-text)]"
											/>
										</div>
									</Show>
								</div>

								<Show when={feedback()}>
									{(fb) => (
										<div
											class={`p-2 rounded border text-[11px] font-mono-code ${
												fb().ok
													? "border-[var(--lw-jade)]/50 bg-[color-mix(in_srgb,var(--lw-jade)_10%,transparent)] text-[var(--lw-jade)]"
													: "border-rose-500/50 bg-rose-500/12 text-rose-300"
											}`}
										>
											{fb().text}
										</div>
									)}
								</Show>

								<div class="flex justify-end">
									<button
										type="submit"
										disabled={busy() || !licenseKey().trim()}
										class="px-3.5 py-1.5 text-xs rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] font-semibold hover:opacity-90 disabled:opacity-45"
									>
										{busy() ? "Contacting Licensor..." : "Activate & Bind Machine"}
									</button>
								</div>
							</form>

							{/* Proprietary LICENSE Notice beneath License ID & User Details */}
							<div class="p-3.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
								<div class="text-[10.5px] uppercase tracking-wider font-semibold text-[var(--lw-amber)]">
									Longwang End-User &amp; Proprietary Software LICENSE
								</div>
								<pre class="max-h-52 overflow-y-auto lw-scroll p-2.5 rounded border border-[var(--lw-border)] bg-[var(--lw-bg-panel)] text-[10.5px] font-mono-code text-[var(--lw-muted)] whitespace-pre-wrap leading-relaxed">
									{s().licenseText}
								</pre>
							</div>
						</>
					)}
				</Show>
			</div>
		</dialog>
	);
}
