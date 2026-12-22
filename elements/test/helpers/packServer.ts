// A small stand-in for the trebi daemon. It serves the packed elements and react trees at
// /_t/<lib>@<major>/ and the pages of a test at /a/<id>/, with the headers of trebi.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { buildSync } from "esbuild";
import type { AgentSession, SessionLink } from "../../src/host/sessionChip";
import type { Batch, CommentRecord } from "../../src/runtime/protocol";

const root = path.resolve(import.meta.dirname, "../..");

/** The dataset that the server offers at /a/<id>/data/deals/. It is the fixture of trebi. */
const datasetDir = path.join(root, "../contract/dataset");
/** The cases of the match of an anchor. The server offers the files of their bundles as pages of a test. */
const anchorDir = path.join(root, "../contract/anchor");

/** The three sessions that the session route of a test lists. The last turn of s1 and of s2 was 3 min ago. A POST links s1 live and s2 queued. s3 ends before a pick: the POST answers 409. */
function sessions(): AgentSession[] {
	const lastTurn = new Date(Date.now() - 185_000).toISOString();
	return [
		{
			id: "s1",
			agent: "claude",
			title: "plan the header of the page",
			folder: "/Users/me/Projects/acme",
			lastTurn,
		},
		{
			id: "s2",
			agent: "opencode",
			title: "write the guide of the chart",
			folder: "/Users/me/Projects/acme-web",
			lastTurn,
		},
		{
			id: "s3",
			agent: "claude",
			title: "refactor the store",
			folder: "/Users/me/Projects/acme-api",
		},
	];
}
const NO_LINK: SessionLink = { state: "none" };
/** The crops of the comments route of a test, by the kind of the anchor: a PNG with the mark of the kind. The daemon makes the real ones with Chrome. */
const CROPS: Record<string, string> = {
	point:
		"iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAIAAABMXPacAAABf0lEQVR42u3c0bHBUBSG0d2pDnSgForQiwaMFx144cF4QubIOcmOk5X5Grj/YuKSJE7nmxILEwAAIAAABACAAAAQAAACAEAAAHTdZnssD0Da9FMzhN1zJcL6uQax5ul3h2tJkzLECtcv3L1QAsAP64+efpgBwHzrNzcI6+caRPfrN59+gAHArOs3MQAA4J/XrzcI6+ca9Akw8/rvBgAArGz90QYAAPz56bfyVBxe/rlvAgAAAAAAAAAAAAAAAAAAAAAAAAAAfBvq21C/BwAA4DdhAABcF8TAlXFfur8O14amAVz2AWBBAO4PyAdwh0w+gHvE8gHcJZkP4D7hfAB3yucDeFZEs/+2Ph5PgIHD01LavMzHVfgByfOC5ngH1DBM99et5Ryw2AAAAAAAAAAAAAAAAFD9mzAAAQAgAAAEAIAAABAAAAIAQAAACAAAAQAgAAAEAIAAAABgBQAABACAAAAQAAACAEAAAAgAAAEAIAAABACAAAAQAAACAEAAeukBIwVoxhEvwuAAAAAASUVORK5CYII=",
	region:
		"iVBORw0KGgoAAAANSUhEUgAAAKAAAAA8CAIAAABuCSZCAAAA50lEQVR42u3dsQ3EIBAEQCqhdecUZtGFnTlAIjIycJ7XhpfAJM9Kf5/OIzWpJTcxs++MWwg+052T3QM4PnAtGXDw0I0O7AoAC2ABLFO+SAOO/g5+Hkyi6BDAAlgAiy5avumirxmfife13XnT3w4MGDBgwIABr3DeAV004GXPO6aLBrw68Mt3MGDAgAEDBgx4ThcNePV3sC5a0QEYMGDAgAED1kUD1kUDVnQABgwYMGDAumjAumjAig7AgAGLHR1iR4fY0SF+AC6ABTBgwHZ0yM93dIiiQwALYAEs/S7aP0lFnUluIfbMDVk8tyo4J0b1AAAAAElFTkSuQmCC",
	board:
		"iVBORw0KGgoAAAANSUhEUgAAAKAAAABkCAIAAACO1KzYAAABAElEQVR42u3csQ2AIBRFUcaxMLF3KSdwF4ezgxgaEzvdwMLqg+fmLQCnJaRhnK3jJVcA2AAbYANsgA2wAQZsgA2wBQC+1XWAAQuwAAuwAAuwAAMWYPUFvG45zkq9rNQLMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgyYLmDAgAEDBgwYMGDAgAEDBgwYMGDA/wSWLxwEWIAFWIAFGLAAC7AAKwDwtOzt7uVc+TjbHWDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDjgksz2YFWIAFWIAFGLAAC7AAC7C+9gD15FXohXtzWQAAAABJRU5ErkJggg==",
};
/** A link to a session that ended: s3 before its end. */
const BROKEN: SessionLink = {
	state: "broken",
	session: {
		id: "s3",
		agent: "claude",
		title: "refactor the store",
		folder: "/Users/me/Projects/acme-api",
	},
	reason: "The session ended.",
};

