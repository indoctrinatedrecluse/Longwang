import type { LicenseMode } from "../../shared/licenseTypes";

export interface LicenseBadgeProps {
	mode: LicenseMode;
	trialDaysRemaining?: number;
	expired?: boolean;
	variant?: "compact" | "hero";
	onClick?: () => void;
	title?: string;
}

export default function LicenseBadge(props: LicenseBadgeProps) {
	const isHero = () => props.variant === "hero";

	const badgeClass = () => {
		if (props.mode === "admin") return "lw-badge-admin";
		if (props.mode === "dev") return "lw-badge-dev";
		if (props.mode === "user") return "lw-badge-user";
		return "lw-badge-trial";
	};

	const label = () => {
		if (props.mode === "admin") return isHero() ? "ADMIN SOVEREIGN · 龍王御印" : "ADMIN";
		if (props.mode === "dev") return isHero() ? "DEV FORGE EDITION" : "DEV";
		if (props.mode === "user") return isHero() ? "USER LICENSED EDITION" : "USER";
		if (props.expired) return isHero() ? "TRIAL EXPIRED" : "EXPIRED";
		const days = props.trialDaysRemaining ?? 60;
		return isHero() ? `EVALUATION TRIAL · ${days} DAYS LEFT` : `TRIAL ${days}D`;
	};

	const TierEmblem = () => {
		if (props.mode === "admin") {
			// Crown / Imperial Dragon Seal SVG
			return (
				<svg
					viewBox="0 0 24 24"
					fill="none"
					class={isHero() ? "w-5 h-5 shrink-0" : "w-3.5 h-3.5 shrink-0"}
				>
					<path
						d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"
						fill="currentColor"
						fill-opacity="0.28"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linejoin="round"
					/>
					<circle cx="12" cy="14" r="1.6" fill="#fb7185" />
				</svg>
			);
		}
		if (props.mode === "dev") {
			// Dual-spark / Forged Diamond Crest
			return (
				<svg
					viewBox="0 0 24 24"
					fill="none"
					class={isHero() ? "w-4.5 h-4.5 shrink-0" : "w-3 h-3 shrink-0"}
				>
					<path
						d="M12 2L20 9.5L12 22L4 9.5L12 2Z"
						fill="currentColor"
						fill-opacity="0.2"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linejoin="round"
					/>
					<path d="M9 12l2-2-2-2m4 4h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
				</svg>
			);
		}
		if (props.mode === "user") {
			// Jade Pearl Shield SVG
			return (
				<svg
					viewBox="0 0 24 24"
					fill="none"
					class={isHero() ? "w-4 h-4 shrink-0" : "w-3 h-3 shrink-0"}
				>
					<path
						d="M12 3l7 3v5.5c0 4.4-2.9 8.2-7 9.5-4.1-1.3-7-5.1-7-9.5V6l7-3z"
						fill="currentColor"
						fill-opacity="0.18"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linejoin="round"
					/>
					<path d="M9.5 12l1.8 1.8 3.4-3.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
				</svg>
			);
		}
		// Subtle Trial hourglass SVG
		return (
			<svg
				viewBox="0 0 24 24"
				fill="none"
				class={isHero() ? "w-4 h-4 shrink-0" : "w-3 h-3 shrink-0"}
			>
				<path
					d="M6 3h12M6 21h12M8 3v4c0 2.5 4 4.5 4 5s-4 2.5-4 5v4M16 3v4c0 2.5-4 4.5-4 5s4 2.5 4 5v4"
					stroke="currentColor"
					stroke-width="1.7"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		);
	};

	const inner = () => (
		<>
			<TierEmblem />
			<span class="font-mono-code tracking-wider font-semibold whitespace-nowrap">
				{label()}
			</span>
		</>
	);

	if (props.onClick) {
		return (
			<button
				type="button"
				onClick={props.onClick}
				title={props.title ?? "View or Activate Longwang License"}
				class={`${badgeClass()} ${
					isHero()
						? "px-3 py-1.5 text-xs rounded-[var(--lw-radius)]"
						: "px-2 py-0.5 text-[10px] rounded-[calc(var(--lw-radius)-2px)]"
				} inline-flex items-center gap-1.5 transition-all hover:brightness-110 cursor-pointer shrink-0`}
			>
				{inner()}
			</button>
		);
	}

	return (
		<span
			title={props.title}
			class={`${badgeClass()} ${
				isHero()
					? "px-3.5 py-1.5 text-xs rounded-[var(--lw-radius)]"
					: "px-2 py-0.5 text-[10px] rounded-[calc(var(--lw-radius)-2px)]"
			} inline-flex items-center gap-1.5 shrink-0`}
		>
			{inner()}
		</span>
	);
}
