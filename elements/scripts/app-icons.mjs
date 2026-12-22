// Writes the icon set of apps from app-icons.txt and the Lucide package:
//   node scripts/app-icons.mjs [out]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const lucide = path.join(root, "node_modules/lucide-react");
const out = process.argv[2] ?? path.resolve(root, "../contract/app-design/icons.json");
const { version } = JSON.parse(readFileSync(path.join(lucide, "package.json"), "utf8"));

const rows = readFileSync(path.join(import.meta.dirname, "app-icons.txt"), "utf8")
	.split("\n")
	.filter((line) => line && !line.startsWith("#"))
	.map((line) => line.split("|"))
	.sort(([a], [b]) => (a < b ? -1 : 1));

// A renamed Lucide icon keeps its old name as a file that exports the new one.
const iconData = async (name) => {
	const file = path.join(lucide, "dist/esm/icons", `${name}.mjs`);
	const alias = /from '\.\/(.+)\.mjs'/.exec(readFileSync(file, "utf8").split("\n")[0]);
	return alias ? iconData(alias[1]) : (await import(pathToFileURL(file).href)).__iconData;
};

const glyphs = [];
for (const [name, label, tags] of rows) {
	const nodes = (await iconData(name)).node.map(([kind, { key, ...attrs }]) => [kind, attrs]);
	glyphs.push(JSON.stringify({ name, label, tags: tags.split(" "), nodes }));
}

writeFileSync(
	out,
	`{"version": ${JSON.stringify(version)}, "license": "ISC", "glyphs": [\n${glyphs.join(",\n")}\n]}\n`,
);
