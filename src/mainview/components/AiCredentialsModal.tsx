import {
	CheckCircle2,
	Eye,
	EyeOff,
	Globe,
	KeyRound,
	RefreshCw,
	ShieldCheck,
	X,
	XCircle,
} from "lucide-solid";
import { For, Show, createEffect, createSignal, onMount } from "solid-js";
import type {
	AiCredentialView,
	AiProviderId,
	AiProviderMeta,
	AiTestConnectionResult,
} from "../../shared/aiTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";

export interface AiCredentialsModalProps {
	open: boolean;
	catalog: AiProviderMeta[];
	credentials: AiCredentialView[];
	onSaveCredential: (params: {
		providerId: AiProviderId;
		apiKey: string;
		customBaseUrl: string;
		defaultModel: string;
		discoveredModels?: string[];
	}) => Promise<void>;
	onTestConnection: (params: {
		providerId: AiProviderId;
		apiKeyOverride?: string;
		customUrlOverride?: string;
	}) => Promise<AiTestConnectionResult>;
	onClose: () => void;
}

export default function AiCredentialsModal(props: AiCredentialsModalProps) {
	let dialogEl!: HTMLDialogElement;

	const [selectedId, setSelectedId] = createSignal<AiProviderId>("openai");
	const [apiKeyDraft, setApiKeyDraft] = createSignal("");
	const [customUrlDraft, setCustomUrlDraft] = createSignal("");
	const [defaultModelDraft, setDefaultModelDraft] = createSignal("");
	const [modelsDraft, setModelsDraft] = createSignal<string[]>([]);
	const [revealKey, setRevealKey] = createSignal(false);
	const [saving, setSaving] = createSignal(false);
	const [testing, setTesting] = createSignal(false);
	const [testResult, setTestResult] = createSignal<AiTestConnectionResult | null>(null);
	const [saveStatus, setSaveStatus] = createSignal<string>("");

	const selectedMeta = () =>
		props.catalog.find((p) => p.id === selectedId()) ?? props.catalog[0];

	const syncDraftsForProvider = (providerId: AiProviderId) => {
		const meta = props.catalog.find((p) => p.id === providerId);
		const cred = props.credentials.find((c) => c.providerId === providerId);
		setApiKeyDraft(cred?.apiKey ?? "");
		setCustomUrlDraft(cred?.customBaseUrl ?? "");
		setModelsDraft(cred?.discoveredModels ?? meta?.defaultModels ?? []);
		setDefaultModelDraft(cred?.defaultModel || cred?.discoveredModels?.[0] || meta?.defaultModels?.[0] || "");
		setRevealKey(false);
		setTestResult(null);
		setSaveStatus("");
	};

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			syncDraftsForProvider(selectedId());
			dialogEl.showModal();
		} else if (!props.open && dialogEl.open) {
			dialogEl.close();
		}
	});

	const handleSelectProvider = (id: AiProviderId) => {
		setSelectedId(id);
		syncDraftsForProvider(id);
	};

	const handleSave = async () => {
		setSaving(true);
		setSaveStatus("");
		try {
			await props.onSaveCredential({
				providerId: selectedId(),
				apiKey: apiKeyDraft(),
				customBaseUrl: customUrlDraft(),
				defaultModel: defaultModelDraft(),
				discoveredModels: modelsDraft(),
			});
			setSaveStatus("Saved & encrypted with Win32 DPAPI Vault.");
		} catch (error) {
			setSaveStatus(`Save failed: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			setSaving(false);
		}
	};

	const handleTestAndFetch = async () => {
		setTesting(true);
		setTestResult(null);
		try {
			const res = await props.onTestConnection({
				providerId: selectedId(),
				apiKeyOverride: apiKeyDraft(),
				customUrlOverride: customUrlDraft(),
			});
			setTestResult(res);
			if (res.models.length > 0) {
				setModelsDraft(res.models);
				if (!res.models.includes(defaultModelDraft())) {
					setDefaultModelDraft(res.models[0]);
				}
			}
			if (res.ok) {
				await props.onSaveCredential({
					providerId: selectedId(),
					apiKey: apiKeyDraft(),
					customBaseUrl: customUrlDraft(),
					defaultModel: res.models.includes(defaultModelDraft())
						? defaultModelDraft()
						: (res.models[0] ?? defaultModelDraft()),
					discoveredModels: res.models,
				});
				setSaveStatus("Models synced & credential encrypted in Vault.");
			}
		} finally {
			setTesting(false);
		}
	};

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-ai-vault-title"
			{...({ closedby: "any" } as any)}
			class="w-[820px] max-w-[95vw] h-[78vh] mx-auto mt-[9vh] overflow-hidden lw-corner-ornament"
		>
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5">
					<div class="w-6 h-6 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-xs font-bold">
						鑰
					</div>
					<div>
						<h1 id="lw-ai-vault-title" class="text-sm font-semibold flex items-center gap-1.5">
							<KeyRound class="w-4 h-4 text-[var(--lw-amber)]" />
							<span>Universal AI Credentials Vault · BYOK &amp; Custom Endpoints</span>
						</h1>
						<p class="text-[11px] text-[var(--lw-text-muted)]">
							Keys encrypted at rest via native C++23 Win32 DPAPI (`CryptProtectData`).
						</p>
					</div>
				</div>
				<form method="dialog">
					<button
						type="submit"
						autofocus
						aria-label="Close AI Vault"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			<div class="flex-1 min-h-0 flex bg-[var(--lw-bg-panel)]">
				<div class="w-56 border-r border-[var(--lw-border)] bg-[var(--lw-bg-void)]/60 overflow-y-auto p-2 space-y-1 shrink-0">
					<For each={props.catalog}>
						{(meta) => {
							const cred = () => props.credentials.find((c) => c.providerId === meta.id);
							const active = () => selectedId() === meta.id;
							return (
								<button
									type="button"
									onClick={() => handleSelectProvider(meta.id)}
									class="w-full text-left px-2.5 py-2 rounded-[var(--lw-radius)] text-xs flex items-center justify-between gap-2 transition"
									classList={{
										"bg-[var(--lw-jade)]/15 border border-[var(--lw-jade)]/60 text-[var(--lw-text)]":
											active(),
										"hover:bg-white/5 border border-transparent text-[var(--lw-text-muted)]":
											!active(),
									}}
								>
									<span class="truncate font-medium">{meta.name}</span>
									<Show when={cred()?.hasKey || !meta.requiresKey}>
										<span
											class="w-2 h-2 rounded-full shrink-0"
											classList={{
												"bg-emerald-400 shadow-[0_0_8px_#34d399]": Boolean(cred()?.hasKey),
												"bg-[var(--lw-amber)]/60": !cred()?.hasKey && !meta.requiresKey,
											}}
											title={cred()?.hasKey ? "Encrypted Key Stored" : "Local / No Key Needed"}
										/>
									</Show>
								</button>
							);
						}}
					</For>
				</div>

				<div class="flex-1 min-w-0 p-4 overflow-y-auto space-y-4">
					<Show when={selectedMeta()}>
						{(meta) => (
							<>
								<div class="flex items-start justify-between gap-3 border-b border-[var(--lw-border)] pb-3">
									<div>
										<h2 class="text-sm font-semibold text-[var(--lw-amber)]">{meta().name}</h2>
										<div class="text-[11px] text-[var(--lw-text-muted)] font-mono-code mt-0.5">
											Default Endpoint: {meta().defaultBaseUrl}
										</div>
									</div>
									<span class="px-2 py-0.5 rounded-[var(--lw-radius)] bg-[var(--lw-jade)]/15 border border-[var(--lw-jade)]/40 text-[var(--lw-jade)] text-[10px] flex items-center gap-1">
										<ShieldCheck class="w-3 h-3" />
										DPAPI Encrypted
									</span>
								</div>

								<div class="space-y-1.5">
									<label class="text-xs font-medium flex items-center justify-between">
										<span>API Key {meta().requiresKey ? "(Required)" : "(Optional)"}</span>
										<button
											type="button"
											onClick={() => setRevealKey((v) => !v)}
											class="text-[11px] text-[var(--lw-jade)] hover:underline flex items-center gap-1 cursor-pointer"
										>
											{revealKey() ? <EyeOff class="w-3.5 h-3.5" /> : <Eye class="w-3.5 h-3.5" />}
											<span>{revealKey() ? "Hide Key" : "Reveal Key"}</span>
										</button>
									</label>
									<div class="flex items-center gap-2">
										<input
											type={revealKey() ? "text" : "password"}
											value={apiKeyDraft()}
											onInput={(e) => setApiKeyDraft(e.currentTarget.value)}
											placeholder={meta().keyPlaceholder}
											class="flex-1 px-3 py-2 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)] focus:border-[var(--lw-jade)] outline-none font-mono-code text-xs"
										/>
									</div>
								</div>

								<div class="space-y-1.5">
									<label class="text-xs font-medium flex items-center gap-1.5">
										<Globe class="w-3.5 h-3.5 text-[var(--lw-amber)]" />
										<span>Custom Base URL Override (optional)</span>
									</label>
									<input
										type="text"
										value={customUrlDraft()}
										onInput={(e) => setCustomUrlDraft(e.currentTarget.value)}
										placeholder={meta().defaultBaseUrl}
										class="w-full px-3 py-2 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)] focus:border-[var(--lw-jade)] outline-none font-mono-code text-xs"
									/>
									<p class="text-[10px] text-[var(--lw-text-muted)]">
										Leave blank to route through {meta().defaultBaseUrl}, or specify a custom proxy / Azure / self-hosted endpoint.
									</p>
								</div>

								<div class="space-y-1.5">
									<label class="text-xs font-medium flex items-center justify-between">
										<span>Default Model ({modelsDraft().length} available)</span>
									</label>
									<select
										value={defaultModelDraft()}
										onChange={(e) => setDefaultModelDraft(e.currentTarget.value)}
										class="w-full px-3 py-2 rounded-[var(--lw-radius)] bg-[var(--lw-bg-void)] border border-[var(--lw-border)] focus:border-[var(--lw-jade)] outline-none font-mono-code text-xs"
									>
										<For each={modelsDraft()}>
											{(m) => <option value={m}>{m}</option>}
										</For>
									</select>
								</div>

								<div class="flex flex-wrap items-center gap-2.5 pt-2">
									<button
										type="button"
										disabled={saving()}
										onClick={() => void handleSave()}
										class="px-3.5 py-2 rounded-[var(--lw-radius)] lw-btn-theme text-xs font-semibold flex items-center gap-1.5"
									>
										<ShieldCheck class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
										{saving() ? "Encrypting…" : "Save to DPAPI Vault"}
									</button>
									<button
										type="button"
										disabled={testing()}
										onClick={() => void handleTestAndFetch()}
										class="px-3.5 py-2 rounded-[var(--lw-radius)] bg-[var(--lw-amber)]/15 border border-[var(--lw-amber)]/60 text-[var(--lw-amber)] hover:bg-[var(--lw-amber)]/25 text-xs font-semibold flex items-center gap-1.5"
									>
										<RefreshCw class="w-3.5 h-3.5" classList={{ "animate-spin": testing() }} />
										{testing() ? "Querying Models…" : "Test Connection & Fetch Models"}
									</button>
								</div>

								<Show when={saveStatus()}>
									<div class="text-xs text-[var(--lw-jade)] flex items-center gap-1.5">
										<CheckCircle2 class="w-3.5 h-3.5" />
										<span>{saveStatus()}</span>
									</div>
								</Show>

								<Show when={testResult()}>
									{(res) => (
										<div
											class="p-3 rounded-[var(--lw-radius)] border text-xs space-y-1"
											classList={{
												"bg-emerald-950/35 border-emerald-500/50 text-emerald-300": res().ok,
												"bg-rose-950/35 border-rose-500/50 text-rose-300": !res().ok,
											}}
										>
											<div class="flex items-center gap-1.5 font-semibold">
												{res().ok ? (
													<CheckCircle2 class="w-4 h-4 shrink-0" />
												) : (
													<XCircle class="w-4 h-4 shrink-0" />
												)}
												<span>{res().message}</span>
											</div>
											<div class="text-[10px] opacity-80 font-mono-code">
												Endpoint: {res().endpointUsed}
											</div>
										</div>
									)}
								</Show>
							</>
						)}
					</Show>
				</div>
			</div>
		</dialog>
	);
}
