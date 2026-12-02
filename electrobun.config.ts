import type { ElectrobunConfig } from "electrobun";

export default {
	app: {
		name: "Longwang",
		identifier: "dev.longwang.editor",
		version: "0.5.1",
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
			"dist/longwang-crest.png": "views/mainview/longwang-crest.png",
			"assets/longwang.ico": "longwang.ico",
			"CHANGELOG.md": "CHANGELOG.md",
			"LICENSE": "LICENSE",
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
			icon: "assets/longwang.ico",
		},
	},
} satisfies ElectrobunConfig;
