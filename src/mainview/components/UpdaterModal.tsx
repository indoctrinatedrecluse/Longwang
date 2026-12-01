import {
	CheckCircle2,
	Download,
	ExternalLink,
	RefreshCw,
	Sparkles,
	X,
} from "lucide-solid";
import { Show, createEffect, createSignal, onMount } from "solid-js";
import type { UpdateCheckResult } from "../../shared/updaterTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";
import { hostRpc } from "../lib/rpcClient";
import MarkdownView from "./MarkdownView";

export interface UpdaterModalProps {
	open: boolean;
	initialResult: UpdateCheckResult | null;
	onResultUpdate: (res: UpdateCheckResult) => void;
	onClose: () => void;
}

export default function UpdaterModal(props: UpdaterModalProps) {
	let dialogEl!: HTMLDialogElement;
	const [checking, setChecking] = createSignal(false);
	const [downloading, setDownloading] = createSignal(false);
	const [localNotes, setLocalNotes] = createSignal<string>("");
	const [statusMsg, setStatusMsg] = createSignal<string | null>(null);

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	async function runCheck() {
		setChecking(true);
		setStatusMsg(null);
		try {
			const res = await hostRpc.updaterCheck();
			props.onResultUpdate(res);
			if (!res.releaseNotesMarkdown) {
				const local = await hostRpc.updaterGetLocalNotes({
					version: res.currentVersion,
				});
				if (local.markdown) setLocalNotes(local.markdown);
			}
		} finally {
			setChecking(false);
		}
	}

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			dialogEl.showModal();
			if (!props.initialResult) {
				void runCheck();
			} else if (!props.initialResult.releaseNotesMarkdown) {
				void hostRpc
					.updaterGetLocalNotes({ version: props.initialResult.currentVersion })
					.then((r) => r.markdown && setLocalNotes(r.markdown));
			}
		} else if (!props.open && dialogEl.open) {
			dialogEl.close();
		}
	});

	async function handleDownload() {
		const res = props.initialResult;
		if (!res?.asset) return;
		setDownloading(true);
		setStatusMsg("Downloading update package...");
		try {
			const dl = await hostRpc.updaterDownloadAndOpen({ asset: res.asset });
			setStatusMsg(
				dl.ok
					? `Downloaded & opened: ${dl.savedPath}`
					: `Download failed: ${dl.error ?? "unknown error"}`,
			);
		} finally {
			setDownloading(false);
		}
	}

	const notesToRender = () => {
		const res = props.initialResult;
		if (res?.releaseNotesMarkdown) return res.releaseNotesMarkdown;
		if (localNotes()) return localNotes();
		return "No release notes available.";
	};

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-updater-title"
			{...({ closedby: "any" } as any)}
			class="w-[680px] max-w-[94vw] max-h-[80vh] mx-auto mt-[8vh] overflow-hidden lw-corner-ornament"
		>
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5">
					<div class="w-6 h-6 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-xs font-bold">
						龍
					</div>
					<h1 id="lw-updater-title" class="text-sm font-semibold flex items-center gap-1.5">
						<Sparkles class="w-4 h-4 text-[var(--lw-amber)]" />
						<span>Longwang Release &amp; Auto-Updater</span>
					</h1>
				</div>
				<form method="dialog">
					<button
						type="submit"
						autofocus
						aria-label="Close Updater"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			<div class="p-4 border-b border-[var(--lw-border)] bg-[var(--lw-bg-panel)] flex flex-wrap items-center justify-between gap-3">
				<Show
					when={props.initialResult}
					fallback={
						<div class="text-xs text-[var(--lw-muted)] font-mono-code">
							Checking GitHub Releases...
						</div>
					}
				>
					{(res) => (
						<div class="space-y-1">
							<div class="flex items-center gap-2">
								<Show
									when={res().updateAvailable}
									fallback={
										<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border border-[var(--lw-jade)]/45 bg-[var(--lw-btn-hover)] text-[var(--lw-jade)]">
											<CheckCircle2 class="w-3.5 h-3.5" />
											Up to Date
										</span>
									}
								>
									<span class="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border border-[var(--lw-amber)]/50 bg-[color-mix(in_srgb,var(--lw-amber)_20%,transparent)] text-[var(--lw-amber)]">
										<Sparkles class="w-3.5 h-3.5" />
										Update Available: {res().latestTag}
									</span>
								</Show>
								<span class="text-xs font-mono-code text-[var(--lw-muted)]">
									Installed: v{res().currentVersion} · Latest: {res().latestTag}
								</span>
							</div>
							<Show when={res().error}>
								<div class="text-[11px] font-mono-code text-rose-400">
									Check error: {res().error}
								</div>
							</Show>
						</div>
					)}
				</Show>

				<button
					type="button"
					disabled={checking()}
					onClick={() => void runCheck()}
					class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5 disabled:opacity-50"
				>
					<RefreshCw class={`w-3.5 h-3.5 ${checking() ? "animate-spin" : ""}`} />
					<span>{checking() ? "Checking..." : "Check Now"}</span>
				</button>
			</div>

			<div class="flex-1 overflow-y-auto lw-scroll p-4 bg-[var(--lw-bg-panel)]">
				<div class="text-[10px] uppercase tracking-wider text-[var(--lw-amber)] font-semibold mb-2">
					{props.initialResult?.updateAvailable
						? `Release Notes (${props.initialResult.latestTag})`
						: `Current Release Notes (v${props.initialResult?.currentVersion ?? "0.1.0"})`}
				</div>
				<div class="p-3.5 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)]">
					<MarkdownView markdown={notesToRender()} />
				</div>
				<Show when={statusMsg()}>
					{(msg) => (
						<div class="mt-3 text-xs font-mono-code text-[var(--lw-jade)]">
							{msg()}
						</div>
					)}
				</Show>
			</div>

			<div class="px-4 py-3 border-t border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between gap-2 shrink-0">
				<button
					type="button"
					onClick={() =>
						props.initialResult?.htmlUrl &&
						void hostRpc.updaterOpenExternal({ url: props.initialResult.htmlUrl })
					}
					class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs flex items-center gap-1.5"
				>
					<ExternalLink class="w-3.5 h-3.5" />
					<span>View on GitHub</span>
				</button>

				<div class="flex items-center gap-2">
					<Show when={props.initialResult?.updateAvailable && props.initialResult?.asset}>
						<button
							type="button"
							disabled={downloading()}
							onClick={() => void handleDownload()}
							class="px-3.5 py-1.5 rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
						>
							<Download class="w-3.5 h-3.5" />
							<span>
								{downloading()
									? "Downloading..."
									: `Download ${props.initialResult?.asset?.name}`}
							</span>
						</button>
					</Show>
					<button
						type="button"
						onClick={props.onClose}
						class="px-3 py-1.5 rounded-[var(--lw-radius)] lw-btn-theme text-xs"
					>
						Close
					</button>
				</div>
			</div>
		</dialog>
	);
}
