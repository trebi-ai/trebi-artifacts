// The public host page of the test: the same host.html and host.js that the module serves, but
// on the origin of the test runner, so a test can reach into the page. The pack server stays
// the origin of the runtime, the artifact page, and the bridge.
import { readFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin } from "vite";

const root = path.resolve(import.meta.dirname, "../..");

function escapeJson(text: string): string {
	return text
		.replaceAll("<", "\\u003c")
		.replaceAll(">", "\\u003e")
		.replaceAll("&", "\\u0026")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");
}

interface HostTestConfig {
	/** The origin of the pack server of the project. Each project has its own. */
	pack: string;
	page: string;
	cap: string;
	bridge?: string;
	reload?: string;
	ready?: unknown;
	title?: string;
	type?: string;
	frames?: boolean;
	popups?: boolean;
	state?: string;
	n?: number;
	of?: number;
	icon?: string;
	switch?: string;
	timeline?: unknown;
	follow?: boolean;
	version_url?: string;
	latest_url?: string;
	snapshot?: string;
	session?: { url: string };
	comments?: { url: string; version: number; crop?: string };
	export?: { url: string; formats: string[] };
	share?: { url: string; version: number; scopes: unknown[] };
}

/** Mirrors artifacts.hostCSP with absolute routes. */
function hostCSP(cfg: HostTestConfig): string {
	const connect = [cfg.bridge ?? "", `${cfg.bridge ?? ""}/confirm`];
	// The folder of the crops, up to {comment}.
	const images = [cfg.comments?.crop?.split("{comment}")[0] ?? ""];
	if (cfg.reload) connect.push(cfg.reload);
	if (cfg.export) connect.push(cfg.export.url);
	if (cfg.share) connect.push(cfg.share.url, `${cfg.share.url}/`);
	if (cfg.session) connect.push(cfg.session.url, `${cfg.session.url}/`);
	if (cfg.comments) connect.push(cfg.comments.url, `${cfg.comments.url}/`);
	if (cfg.snapshot) connect.push(cfg.snapshot);
	return [
		"default-src 'none'",
		`script-src ${cfg.pack}/_t/`,
		`style-src ${cfg.pack}/_t/ 'unsafe-inline'`,
		`connect-src ${connect.join(" ")}`,
		`frame-src ${cfg.pack}/a/${cfg.cap}/`,
		`img-src data: ${cfg.pack}/_t/ ${images.join(" ")}`,
		"base-uri 'none'",
		"form-action 'none'",
	].join("; ");
}

