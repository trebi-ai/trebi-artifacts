import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { appIcons, ICONS } from "./src/app/icons";

// icons.json lists each name that the kit draws. The views page is a static file.
const files: Plugin = {
	name: "trebi-app-files",
	async generateBundle() {
		const icons = { ...(await appIcons()), ...ICONS };
		this.emitFile({ type: "asset", fileName: "icons.json", source: JSON.stringify(icons) });
		const page = readFileSync("src/app/views.html");
		this.emitFile({ type: "asset", fileName: "views.html", source: page });
	},
};

// The pack app@1. The page loads the runtime and the elements from elements@1, so that it
// has one copy of each.
export default defineConfig({
	plugins: [files],
	build: {
		target: "es2022",
		outDir: "dist-app",
		emptyOutDir: true,
		sourcemap: false,
		lib: {
			entry: { index: "src/app/index.ts", views: "src/app/views.ts", probe: "src/app/probe.ts" },
			formats: ["es"],
			fileName: (_format, name) => `${name}.js`,
		},
		rollupOptions: {
			external: ["@trebi/elements"],
			output: {
				paths: { "@trebi/elements": "/_t/elements@1/index.js" },
				chunkFileNames: "chunks/[name]-[hash].js",
			},
		},
	},
});
