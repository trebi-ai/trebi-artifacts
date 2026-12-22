import { defineConfig, type Plugin } from "vite";
import { ICONS } from "./src/app/icons";

const icons: Plugin = {
	name: "trebi-icons",
	generateBundle() {
		this.emitFile({ type: "asset", fileName: "icons.json", source: JSON.stringify(ICONS) });
	},
};

// The pack app@1. The page loads the runtime and the elements from elements@1, so that it
// has one copy of each.
export default defineConfig({
	plugins: [icons],
	build: {
		target: "es2022",
		outDir: "dist-app",
		emptyOutDir: true,
		sourcemap: false,
		lib: {
			entry: { index: "src/app/index.ts" },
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