interface Manifest {
	files: Record<string, { sha256: string; encoding?: string; immutable: boolean }>;
}

const types: Record<string, string> = {
	".js": "text/javascript",
	".css": "text/css",
	".json": "application/json",
	".html": "text/html; charset=utf-8",
	".wasm": "application/wasm",
	".png": "image/png",
	".svg": "image/svg+xml",
};

/** Mirrors artifacts.ContentCSP in trebi: the policy of a page and its files. The canvas viewer page gets frames. */
export function contentCSP(origin: string, id: string, frames = false): string {
	const base = `${origin}/a/${id}/`;
	const runtime = `${origin}/_t/`;
	const cdn =
		"https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com https://cdn.tailwindcss.com https://fonts.googleapis.com https://fonts.gstatic.com";
	return [
		"sandbox allow-scripts",
		"default-src 'none'",
		`script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' ${base} ${runtime} ${cdn}`,
		`style-src 'unsafe-inline' ${base} ${runtime} ${cdn}`,
		`font-src data: ${base} ${runtime} ${cdn}`,
		`img-src data: blob: ${base}`,
		`media-src data: blob: ${base}`,
		`worker-src blob: ${base} ${runtime}`,
		`connect-src ${base} ${runtime}`,
		"form-action 'none'",
		"base-uri 'none'",
		`frame-src ${frames ? base : "'none'"}`,
	].join("; ");
}

