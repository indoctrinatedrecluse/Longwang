// @hutch cli=0.30.0 cottontail=0.7.3
export default {
	scripts: {
		install: ["hutch", "install", "--frozen-lockfile"],
		"build:native": "powershell -ExecutionPolicy Bypass -File scripts/build-native.ps1",
		start: "hutch run build:native && hutch electrobun prepare && hutch pm exec -- vite build && hutch electrobun dev",
		dev: "hutch run build:native && hutch electrobun prepare && hutch pm exec -- vite build && hutch electrobun dev --watch",
		"dev:hmr": ["hutch", "pm", "exec", "--", "concurrently", "hutch run hmr", "hutch run start"],
		hmr: "hutch electrobun prepare && hutch pm exec -- vite --port 5173",
		build: "hutch run build:native && hutch electrobun prepare && hutch pm exec -- vite build && hutch electrobun build --env=stable",
		"build:canary": "hutch run build:native && hutch electrobun prepare && hutch pm exec -- vite build && hutch electrobun build --env=canary",
	},
	electrobun: {
		version: "2.0.7",
	},
};