/** POST /__hosts {config} → an id; GET /h/<id>/ → the host page with that config. */
export function hostPagesPlugin(): Plugin {
	const hosts = new Map<string, HostTestConfig>();
	// The reload stream of each host page that a test made, by id.
	const streams = new Map<string, ServerResponse>();
	// The tree that a stream gets when it connects, by id, as JSON.
	const trees = new Map<string, string>();
	// The bodies that the snapshot route of a test got.
	const snapshotLog: string[] = [];
	let serial = 0;
	return {
		name: "trebi-test-hosts",
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				const url = new URL(req.url ?? "/", "http://x");
				// The change stream of a host page: GET keeps the SSE open, POST sends a files event,
				// POST <id>/timeline sends a timeline event, and POST <id>/tree sets the tree of the
				// next connection and sends it to an open stream. HEAD tells if a stream is open.
				if (url.pathname.startsWith("/__reload/")) {
					const [id, kind] = url.pathname.slice("/__reload/".length).split("/");
					if (req.method === "HEAD") {
						res.writeHead(streams.has(id as string) ? 200 : 404);
						res.end();
						return;
					}
					if (req.method === "POST") {
						const chunks: Buffer[] = [];
						req.on("data", (c: Buffer) => chunks.push(c));
						req.on("end", () => {
							const out = streams.get(id as string);
							const body = Buffer.concat(chunks).toString("utf8");
							if (kind === "tree") {
								trees.set(id as string, body);
								out?.write(`event: tree\ndata: ${body}\n\n`);
								res.writeHead(200, { "Content-Type": "text/plain" });
								res.end("ok");
								return;
							}
							if (!out) {
								res.writeHead(404, { "Content-Type": "text/plain" });
								res.end("no stream");
								return;
							}
							if (kind === "timeline") out.write(`event: timeline\ndata: ${body}\n\n`);
							else
								out.write(
									`event: files\ndata: ${JSON.stringify({ paths: JSON.parse(body || "[]") })}\n\n`,
								);
							res.writeHead(200, { "Content-Type": "text/plain" });
							res.end("ok");
						});
						return;
					}
					if (req.method !== "GET") return next();
					res.writeHead(200, {
						"Content-Type": "text/event-stream",
						"Cache-Control": "no-store",
						Connection: "keep-alive",
						"Access-Control-Allow-Origin": "*",
					});
					res.write(": connected\n\n");
					const tree = trees.get(id as string);
					if (tree) res.write(`event: tree\ndata: ${tree}\n\n`);
					streams.set(id as string, res);
					req.on("close", () => {
						if (streams.get(id as string) === res) streams.delete(id as string);
					});
					return;
				}
				// The snapshot route of a test: POST answers {version, unchanged}; the paths
				// /__snapshot/unchanged and /__snapshot/fail answer a host that finds no change,
				// or an error envelope. GET /__snapshot/log lists the bodies that the route got.
				if (url.pathname === "/__snapshot/log" && req.method === "GET") {
					res.writeHead(200, { "Content-Type": "application/json" });
					res.end(JSON.stringify(snapshotLog));
					return;
				}
				if (url.pathname.startsWith("/__snapshot") && req.method === "POST") {
					const chunks: Buffer[] = [];
					req.on("data", (c: Buffer) => chunks.push(c));
					req.on("end", () => {
						snapshotLog.push(Buffer.concat(chunks).toString("utf8"));
						const json = (status: number, value: unknown) => {
							res.writeHead(status, { "Content-Type": "application/json" });
							res.end(JSON.stringify(value));
						};
						if (url.pathname === "/__snapshot/fail")
							return json(400, {
								error: { code: "invalid", message: "The draft has no content yet." },
							});
						if (url.pathname === "/__snapshot/unchanged")
							return json(200, { version: 4, unchanged: true });
						json(200, { version: 5, unchanged: false });
					});
					return;
				}
				if (req.method === "POST" && url.pathname === "/__hosts") {
					const chunks: Buffer[] = [];
					req.on("data", (c: Buffer) => chunks.push(c));
					req.on("end", () => {
						const id = `h${++serial}`;
						hosts.set(id, JSON.parse(Buffer.concat(chunks).toString("utf8")) as HostTestConfig);
						res.writeHead(200, { "Content-Type": "text/plain" });
						res.end(id);
					});
					return;
				}
				const m = /^\/h\/([^/]+)\/$/.exec(url.pathname);
				if (!m) return next();
				const cfg = hosts.get(m[1] as string);
				if (!cfg) {
					res.writeHead(404, { "Content-Type": "text/plain" });
					res.end("no host page");
					return;
				}
				let html = readFileSync(path.join(root, "dist/host.html"), "utf8");
				html = html.replace(
					'src="/_t/elements@1/host.js"',
					`src="${cfg.pack}/_t/elements@1/host.js"`,
				);
				html = html.replace(
					'href="/_t/elements@1/assets/apple-touch-icon.png"',
					`href="${cfg.pack}/_t/elements@1/assets/apple-touch-icon.png"`,
				);
				const script = `<script type="application/json" id="trebi-host">${escapeJson(JSON.stringify(cfg))}</script>`;
				html = html.replace("<!--trebi:host-->", script);
				res.writeHead(200, {
					"Content-Type": "text/html; charset=utf-8",
					"Content-Security-Policy": hostCSP(cfg),
					"X-Content-Type-Options": "nosniff",
					"Referrer-Policy": "no-referrer",
					"Cache-Control": "no-store",
				});
				res.end(html);
			});
		},
	};
}
