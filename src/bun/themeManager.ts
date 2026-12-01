import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { LongwangTheme } from "../shared/themeTypes";
import type { SqliteStore } from "./sqliteStore";

export const BUILTIN_THEMES: LongwangTheme[] = [
	{
		format: "longwang-theme/v1",
		id: "east-sea-abyss",
		name: "East Sea Crystal Palace",
		hanzi: "東海水晶宮",
		author: "Longwang Studio",
		mode: "dark",
		builtin: true,
		backdropOpacity: 0.38,
		radiusStyle: "imperial",
		tokens: {
			bgVoid: "rgba(6, 11, 16, 0.72)",
			bgPanel: "rgba(9, 17, 24, 0.82)",
			bgElevated: "rgba(16, 30, 42, 0.90)",
			border: "rgba(45, 212, 191, 0.22)",
			text: "#e2f1ee",
			muted: "#7ca09b",
			jade: "#2dd4bf",
			amber: "#f59e0b",
			cinnabar: "#e11d48",
			scrollbarThumb: "#254a4a",
			scrollbarTrack: "#060b10",
			accentGlow: "rgba(45, 212, 191, 0.35)",
			buttonBg: "rgba(15, 28, 38, 0.85)",
			buttonHoverBg: "rgba(45, 212, 191, 0.16)",
			buttonText: "#e2f1ee",
			menuBg: "rgba(8, 16, 24, 0.96)",
			menuBorder: "rgba(245, 158, 11, 0.35)",
			menuHoverBg: "rgba(45, 212, 191, 0.16)",
			winBtnBg: "rgba(255, 255, 255, 0.04)",
			winBtnHoverBg: "rgba(45, 212, 191, 0.22)",
			winCloseHoverBg: "rgba(225, 29, 72, 0.85)",
			sealBg: "linear-gradient(145deg, #e11d48, #9f1239)",
			sealBorder: "rgba(251, 191, 36, 0.65)",
		},
		syntax: {
			keyword: "#38bdf8",
			fn: "#2dd4bf",
			type: "#fbbf24",
			string: "#86efac",
			number: "#f59e0b",
			comment: "#64748b",
			operator: "#67e8f9",
			invalid: "#fb7185",
		},
	},
	{
		format: "longwang-theme/v1",
		id: "vermilion-imperial",
		name: "Forbidden Cinnabar Seal",
		hanzi: "朱砂龍印",
		author: "Longwang Studio",
		mode: "dark",
		builtin: true,
		backdropOpacity: 0.4,
		radiusStyle: "imperial",
		tokens: {
			bgVoid: "rgba(14, 7, 10, 0.74)",
			bgPanel: "rgba(22, 10, 14, 0.84)",
			bgElevated: "rgba(38, 16, 22, 0.92)",
			border: "rgba(245, 158, 11, 0.26)",
			text: "#f7ece9",
			muted: "#a88380",
			jade: "#fbbf24",
			amber: "#f97316",
			cinnabar: "#f43f5e",
			scrollbarThumb: "#6b2430",
			scrollbarTrack: "#0e070a",
			accentGlow: "rgba(251, 191, 36, 0.35)",
			buttonBg: "rgba(34, 14, 20, 0.85)",
			buttonHoverBg: "rgba(251, 191, 36, 0.18)",
			buttonText: "#f7ece9",
			menuBg: "rgba(20, 9, 13, 0.96)",
			menuBorder: "rgba(244, 63, 94, 0.4)",
			menuHoverBg: "rgba(251, 191, 36, 0.18)",
			winBtnBg: "rgba(255, 255, 255, 0.04)",
			winBtnHoverBg: "rgba(251, 191, 36, 0.22)",
			winCloseHoverBg: "rgba(244, 63, 94, 0.9)",
			sealBg: "linear-gradient(145deg, #fbbf24, #b45309)",
			sealBorder: "rgba(244, 63, 94, 0.75)",
		},
		syntax: {
			keyword: "#fb7185",
			fn: "#fbbf24",
			type: "#fdba74",
			string: "#fde68a",
			number: "#f97316",
			comment: "#8b6668",
			operator: "#fda4af",
			invalid: "#ef4444",
		},
	},
	{
		format: "longwang-theme/v1",
		id: "thunder-leviathan",
		name: "Storm-Tide Leviathan",
		hanzi: "雷龍怒濤",
		author: "Longwang Studio",
		mode: "dark",
		builtin: true,
		backdropOpacity: 0.42,
		radiusStyle: "pill",
		tokens: {
			bgVoid: "rgba(7, 10, 22, 0.74)",
			bgPanel: "rgba(11, 16, 34, 0.84)",
			bgElevated: "rgba(20, 28, 56, 0.90)",
			border: "rgba(56, 189, 248, 0.26)",
			text: "#e2e8f0",
			muted: "#7c8eb8",
			jade: "#38bdf8",
			amber: "#facc15",
			cinnabar: "#ec4899",
			scrollbarThumb: "#2d4375",
			scrollbarTrack: "#070a16",
			accentGlow: "rgba(56, 189, 248, 0.38)",
			buttonBg: "rgba(15, 23, 46, 0.85)",
			buttonHoverBg: "rgba(56, 189, 248, 0.18)",
			buttonText: "#e2e8f0",
			menuBg: "rgba(10, 15, 32, 0.96)",
			menuBorder: "rgba(56, 189, 248, 0.4)",
			menuHoverBg: "rgba(56, 189, 248, 0.18)",
			winBtnBg: "rgba(255, 255, 255, 0.05)",
			winBtnHoverBg: "rgba(56, 189, 248, 0.25)",
			winCloseHoverBg: "rgba(236, 72, 153, 0.85)",
			sealBg: "linear-gradient(145deg, #2563eb, #0284c7)",
			sealBorder: "rgba(250, 204, 21, 0.65)",
		},
		syntax: {
			keyword: "#a78bfa",
			fn: "#38bdf8",
			type: "#facc15",
			string: "#6ee7b7",
			number: "#fb923c",
			comment: "#64748b",
			operator: "#22d3ee",
			invalid: "#f43f5e",
		},
	},
	{
		format: "longwang-theme/v1",
		id: "jade-celadon-mist",
		name: "Celadon Porcelain Scroll",
		hanzi: "青瓷煙雨",
		author: "Longwang Studio",
		mode: "light",
		builtin: true,
		backdropOpacity: 0.24,
		radiusStyle: "sharp",
		tokens: {
			bgVoid: "rgba(244, 248, 247, 0.82)",
			bgPanel: "rgba(255, 255, 255, 0.88)",
			bgElevated: "rgba(226, 238, 235, 0.94)",
			border: "rgba(13, 148, 136, 0.26)",
			text: "#0f2224",
			muted: "#4d6b68",
			jade: "#0f766e",
			amber: "#b45309",
			cinnabar: "#be123c",
			scrollbarThumb: "#648b86",
			scrollbarTrack: "#e2ecea",
			accentGlow: "rgba(15, 118, 110, 0.25)",
			buttonBg: "rgba(232, 242, 240, 0.9)",
			buttonHoverBg: "rgba(15, 118, 110, 0.14)",
			buttonText: "#0f2224",
			menuBg: "rgba(255, 255, 255, 0.97)",
			menuBorder: "rgba(180, 83, 9, 0.32)",
			menuHoverBg: "rgba(15, 118, 110, 0.12)",
			winBtnBg: "rgba(15, 34, 36, 0.06)",
			winBtnHoverBg: "rgba(15, 118, 110, 0.18)",
			winCloseHoverBg: "rgba(190, 18, 60, 0.9)",
			sealBg: "linear-gradient(145deg, #be123c, #881337)",
			sealBorder: "rgba(180, 83, 9, 0.65)",
		},
		syntax: {
			keyword: "#0369a1",
			fn: "#0f766e",
			type: "#b45309",
			string: "#15803d",
			number: "#c2410c",
			comment: "#64748b",
			operator: "#0e7490",
			invalid: "#be123c",
		},
	},
];

