import type { ElectrobunConfig } from "electrobun";

export default {
	app: {
		name: "Longwang",
		identifier: "dev.longwang.editor",
		version: "0.1.0",
	},
	build: {
		mainProcess: "bun",
		bun: {
			entrypoint: "src/bun/index.ts",
		},
		copy: {
			"dist/index.html": "views/mainview/index.html",
			"dist/assets": "views/mainview/assets",
			"dist/backdrops": "views/mainview/backdrops",
			"CHANGELOG.md": "CHANGELOG.md",
			"native/build/longwang_core.dll": "bin/longwang_core.dll",
			"native/build/extensions/dragon_metrics_ext.dll": "bin/extensions/dragon_metrics_ext.dll",
		},
		watchIgnore: ["dist/**", "native/build/**"],
		mac: {
			bundleCEF: false,
		},
		linux: {
			bundleCEF: false,
		},
		win: {
			bundleCEF: false,
		},
	},
} satisfies ElectrobunConfig;
