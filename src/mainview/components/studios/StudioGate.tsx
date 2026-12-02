import { Lock } from "lucide-solid";
import type { JSX } from "solid-js";
import { Show } from "solid-js";

export interface StudioGateProps {
	enabled: boolean;
	extensionId: string;
	title: string;
	description: string;
	onOpenExtensionManager: () => void;
	children: JSX.Element;
}

export default function StudioGate(props: StudioGateProps) {
	return (
		<Show
			when={props.enabled}
			fallback={
				<div class="p-4 space-y-2.5 text-xs text-[var(--lw-muted)]">
					<div class="flex items-center gap-1.5 font-semibold text-[var(--lw-amber)]">
						<Lock class="w-4 h-4 shrink-0" />
						<span>{props.title} Disabled / Locked</span>
					</div>
					<p class="leading-relaxed">{props.description}</p>
					<p class="text-[11px]">
						Enable or activate <code>{props.extensionId}</code> in the Extension Manager.
					</p>
					<button
						type="button"
						onClick={props.onOpenExtensionManager}
						class="px-3 py-1.5 rounded border border-[var(--lw-jade)] text-[var(--lw-jade)] font-medium hover:bg-[color-mix(in_srgb,var(--lw-jade)_12%,transparent)]"
					>
						Open Extension Manager
					</button>
				</div>
			}
		>
			{props.children}
		</Show>
	);
}
