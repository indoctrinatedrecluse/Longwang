import { KeyRound, Lock } from "lucide-solid";
import type { JSX } from "solid-js";
import { Show } from "solid-js";

export interface StudioGateProps {
	enabled: boolean;
	extensionId: string;
	title: string;
	description: string;
	isPaidLicensed?: boolean;
	onOpenLicenseModal?: () => void;
	onOpenExtensionManager: () => void;
	children: JSX.Element;
}

export default function StudioGate(props: StudioGateProps) {
	return (
		<Show
			when={props.enabled}
			fallback={
				<div class="p-4 space-y-3 text-xs text-[var(--lw-muted)]">
					<div class="flex items-center gap-1.5 font-semibold text-[var(--lw-amber)]">
						<Lock class="w-4 h-4 shrink-0" />
						<span>
							{props.title} {props.isPaidLicensed === false ? "(Paid License Required)" : "Disabled / Locked"}
						</span>
					</div>
					<p class="leading-relaxed">{props.description}</p>
					<Show
						when={props.isPaidLicensed === false}
						fallback={
							<p class="text-[11px]">
								Enable <code>{props.extensionId}</code> in the Extension Manager.
							</p>
						}
					>
						<div class="p-2.5 rounded border border-[var(--lw-amber)]/35 bg-[color-mix(in_srgb,var(--lw-amber)_8%,var(--lw-bg-void))] text-[11px] leading-relaxed">
							UI Studios &amp; IDE extensions are locked in <strong>Trial</strong> mode. Languages, syntax highlighting, snippets, and ConPTY Terminal stay unlocked. Activate a <strong>USER</strong>, <strong>DEV</strong>, or <strong>ADM</strong> license to unlock immediately without restarting.
						</div>
					</Show>
					<div class="flex flex-wrap items-center gap-2">
						<Show when={props.onOpenLicenseModal && props.isPaidLicensed === false}>
							<button
								type="button"
								onClick={props.onOpenLicenseModal}
								class="px-3 py-1.5 rounded bg-[var(--lw-amber)] text-[#061014] font-semibold flex items-center gap-1.5 hover:opacity-90"
							>
								<KeyRound class="w-3.5 h-3.5" />
								Activate License
							</button>
						</Show>
						<button
							type="button"
							onClick={props.onOpenExtensionManager}
							class="px-3 py-1.5 rounded border border-[var(--lw-jade)] text-[var(--lw-jade)] font-medium hover:bg-[color-mix(in_srgb,var(--lw-jade)_12%,transparent)]"
						>
							Open Extension Manager
						</button>
					</div>
				</div>
			}
		>
			{props.children}
		</Show>
	);
}
