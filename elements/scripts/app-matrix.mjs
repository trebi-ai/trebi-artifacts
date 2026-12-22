// Opens each route of the car care example on each engine, size and theme, and runs the
// probe. Any finding fails. Run it after `pnpm build`.
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium, devices, webkit } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path) => readFileSync(`${root}${path}`);
const shots = `${root}test/app/__screenshots__`;
const origin = "http://trebi.test";
const base = "/apps/garage/";

const desktop = { viewport: { width: 1280, height: 800 } };
const touch = (width, height) => ({ viewport: { width, height }, hasTouch: true, isMobile: true });
const engines = [
	[chromium, { phone: touch(390, 844), tablet: touch(820, 1180), desktop }],
	[webkit, { phone: devices["iPhone 14"], tablet: devices["iPad (gen 7)"], desktop }],
];
const routes = [
	"",
	"#/history",
	"#/history/svc_1",
	"#/history/new",
	"#/history/svc_1/edit",
	"#/schedule",
	"#/status",
	"#/spend",
];

const views = JSON.parse(read("examples/app/car-care.views.json"));
const config = JSON.stringify({ title: "Car care", icon: "car", views }).replaceAll("<", "\\u003c");
const pages = {
	hand: () => read("examples/app/car-care.html"),
	views: () =>
		read("dist-app/views.html")
			.toString()
			.replace(
				"<!--trebi:app-->",
				`<script type="application/json" id="trebi-app">${config}</script>`,
			),
};

// The records stand-in of the browser tests. It goes before the runtime, which stays real.
const stub = await build({
	stdin: {
		contents: `import { startCarCare } from "./test/helpers/carCare";
			startCarCare();
			delete window.trebi;`,
		resolveDir: root,
	},
	bundle: true,
	write: false,
	format: "iife",
});

const ready = {
	v: "trebi-artifact/1",
	type: "ready",
	artifact: { id: "garage", version: 1, title: "Car care", type: "app" },
	capabilities: [],
	viewer: { kind: "owner", id: "owner" },
};

async function answer(route) {
	const { pathname } = new URL(route.request().url());
	if (pathname === `${base}_trebi/bridge`) {
		const { hello, request } = route.request().postDataJSON();
		const reply = { v: ready.v, type: "response", id: request?.id, result: {} };
		return route.fulfill({ json: hello ? ready : reply });
	}
	const name = /^\/apps\/garage\/(hand|views)$/.exec(pathname)?.[1];
	if (name) return route.fulfill({ contentType: "text/html", body: pages[name]() });
	const lib = /^\/_t\/(elements|app)@1\/(.+)$/.exec(pathname);
	if (!lib) return route.fulfill({ status: pathname === "/favicon.ico" ? 204 : 404 });
	const path = `${root}${lib[1] === "app" ? "dist-app" : "dist"}/${lib[2]}`;
	const types = { ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
	return route.fulfill({ path, contentType: types[extname(path)] });
}

rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const failures = [];
let count = 0;

for (const [engine, sizes] of engines) {
	const browser = await engine.launch();
	for (const [size, device] of Object.entries(sizes)) {
		for (const colorScheme of ["dark", "light"]) {
			const context = await browser.newContext({ ...device, colorScheme });
			await context.route(`${origin}/**`, answer);
			await context.addInitScript({ content: stub.outputFiles[0].text });
			for (const kind of Object.keys(pages)) {
				for (const hash of routes) {
					const at = `${engine.name()} ${size} ${colorScheme} ${kind} ${hash || "#/"}`;
					const page = await context.newPage();
					page.on("pageerror", (e) => failures.push(`${at}: page error: ${e.message}`));
					page.on("console", (m) => {
						if (m.type() === "error") failures.push(`${at}: console: ${m.text()}`);
					});
					// The data of the example is around this day.
					await page.clock.setFixedTime(new Date("2026-12-15T12:00:00"));
					await page.goto(`${origin}${base}${kind}${hash}`, { waitUntil: "networkidle" });
					await page.addScriptTag({ type: "module", url: "/_t/app@1/probe.js" });
					await page.waitForFunction(() => window.__trebiProbe);
					const { findings } = await page.evaluate((targets) => {
						return window.__trebiProbe({ targets, axe: true });
					}, size !== "desktop");
					// A moderate accessibility fault is a warning of the render check, not a failure.
					for (const f of findings.filter((f) => f.impact !== "moderate"))
						failures.push(`${at}: ${f.kind} ${f.rule ?? ""} ${f.target}: ${f.message}`);
					await page.screenshot({
						path: `${shots}/${at.replaceAll(/[^a-z0-9_]+/gi, "-")}.png`,
					});
					await page.close();
					count++;
				}
			}
			await context.close();
		}
	}
	await browser.close();
}

for (const line of failures) console.error(line);
console.log(`${count} pages, ${failures.length} findings`);
process.exit(failures.length > 0 ? 1 : 0);
