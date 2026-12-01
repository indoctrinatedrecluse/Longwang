import {
	BookOpen,
	Code2,
	ExternalLink,
	Flame,
	Globe,
	Mail,
	Sparkles,
	User,
	X,
} from "lucide-solid";
import { createEffect, onMount } from "solid-js";
import { hostRpc } from "../lib/rpcClient";
import { wireDialogLightDismiss } from "../lib/dialogUtils";

export interface AboutModalProps {
	open: boolean;
	version: string;
	coreVersion: string;
	onOpenDocs: () => void;
	onClose: () => void;
}

export default function AboutModal(props: AboutModalProps) {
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

	function openExternal(url: string) {
		void hostRpc.updaterOpenExternal({ url });
	}

	return (
		<dialog
			ref={dialogEl}
			aria-labelledby="lw-about-modal-title"
			{...({ closedby: "any" } as any)}
			class="w-[680px] max-w-[94vw] max-h-[84vh] mx-auto mt-[8vh] overflow-hidden lw-corner-ornament"
		>
			{/* Header */}
			<div class="px-4 py-3 lw-imperial-bar bg-[var(--lw-bg-void)] flex items-center justify-between gap-3 shrink-0">
				<div class="flex items-center gap-2.5">
					<div class="w-7 h-7 rounded-[var(--lw-radius)] lw-seal-stamp flex items-center justify-center text-sm font-bold">
						龍
					</div>
					<div>
						<h1 id="lw-about-modal-title" class="text-sm font-semibold flex items-center gap-2">
							<span>About Longwang (龍王)</span>
							<span class="px-1.5 py-0.5 text-[10px] font-mono-code rounded border border-[var(--lw-amber)]/50 text-[var(--lw-amber)]">
								v{props.version}
							</span>
						</h1>
						<div class="text-[11px] text-[var(--lw-muted)] font-mono-code">
							{props.coreVersion} · East Sea Sovereign Studio &amp; C++23 IDE
						</div>
					</div>
				</div>
				<form method="dialog">
					<button
						type="submit"
						autofocus
						aria-label="Close About Dialog"
						class="p-1.5 rounded-[var(--lw-radius)] lw-btn-theme"
					>
						<X class="w-4 h-4" />
					</button>
				</form>
			</div>

			{/* Scrollable Body */}
			<div class="flex-1 overflow-y-auto lw-scroll p-4 space-y-4 bg-[var(--lw-bg-panel)] text-xs">
				{/* Product Brief */}
				<div class="p-3 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2">
					<div class="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--lw-amber)]">
						<Flame class="w-3.5 h-3.5" />
						<span>Product &amp; Architecture</span>
					</div>
					<p class="text-[12px] text-[var(--lw-text)] leading-relaxed">
						<strong>Longwang (龍王)</strong> is a polyglot code studio and dedicated{" "}
						<strong class="text-[var(--lw-jade)]">C/C++23 IDE (Dragon Kiln PRO)</strong>{" "}
						built on a fused C++23 native engine (<code>longwang_core.dll</code> via{" "}
						<code>bun:ffi</code>) + Electrobun + Bun + SolidJS + CodeMirror 6 +{" "}
						<code>@xterm/xterm</code> ConPTY + Loro CRDT + <code>bun:sqlite</code>.
					</p>
					<div class="flex flex-wrap gap-1.5 pt-1 text-[10px] font-mono-code">
						<span class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] text-[var(--lw-jade)]">
							C++23 Memory-Mapped Piece Table
						</span>
						<span class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] text-[var(--lw-jade)]">
							Embedded Wren 0.4.0 VM
						</span>
						<span class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] text-[var(--lw-jade)]">
							GDB/MI Step Debugger + ASM Explorer
						</span>
						<span class="px-1.5 py-0.5 rounded border border-[var(--lw-border)] text-[var(--lw-amber)]">
							Modular License-Gated Extensions
						</span>
					</div>
				</div>

				{/* Author Card */}
				<div class="p-3 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] space-y-2.5">
					<div class="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--lw-jade)]">
						<User class="w-3.5 h-3.5" />
						<span>Author &amp; Links</span>
					</div>
					<div class="flex flex-wrap items-center justify-between gap-2">
						<div>
							<div class="text-sm font-semibold text-[var(--lw-text)]">
								Abhishek Mitra{" "}
								<span class="text-xs font-mono-code text-[var(--lw-amber)]">
									(@indoctrinatedrecluse)
								</span>
							</div>
							<button
								type="button"
								onClick={() => openExternal("mailto:abmitra1999@gmail.com")}
								class="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono-code text-[var(--lw-muted)] hover:text-[var(--lw-jade)]"
							>
								<Mail class="w-3 h-3" />
								<span>abmitra1999@gmail.com</span>
							</button>
						</div>

						<div class="flex flex-wrap gap-1.5">
							<button
								type="button"
								onClick={() => openExternal("https://portfolio-flutter-78bcf.web.app/")}
								class="px-2.5 py-1 rounded-[var(--lw-radius)] lw-btn-amber text-[11px] flex items-center gap-1.5"
							>
								<Globe class="w-3.5 h-3.5" />
								<span>Portfolio</span>
								<ExternalLink class="w-3 h-3" />
							</button>
							<button
								type="button"
								onClick={() => openExternal("https://github.com/indoctrinatedrecluse")}
								class="px-2.5 py-1 rounded-[var(--lw-radius)] lw-btn-theme text-[11px] flex items-center gap-1.5"
							>
								<Code2 class="w-3.5 h-3.5 text-[var(--lw-jade)]" />
								<span>GitHub Profile</span>
								<ExternalLink class="w-3 h-3" />
							</button>
						</div>
					</div>
				</div>

				{/* Sister Editors Suite */}
				<div class="space-y-2">
					<div class="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-semibold text-[var(--lw-amber)]">
						<Sparkles class="w-3.5 h-3.5" />
						<span>Companion Editors by Abhishek Mitra</span>
					</div>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
						<div class="p-3 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex flex-col justify-between gap-2">
							<div class="space-y-1">
								<div class="flex items-center justify-between gap-2">
									<span class="font-semibold text-[var(--lw-jade)]">
										Selene (Σελήνη)
									</span>
									<span class="text-[9.5px] font-mono-code text-[var(--lw-muted)]">
										Technical Canvas
									</span>
								</div>
								<p class="text-[11px] text-[var(--lw-muted)] leading-relaxed">
									Hypermodern literate WYSIWYG technical document &amp; polyglot code canvas powered by TipTap/ProseMirror, CodeMirror 6, 20 live execution sandboxes (React, Vue, Svelte, Pyodide WASM, DuckDB, Rust WASM &amp; more), Chronos revisions, and WebRTC P2P collaboration.
								</p>
							</div>
							<button
								type="button"
								onClick={() =>
									openExternal("https://github.com/indoctrinatedrecluse/Selene")
								}
								class="w-full py-1 px-2 rounded border border-[var(--lw-border)] hover:border-[var(--lw-jade)] text-[11px] font-mono-code text-[var(--lw-jade)] flex items-center justify-center gap-1.5"
							>
								<Code2 class="w-3 h-3" />
								<span>indoctrinatedrecluse/Selene</span>
								<ExternalLink class="w-3 h-3" />
							</button>
						</div>

						<div class="p-3 rounded-[var(--lw-radius)] border border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex flex-col justify-between gap-2">
							<div class="space-y-1">
								<div class="flex items-center justify-between gap-2">
									<span class="font-semibold text-[var(--lw-amber)]">
										IndoctrinatedEdit
									</span>
									<span class="text-[9.5px] font-mono-code text-[var(--lw-muted)]">
										Flagship Studio
									</span>
								</div>
								<p class="text-[11px] text-[var(--lw-muted)] leading-relaxed">
									Flagship GPU-accelerated cross-platform desktop code editor featuring an iOS Liquid Glass aesthetic, Monaco Engine core, rich VS Code-style modular extensions, and deep AI coding workflows.
								</p>
							</div>
							<button
								type="button"
								onClick={() =>
									openExternal(
										"https://github.com/indoctrinatedrecluse/IndoctrinatedEdit",
									)
								}
								class="w-full py-1 px-2 rounded border border-[var(--lw-border)] hover:border-[var(--lw-amber)] text-[11px] font-mono-code text-[var(--lw-amber)] flex items-center justify-center gap-1.5"
							>
								<Code2 class="w-3 h-3" />
								<span>indoctrinatedrecluse/IndoctrinatedEdit</span>
								<ExternalLink class="w-3 h-3" />
							</button>
						</div>
					</div>
				</div>
			</div>

			{/* Footer */}
			<div class="px-4 py-2.5 border-t border-[var(--lw-border)] bg-[var(--lw-bg-void)] flex items-center justify-between text-xs shrink-0">
				<span class="text-[11px] text-[var(--lw-muted)]">
					Explore interactive guides, shortcuts, and live extension telemetry
				</span>
				<button
					type="button"
					onClick={() => {
						props.onClose();
						props.onOpenDocs();
					}}
					class="px-3 py-1 rounded-[var(--lw-radius)] bg-[var(--lw-jade)] text-[#041014] font-semibold flex items-center gap-1.5"
				>
					<BookOpen class="w-3.5 h-3.5" />
					<span>Search Documentation</span>
				</button>
			</div>
		</dialog>
	);
}