export class ThemeManager {
	private store: SqliteStore;
	private themesDir: string;

	constructor(store: SqliteStore, themesDir = join(homedir(), ".longwang", "themes")) {
		this.store = store;
		this.themesDir = themesDir;
		mkdirSync(this.themesDir, { recursive: true });
	}

	listThemes(workspaceRoot?: string): {
		themes: LongwangTheme[];
		activeThemeId: string;
		themesDir: string;
	} {
		const map = new Map<string, LongwangTheme>();
		for (const t of BUILTIN_THEMES) {
			map.set(t.id, t);
		}

		const dirs = [this.themesDir];
		if (workspaceRoot) {
			dirs.push(join(workspaceRoot, ".longwang", "themes"));
		}

		for (const dir of dirs) {
			if (!existsSync(dir)) continue;
			try {
				for (const file of readdirSync(dir)) {
					if (!file.toLowerCase().endsWith(".lwtheme")) continue;
					const full = join(dir, file);
					try {
						const parsed = JSON.parse(readFileSync(full, "utf8")) as LongwangTheme;
						if (parsed?.id && parsed?.tokens && parsed?.syntax) {
							map.set(parsed.id, {
								...parsed,
								builtin: false,
								filePath: full,
							});
						}
					} catch {
						// Ignore malformed custom theme
					}
				}
			} catch {}
		}

		const activeThemeId =
			this.store.getSession("activeThemeId") ?? BUILTIN_THEMES[0].id;
		return {
			themes: [...map.values()],
			activeThemeId: map.has(activeThemeId) ? activeThemeId : BUILTIN_THEMES[0].id,
			themesDir: this.themesDir,
		};
	}