/** The shell page of a React page. The trebi side builds the same HTML. */
export function shellPage(
	title: string,
	imports: Record<string, string>,
	extra: { head?: string; body?: string } = {},
): string {
	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<script type="importmap">${JSON.stringify({ imports })}</script>
<link rel="stylesheet" href="/_t/react@1/theme.css">
<link rel="stylesheet" href="__build/app.css">
<script src="/_t/react@1/tailwind.js"></script>
${extra.head ?? ""}
</head>
<body>
<div id="root"></div>
<script type="module">
import { mount } from "/_t/react@1/boot.js";
import * as page from "./__build/app.js";
mount(page, document.getElementById("root"));
</script>
${extra.body ?? ""}
</body>
</html>
`;
}

/** The compile step of trebi: bundle one file, keep every bare import for the import map. */
function compile(source: string, file: string): string {
	const loader = file.endsWith(".tsx") ? "tsx" : "jsx";
	const result = buildSync({
		stdin: { contents: source, loader, sourcefile: file, resolveDir: root },
		bundle: true,
		format: "esm",
		jsx: "automatic",
		packages: "external",
		write: false,
	});
	return result.outputFiles[0]?.text ?? "";
}

/** One request that the server got for a data file. */
export interface DataRequest {
	id: string;
	method: string;
	path: string;
	range: string | null;
	origin: string | null;
}

export interface PackServer {
	origin: string;
	close(): Promise<void>;
}

export async function startPackServer(packDir: string): Promise<PackServer> {
	const manifests = new Map<string, Manifest>();
	for (const tree of ["elements@1", "react@1"]) {
		manifests.set(
			tree,
			JSON.parse(readFileSync(path.join(packDir, tree, "manifest.json"), "utf8")),
		);
	}
	const imports = JSON.parse(
		readFileSync(path.join(packDir, "react@1/importmap.json"), "utf8"),
	).imports;
	const pages = new Map<string, Map<string, { body: Buffer | string; type: string }>>();
	// The pages whose index.html shows the files of the page in frames, as the canvas viewer does.
	const framed = new Set<string>();
	// The page files that a browser asked for, for each page id.
	const pageLog: { id: string; path: string }[] = [];
	let origin = "";

	const log: DataRequest[] = [];
	// The calls that the stand-in bridge got, by cap. A test reads them at /__bridge.
	const bridgeLog: { cap: string; body: Record<string, unknown> }[] = [];
	const pendingConfirms = new Map<string, string>();
	// The calls that the export route of a test got.
	const exportLog: { format: string; board: string | null }[] = [];
	// The shares of a test, by key, and the calls that the share route got.
	const shares = new Map<
		string,
		{
			id: string;
			url: string;
			version?: number;
			createdAt: string;
			revokedAt?: string;
		}[]
	>();
	const shareLog: { key: string; method: string; version: number | null }[] = [];
	// The link of a test, by key. A key starts with no link, a key that starts with "b" starts
	// with a broken link, and a key that starts with "e" lists no running session. sessionLog
	// holds the calls that the session route got.
	const links = new Map<string, SessionLink>();
	const sessionLog: { key: string; method: string; route: string; session: string | null }[] = [];
	// The comments of a test, by key, and the calls that the comments route got. A POST adds a
	// pending comment with the next id. POST /seed sets the list. POST /stream sends a comments
	// frame to each open stream of the key.
	const comments = new Map<string, CommentRecord[]>();
	// The batches with open comments of the comments route of a test, with their delivery.
	const batches = new Map<string, Batch[]>();
	const commentLog: { key: string; method: string; route: string; body: unknown }[] = [];
	const commentStreams = new Map<string, ServerResponse[]>();
	let commentSerial = 0;

	const send = (
		res: ServerResponse,
		status: number,
		body: Buffer | string,
		headers: Record<string, string> = {},
	) => {
		res.writeHead(status, { "Access-Control-Allow-Origin": "*", ...headers });
		res.end(body);
	};

	const serveRuntime = (req: IncomingMessage, res: ServerResponse, tree: string, name: string) => {
		const entry = manifests.get(tree)?.files[name];
		if (!entry) return send(res, 404, "not found");
		let body = readFileSync(path.join(packDir, tree, name));
		const headers: Record<string, string> = {
			"Content-Type": types[path.extname(name)] ?? "application/octet-stream",
			"Cross-Origin-Resource-Policy": "cross-origin",
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": entry.immutable ? "public, max-age=31536000, immutable" : "no-cache",
			ETag: `"${entry.sha256}"`,
		};
		if (entry.encoding === "gzip") {
			if (String(req.headers["accept-encoding"]).includes("gzip"))
				headers["Content-Encoding"] = "gzip";
			else body = gunzipSync(body);
		}
		send(res, 200, body, headers);
	};

	// A dataset file, as the content link serves it: with range reads and CORS.
	const serveData = (
		req: IncomingMessage,
		res: ServerResponse,
		id: string,
		ds: string,
		name: string,
	) => {
		log.push({
			id,
			method: req.method ?? "GET",
			path: `${ds}/${name}`,
			range: (req.headers.range as string | undefined) ?? null,
			origin: (req.headers.origin as string | undefined) ?? null,
		});
		const file = path.join(datasetDir, name);
		if (
			ds !== "deals" ||
			!file.startsWith(datasetDir) ||
			!existsSync(file) ||
			!statSync(file).isFile()
		) {
			return send(
				res,
				404,
				JSON.stringify({ error: { code: "not_found", message: `No file ${name}` } }),
				{
					"Content-Type": "application/json",
				},
			);
		}
		const body = readFileSync(file);
		const headers: Record<string, string> = {
			"Content-Type": name.endsWith(".json")
				? "application/json"
				: "application/vnd.apache.parquet",
			"Accept-Ranges": "bytes",
			"Access-Control-Expose-Headers": "Content-Range, Content-Length, Accept-Ranges, ETag",
			"Cache-Control":
				name === "_dataset.json" ? "no-cache" : "public, max-age=31536000, immutable",
		};
		const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
		if (m && (m[1] || m[2])) {
			const start = m[1] ? Number(m[1]) : Math.max(0, body.length - Number(m[2]));
			const end = m[1] && m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
			if (start >= body.length || start > end) {
				return send(res, 416, "", { "Content-Range": `bytes */${body.length}` });
			}
			headers["Content-Range"] = `bytes ${start}-${end}/${body.length}`;
			// HEAD gets the length of the range too. DuckDB reads the size from it.
			headers["Content-Length"] = String(end - start + 1);
			return send(res, 206, req.method === "HEAD" ? "" : body.subarray(start, end + 1), headers);
		}
		headers["Content-Length"] = String(body.length);
		send(res, 200, req.method === "HEAD" ? "" : body, headers);
	};

	const servePage = (res: ServerResponse, id: string, name: string) => {
		const rel = name === "" ? "index.html" : decodeURIComponent(name);
		pageLog.push({ id, path: rel });
		const file = pages.get(id)?.get(rel);
		if (!file) return send(res, 404, "not found");
		send(res, 200, file.body, {
			"Content-Type": file.type,
			"Content-Security-Policy": contentCSP(origin, id, framed.has(id) && rel === "index.html"),
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "no-store",
		});
	};

	// POST /__pages/<id> {file, source}: compile a React page and keep its files.
	const register = (req: IncomingMessage, res: ServerResponse, id: string) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			try {
				const {
					file,
					source,
					head,
					body,
					html,
					files: extra,
					frames,
				} = JSON.parse(Buffer.concat(chunks).toString("utf8"));
				if (frames) framed.add(id);
				const files = new Map<string, { body: Buffer | string; type: string }>();
				// A page with its own HTML is a plain page, with no compile step.
				if (html !== undefined) {
					files.set("index.html", { body: html, type: types[".html"] as string });
					// More files of the page, for example doc.md. Each is text.
					for (const [name, text] of Object.entries((extra ?? {}) as Record<string, string>)) {
						files.set(name, { body: text, type: types[path.extname(name)] ?? "text/markdown" });
					}
					pages.set(id, files);
					return send(res, 200, "ok");
				}
				files.set("index.html", {
					body: shellPage(file, imports, { head, body }),
					type: types[".html"] as string,
				});
				files.set("__build/app.js", { body: compile(source, file), type: types[".js"] as string });
				files.set("__build/app.css", { body: "", type: types[".css"] as string });
				pages.set(id, files);
				send(res, 200, "ok");
			} catch (err) {
				send(res, 422, String(err));
			}
		});
	};

	// The stand-in bridge of the public host page. It answers hello with Ready, a write with a
	// 409 confirm_required, ask with 202 held, and any other call with an echo.
	const bridge = (req: IncomingMessage, res: ServerResponse, confirm: boolean) => {
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			let body: Record<string, unknown> = {};
			try {
				body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<
					string,
					unknown
				>;
			} catch {
				body = {};
			}
			const cap = typeof body.cap === "string" ? body.cap : "";
			bridgeLog.push({ cap, body });
			const json = (status: number, value: unknown) =>
				send(res, status, JSON.stringify(value), { "Content-Type": "application/json" });
			if (confirm) {
				const confirmId = typeof body.confirm_id === "string" ? body.confirm_id : "";
				const requestId = pendingConfirms.get(confirmId) ?? "r1";
				if (body.decision === "deny") return json(200, { decision: "deny" });
				return json(200, {
					v: "trebi-artifact/1",
					type: "response",
					id: requestId,
					result: { confirmed: true },
				});
			}
			if (body.hello) {
				return json(200, {
					v: "trebi-artifact/1",
					type: "ready",
					artifact: { id: cap, version: 1, title: "Test", type: "app" },
					capabilities: ["downloads", "db", "ask"],
					viewer: { kind: "owner", id: "owner" },
				});
			}
			const request = (body.request ?? {}) as Record<string, unknown>;
			if (request.capability === "db" && request.method === "put") {
				pendingConfirms.set("cf_test", String(request.id ?? "r1"));
				return json(409, {
					error: {
						code: "confirm_required",
						message: "the operation needs the confirmation of the user",
						details: {
							confirm_id: "cf_test",
							title: "Update a deal",
							summary: "Set the stage of deal 5521 to won",
							operation: "deals.update",
							operation_label: "Update a deal",
						},
					},
				});
			}
			if (request.capability === "ask") return json(202, { status: "held" });
			return json(200, {
				v: "trebi-artifact/1",
				type: "response",
				id: request.id,
				result: { echo: request.args ?? null },
			});
		});
	};

	// The comments route of a test, as the daemon serves it. GET lists the comments and the batches
	// with open comments. POST adds a pending comment.
	// POST <id>/edit, /delete and /resolve change one. POST /submit sends the pending comments as
	// one batch. GET /stream is the stream of the tray, and POST /stream sends a frame to it.
	const commentsRoute = (req: IncomingMessage, res: ServerResponse, key: string, route: string) => {
		const json = (status: number, value: unknown) =>
			send(res, status, JSON.stringify(value), { "Content-Type": "application/json" });
		const list = () => comments.get(key) ?? [];
		if (route === "/stream" && req.method === "GET") {
			res.writeHead(200, {
				"Content-Type": "text/event-stream",
				"Cache-Control": "no-store",
				Connection: "keep-alive",
				"Access-Control-Allow-Origin": "*",
			});
			res.write(": connected\n\n");
			commentStreams.set(key, [...(commentStreams.get(key) ?? []), res]);
			req.on("close", () =>
				commentStreams.set(
					key,
					(commentStreams.get(key) ?? []).filter((r) => r !== res),
				),
			);
			return;
		}
		// The crop of a comment: a PNG by the kind of its anchor.
		const crop = /^\/([^/]+)\/crop\.png$/.exec(route);
		if (crop && req.method === "GET") {
			const anchor = list().find((x) => x.id === crop[1])?.anchor;
			const kind = anchor?.region ? "region" : anchor?.board ? "board" : "point";
			return send(res, 200, Buffer.from(CROPS[kind] as string, "base64"), {
				"Content-Type": "image/png",
			});
		}
		const chunks: Buffer[] = [];
		req.on("data", (c: Buffer) => chunks.push(c));
		req.on("end", () => {
			const text = Buffer.concat(chunks).toString("utf8");
			const body = JSON.parse(text || "{}") as Record<string, unknown>;
			commentLog.push({ key, method: req.method ?? "", route, body: text ? body : undefined });
			const now = new Date().toISOString();
			if (route === "" && req.method === "GET")
				return json(200, { comments: list(), batches: batches.get(key) });
			if (route === "/stream") {
				for (const out of commentStreams.get(key) ?? [])
					out.write(`event: comments\ndata: ${JSON.stringify(body)}\n\n`);
				return json(200, {});
			}
			if (route === "/anchored") {
				// The reports of the anchors of the pins. The daemon keeps the first report of a row.
				return json(200, { changed: Array.isArray(body.reports) ? body.reports.length : 0 });
			}
			if (route === "/seed") {
				comments.set(key, (body.comments as CommentRecord[]) ?? []);
				batches.set(key, (body.batches as Batch[] | undefined) ?? []);
				return json(200, { comments: list() });
			}
			const one = /^\/([^/]+)\/(edit|delete|resolve)$/.exec(route);
			if (one) {
				const c = list().find((x) => x.id === one[1]);
				if (!c) return json(404, { error: { code: "not_found", message: "No such comment." } });
				if (one[2] === "edit") {
					if (c.state !== "pending")
						return json(409, {
							error: { code: "conflict", message: "The comment is not pending." },
						});
					c.text = String(body.text);
				} else if (one[2] === "delete")
					comments.set(
						key,
						list().filter((x) => x.id !== c.id && x.parent_id !== c.id),
					);
				else c.state = "resolved";
				return json(200, c);
			}
			if (route === "/submit") {
				const batch = `b${++commentSerial}`;
				for (const c of list())
					if (c.state === "pending") {
						c.state = "open";
						c.batch = batch;
					}
				return json(200, {
					id: batch,
					artifact_id: "art_1",
					version: body.version,
					note: body.note,
					comments: list()
						.filter((c) => c.batch === batch)
						.map((c) => c.id),
					author: "you",
					created_at: now,
				});
			}
			const parent = typeof body.parent_id === "string" ? body.parent_id : undefined;
			const root = parent ? list().find((x) => x.id === parent) : undefined;
			const made: CommentRecord = {
				id: `c${++commentSerial}`,
				artifact_id: "art_1",
				version: Number(body.version),
				...(parent ? { parent_id: parent } : {}),
				anchor: (root?.anchor ?? body.anchor) as CommentRecord["anchor"],
				text: String(body.text),
				author_kind: "user",
				author: "you",
				state: "pending",
				revision: 1,
				created_at: now,
				updated_at: now,
			};
			comments.set(key, [...list(), made]);
			json(200, made);
		});
	};

	const server: Server = createServer((req, res) => {
		const url = new URL(req.url ?? "/", "http://x");
		if (req.method === "OPTIONS") {
			// A preflight for a data file is part of the log: the content link must avoid it.
			const d = /^\/a\/([^/]+)\/data\/([^/]+)\/(.+)$/.exec(url.pathname);
			if (d) {
				log.push({
					id: d[1] as string,
					method: "OPTIONS",
					path: `${d[2]}/${decodeURIComponent(d[3] as string)}`,
					range: (req.headers["access-control-request-headers"] as string | undefined) ?? null,
					origin: (req.headers.origin as string | undefined) ?? null,
				});
			}
			return send(res, 204, "", {
				"Access-Control-Allow-Headers": "*",
				"Access-Control-Allow-Methods": "*",
			});
		}
		let m = /^\/_t\/([^/]+)\/(.+)$/.exec(url.pathname);
		if (m) return serveRuntime(req, res, m[1] as string, decodeURIComponent(m[2] as string));
		// The cases of contract/anchor: the list at /anchor/cases.json, and the files of their
		// bundles at /a/anchor.<case>[.v<n>]/<file>, with the policy of a page. An HTML file gets the
		// picker script, as the content link adds it for a comment.
		if (url.pathname === "/anchor/cases.json")
			return send(res, 200, JSON.stringify(readdirSync(anchorDir).sort()), {
				"Content-Type": "application/json",
			});
		m = /^\/a\/anchor\.([^./]+)(?:\.(v\d))?\/(.*)$/.exec(url.pathname);
		if (m) {
			const caseDir = path.join(anchorDir, m[1] as string, m[2] ?? "");
			const file = path.join(caseDir, decodeURIComponent(m[3] ?? ""));
			if (!file.startsWith(anchorDir) || !existsSync(file) || !statSync(file).isFile())
				return send(res, 404, "not found");
			const picker = '<script type="module" src="/_t/elements@1/live.js"></script>';
			const html = file.endsWith(".html");
			// The script goes into the head, or after the body tag of a page with no head.
			const body = html
				? readFileSync(file, "utf8")
						.replace(/<head>/i, `<head>${picker}`)
						.replace(/<body[^>]*>/i, (m) => m + picker)
				: readFileSync(file);
			return send(res, 200, body, {
				"Content-Type": html
					? "text/html; charset=utf-8"
					: (types[path.extname(file)] ?? "application/octet-stream"),
				...(html
					? {
							"Content-Security-Policy": contentCSP(
								origin,
								`anchor.${m[1] as string}.${m[2] ?? ""}`,
							),
						}
					: {}),
				"Cache-Control": "no-store",
			});
		}
		// The log is per page id, so that test files in parallel do not mix their requests.
		const logId = url.searchParams.get("id");
		if (url.pathname === "/__log")
			return send(res, 200, JSON.stringify(log.filter((l) => l.id === logId)), {
				"Content-Type": "application/json",
			});
		if (url.pathname === "/__pagelog")
			return send(
				res,
				200,
				JSON.stringify(pageLog.filter((l) => l.id === logId).map((l) => l.path)),
				{
					"Content-Type": "application/json",
				},
			);
		if (url.pathname === "/bridge" && req.method === "POST") return bridge(req, res, false);
		if (url.pathname === "/bridge/confirm" && req.method === "POST") return bridge(req, res, true);
		if (url.pathname === "/__bridge")
			return send(
				res,
				200,
				JSON.stringify(bridgeLog.filter((b) => b.cap === url.searchParams.get("id"))),
				{ "Content-Type": "application/json" },
			);
		if (url.pathname === "/__export/log")
			return send(res, 200, JSON.stringify(exportLog), { "Content-Type": "application/json" });
		if (url.pathname === "/__share/log")
			return send(res, 200, JSON.stringify(shareLog), { "Content-Type": "application/json" });
		if (url.pathname === "/__session/log")
			return send(res, 200, JSON.stringify(sessionLog), { "Content-Type": "application/json" });
		if (url.pathname === "/__comment/log")
			return send(
				res,
				200,
				JSON.stringify(commentLog.filter((c) => c.key === url.searchParams.get("key"))),
				{ "Content-Type": "application/json" },
			);
		const cm = /^\/__comments\/([^/]+)(\/.*)?$/.exec(url.pathname);
		if (cm) return commentsRoute(req, res, cm[1] as string, cm[2] ?? "");
		// The session route of a test: GET gives the link, GET /sessions lists the sessions, and POST
		// {session} sets the link. An empty session clears it.
		const ses = /^\/__session\/([^/]+)(\/sessions)?$/.exec(url.pathname);
		if (ses) {
			const key = ses[1] as string;
			const json = (status: number, value: unknown) =>
				send(res, status, JSON.stringify(value), { "Content-Type": "application/json" });
			const refuse = () =>
				json(405, { error: { code: "invalid", message: "the route answers GET and POST" } });
			if (ses[2] === "/sessions") {
				if (req.method !== "GET") return refuse();
				sessionLog.push({ key, method: "GET", route: "sessions", session: null });
				return json(200, { sessions: key.startsWith("e") ? [] : sessions() });
			}
			if (req.method === "GET") {
				sessionLog.push({ key, method: "GET", route: "link", session: null });
				return json(200, links.get(key) ?? (key.startsWith("b") ? BROKEN : NO_LINK));
			}
			if (req.method !== "POST") return refuse();
			const chunks: Buffer[] = [];
			req.on("data", (c: Buffer) => chunks.push(c));
			req.on("end", () => {
				const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
					session?: unknown;
				};
				const id = typeof body.session === "string" ? body.session : "";
				sessionLog.push({ key, method: "POST", route: "link", session: id });
				if (id === "s3")
					return json(409, {
						error: { code: "conflict", message: "The session ended. Link a running session." },
					});
				const s = sessions().find((item) => item.id === id);
				if (!s && id !== "")
					return json(404, { error: { code: "not_found", message: `No session ${id}.` } });
				const link: SessionLink = s
					? id === "s2"
						? { state: "queued", session: s, reason: "The agent works." }
						: { state: "live", session: s }
					: NO_LINK;
				links.set(key, link);
				json(200, link);
			});
			return;
		}
		// The share route of a test: GET lists, POST makes one, POST <id>/revoke ends one.
		let sm = /^\/__share\/([^/]+)$/.exec(url.pathname);
		if (sm) {
			const key = sm[1] as string;
			const list = shares.get(key) ?? [];
			if (req.method === "GET") {
				shareLog.push({ key, method: "GET", version: null });
				// As the OverSire daemon: the latest has no version field.
				const listed = list.map((share) => {
					const { version, ...rest } = share;
					return version === 0 ? rest : share;
				});
				return send(res, 200, JSON.stringify({ shares: listed }), {
					"Content-Type": "application/json",
				});
			}
			if (req.method === "POST") {
				const chunks: Buffer[] = [];
				req.on("data", (c: Buffer) => chunks.push(c));
				req.on("end", () => {
					const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
						version?: number;
					};
					const version = typeof body.version === "number" ? body.version : 0;
					shareLog.push({ key, method: "POST", version });
					const id = `sh${list.length + 1}`;
					// As the OverSire daemon: the latest has no version field.
					const made = {
						id,
						url: `${origin}/share/${key}/${id}`,
						...(version === 0 ? {} : { version }),
						createdAt: "2026-12-18T10:00:00.000Z",
					};
					shares.set(key, [...list, made]);
					send(res, 200, JSON.stringify(made), { "Content-Type": "application/json" });
				});
				return;
			}
		}
		sm = /^\/__share\/([^/]+)\/([^/]+)\/revoke$/.exec(url.pathname);
		if (sm && req.method === "POST") {
			const key = sm[1] as string;
			const id = sm[2] as string;
			shareLog.push({ key, method: "REVOKE", version: null });
			// As the OverSire daemon does: the ended share stays in the list with its date.
			shares.set(
				key,
				(shares.get(key) ?? []).map((share) =>
					share.id === id ? { ...share, revokedAt: "2026-12-18T11:00:00.000Z" } : share,
				),
			);
			return send(res, 200, "{}", { "Content-Type": "application/json" });
		}
		// The export route of a test: a wait, then a file or an error envelope of the daemon.
		// /__export/slow waits 700 ms; /__export/fail answers the error of the daemon.
		if (url.pathname === "/__export" || url.pathname.startsWith("/__export/")) {
			const format = url.searchParams.get("format") ?? "";
			exportLog.push({ format, board: url.searchParams.get("board") });
			const answer = () => {
				if (res.destroyed) return;
				const expose = { "Access-Control-Expose-Headers": "Content-Disposition" };
				if (url.pathname === "/__export/fail")
					return send(
						res,
						500,
						JSON.stringify({
							error: { code: "operation_failed", message: "The export failed: no paper" },
						}),
						{ "Content-Type": "application/json", ...expose },
					);
				const type =
					format === "pdf" ? "application/pdf" : format === "png" ? "image/png" : "text/html";
				send(res, 200, `the ${format} file`, {
					"Content-Type": type,
					"Content-Disposition": `attachment; filename="pricing.${format}"`,
					...expose,
				});
			};
			if (url.pathname === "/__export/slow") setTimeout(answer, 700);
			else answer();
			return;
		}
		if (url.pathname === "/__log/reset") {
			for (let i = log.length - 1; i >= 0; i--) if (log[i]?.id === logId) log.splice(i, 1);
			return send(res, 200, "ok");
		}
		m = /^\/a\/([^/]+)\/data\/([^/]+)\/(.+)$/.exec(url.pathname);
		if (m)
			return serveData(
				req,
				res,
				m[1] as string,
				m[2] as string,
				decodeURIComponent(m[3] as string),
			);
		m = /^\/a\/([^/]+)\/(.*)$/.exec(url.pathname);
		if (m) return servePage(res, m[1] as string, m[2] as string);
		m = /^\/__pages\/([^/]+)$/.exec(url.pathname);
		if (m && req.method === "POST") return register(req, res, m[1] as string);
		send(res, 404, "not found");
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	// close() alone waits for each connection that is active, and a browser can keep one after
	// its page goes away. The tests are over, so the connections end here.
	const close = () =>
		new Promise<void>((resolve) => {
			server.close(() => resolve());
			server.closeAllConnections();
		});
	return { origin, close };
}

/** Builds both packs and writes the embed tree to dir. */
export function buildPacks(dir: string): void {
	// vitest sets NODE_ENV=test. The build needs production.
	execFileSync("pnpm", ["build"], {
		cwd: root,
		stdio: "inherit",
		env: { ...process.env, NODE_ENV: "production" },
	});
	// The packs go to dir; the release tarball goes to a temp folder and is thrown away.
	const out = mkdtempSync(path.join(tmpdir(), "trebi-pack-out-"));
	try {
		execFileSync(process.execPath, ["scripts/pack.mjs", "--packs", dir, "--out", out], {
			cwd: root,
			stdio: "inherit",
		});
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
}
