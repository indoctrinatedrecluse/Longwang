import { Blocks, X } from "lucide-solid";
import { createEffect, onMount } from "solid-js";
import type {
	ConflictResolutionStrategy,
	ExtensionLogEntry,
	ExtensionResolutionSummary,
	LicenseTier,
	LongwangExtensionRecord,
} from "../../shared/extensionTypes";
import { wireDialogLightDismiss } from "../lib/dialogUtils";
import ExtensionsPanel from "./ExtensionsPanel";

export interface ExtensionManagerModalProps {
	open: boolean;
	extensions: LongwangExtensionRecord[];
	logs: ExtensionLogEntry[];
	userExtDir: string;
	resolution: ExtensionResolutionSummary;
	isPaidLicensed?: boolean;
	onOpenLicenseModal?: () => void;
	onToggle: (id: string, enabled: boolean) => Promise<void>;
	onSetStrategy: (strategy: ConflictResolutionStrategy) => Promise<void>;
	onPinConflictWinner: (conflictKey: string, winnerId: string | null) => Promise<void>;
	onSetLicense: (
		id: string,
		entitled: boolean,
		tier?: LicenseTier,
	) => Promise<void>;
	onRun: (id: string) => Promise<{ ok: boolean; output: string }>;
	onCreateSample: (name: string) => Promise<void>;
	onRescan: () => Promise<void>;
	onClose: () => void;
}

export default function ExtensionManagerModal(props: ExtensionManagerModalProps) {
	let dialogEl!: HTMLDialogElement;

	onMount(() => {
		wireDialogLightDismiss(dialogEl, props.onClose);
	});

	createEffect(() => {
		if (props.open && !dialogEl.open) {
			dialogEl.showModal();
		} else if (!props.open && dialogEl.open) {
			dialogEl.close();
		}
	});

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-ext-modal-title"
			{...({ closedby: "any" } as any)}
			class="w-[740px] max-w-[94vw] h-[78vh] mx-auto mt-[9vh] overflow-hidden lw-corner-ornament"
		>
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5">
					<div class="w-6 h-6 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-xs font-bold">
						龍
					</div>
					<div>
						<h1 id="lw-ext-modal-title" class="text-sm font-semibold flex items-center gap-1.5">
							<Blocks class="w-4 h-4 text-[var(--lw-jade)]" />
							<span>Extension Manager · .lwext &amp; Native .dll Plugins</span>
						</h1>
					</div>
				</div>
				<form method="dialog">
					<button
						type="submit"
						autofocus
						aria-label="Close Extension Manager"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			<div class="flex-1 min-h-0 overflow-hidden bg-[var(--lw-bg-panel)]">
				<ExtensionsPanel
					extensions={props.extensions}
					logs={props.logs}
					userExtDir={props.userExtDir}
					resolution={props.resolution}
					isPaidLicensed={props.isPaidLicensed}
					onOpenLicenseModal={() => {
						props.onClose();
						props.onOpenLicenseModal?.();
					}}
					onToggle={props.onToggle}
					onSetStrategy={props.onSetStrategy}
					onPinConflictWinner={props.onPinConflictWinner}
					onSetLicense={props.onSetLicense}
					onRun={props.onRun}
					onCreateSample={props.onCreateSample}
					onRescan={props.onRescan}
				/>
			</div>
		</dialog>
	);
}
