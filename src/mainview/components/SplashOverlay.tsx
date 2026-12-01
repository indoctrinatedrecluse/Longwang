import { Show } from "solid-js";

export interface SplashOverlayProps {
	visible: boolean;
	stage: string;
	progress: number;
	version: string;
}

export default function SplashOverlay(props: SplashOverlayProps) {
	return (
		<Show when={props.visible}>
			<div
				class="fixed inset-0 z-[100] flex items-center justify-center bg-[#03070b] select-none transition-opacity duration-500"
				style={{ opacity: props.progress >= 100 ? 0.98 : 1 }}
			>
				{/* Abyssal Sea Aura + Dragon Palace Silk Vignette */}
				<div
					aria-hidden="true"
					class="absolute inset-0 pointer-events-none"
					style={{
						background:
							"radial-gradient(circle at 50% 42%, rgba(45, 212, 191, 0.16) 0%, rgba(245, 158, 11, 0.08) 32%, rgba(3, 7, 11, 0.96) 72%)",
					}}
				/>

				<div class="relative z-10 w-[440px] max-w-[90vw] rounded-2xl border border-amber-400/35 bg-[#07111a]/95 p-7 shadow-[0_24px_80px_rgba(0,0,0,0.85)] backdrop-blur-xl text-center space-y-5">
					{/* Rotating Jade & Gold Sacred Halo + Dragon King Crest */}
					<div class="relative mx-auto w-28 h-28 flex items-center justify-center">
						<div
							class="absolute inset-0 rounded-full border-2 border-dashed border-amber-400/50 animate-spin"
							style={{ "animation-duration": "18s" }}
						/>
						<div
							class="absolute inset-2 rounded-full border border-teal-400/45 animate-spin"
							style={{ "animation-duration": "11s", "animation-direction": "reverse" }}
						/>
						<img
							src="./longwang-crest.png"
							alt="Longwang Crest"
							class="w-20 h-20 rounded-2xl object-contain shadow-[0_0_26px_rgba(45,212,191,0.35)]"
						/>
					</div>

					<div class="space-y-1">
						<div class="flex items-center justify-center gap-2">
							<h1 class="text-xl font-bold tracking-wide text-[#e2f1ee]">
								Longwang
							</h1>
							<span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
								龍王 · v{props.version}
							</span>
						</div>
						<p class="text-xs text-[#7ca09b]">
							Polyglot Code Studio &amp; Sovereign C++23 Dragon Kiln IDE
						</p>
					</div>

					<div class="space-y-2">
						<div class="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
							<div
								class="h-full rounded-full transition-all duration-300"
								style={{
									width: `${Math.max(8, Math.min(100, props.progress))}%`,
									background:
										"linear-gradient(90deg, #2dd4bf 0%, #f59e0b 65%, #fb7185 100%)",
								}}
							/>
						</div>
						<div class="flex items-center justify-between text-[11px] font-mono-code text-[#7ca09b]">
							<span class="truncate">{props.stage}</span>
							<span class="text-teal-300 font-semibold">{Math.round(props.progress)}%</span>
						</div>
					</div>
				</div>
			</div>
		</Show>
	);
}