	setActiveTheme(themeId: string): void {
		this.store.setSession("activeThemeId", themeId);
	}

	saveCustomTheme(theme: LongwangTheme, workspaceRoot?: string): {
		ok: boolean;
		filePath: string;
		themes: LongwangTheme[];
		activeThemeId: string;
	} {
		const slug =
			theme.id
				.toLowerCase()
				.replace(/[^a-z0-9-]+/g, "-")
				.replace(/^-|-$/g, "") || `custom-${Date.now()}`;
		const filePath = join(this.themesDir, `${slug}.lwtheme`);
		const payload: LongwangTheme = {
			...theme,
			format: "longwang-theme/v1",
			id: slug,
			builtin: false,
		};
		writeFileSync(filePath, JSON.stringify(payload, null, 2), "utf8");
		this.setActiveTheme(slug);
		const listed = this.listThemes(workspaceRoot);
		return {
			ok: true,
			filePath,
			themes: listed.themes,
			activeThemeId: listed.activeThemeId,
		};
	}

	importThemeFile(filePath: string, workspaceRoot?: string): {
		ok: boolean;
		error?: string;
		themes: LongwangTheme[];
		activeThemeId: string;
	} {
		try {
			const parsed = JSON.parse(readFileSync(filePath, "utf8")) as LongwangTheme;
			if (!parsed?.tokens || !parsed?.syntax) {
				throw new Error("Invalid .lwtheme file: missing tokens or syntax map.");
			}
			const id = parsed.id || basename(filePath, ".lwtheme");
			const res = this.saveCustomTheme({ ...parsed, id }, workspaceRoot);
			return {
				ok: true,
				themes: res.themes,
				activeThemeId: res.activeThemeId,
			};
		} catch (err) {
			const listed = this.listThemes(workspaceRoot);
			return {
				ok: false,
				error: err instanceof Error ? err.message : String(err),
				themes: listed.themes,
				activeThemeId: listed.activeThemeId,
			};
		}
	}
}
