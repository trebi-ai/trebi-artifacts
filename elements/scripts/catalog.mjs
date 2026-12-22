// Writes catalog.json and the schemas of the parts into the pack app@1:
//   node scripts/catalog.mjs [out]
// The icon names come from icons.json of the same folder.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(root, process.argv[2] ?? "dist-app");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

mkdirSync(path.join(out, "schema"), { recursive: true });
const copy = (file) => {
	cpSync(path.join(root, "schema", file), path.join(out, "schema", path.basename(file)));
	return read(path.join(root, "schema", file));
};
const element = (pack, file) => {
	const s = copy(file);
	return {
		tag: s.title,
		pack,
		summary: s.description,
		attributes: Object.fromEntries(
			Object.entries(s.properties).map(([name, p]) => [name, p.description ?? ""]),
		),
		events: Object.keys(s["x-events"] ?? {}),
		slots: s["x-slots"] ?? [],
		parts: s["x-parts"] ?? [],
		example: s.examples[0],
		schema: `schema/${path.basename(file)}`,
	};
};

const elements = [
	...readdirSync(path.join(root, "schema/app"))
		.filter((f) => f !== "views.schema.json")
		.sort()
		.map((f) => element("app@1", `app/${f}`)),
	...["t-table", "t-chart", "t-kpi"].map((t) => element("elements@1", `${t}.schema.json`)),
];
// The spec of a chart refers to it.
copy("trebi-chart-1.schema.json");

const views = Object.values(copy("app/views.schema.json").$defs).map((v) => ({
	type: v.title,
	element: v["x-element"],
	summary: v.description,
	keys: Object.fromEntries(
		Object.entries(v.properties)
			.filter(([key]) => key !== "type")
			.map(([key, p]) => [key, p.description ?? ""]),
	),
	example: v.examples[0],
}));

const icons = path.join(out, "icons.json");
writeFileSync(
	path.join(out, "catalog.json"),
	`${JSON.stringify({ v: 1, pack: "app@1", elements, views, icons: existsSync(icons) ? Object.keys(read(icons)) : [] }, null, "\t")}\n`,
);
