import { afterEach, describe, expect, it, vi } from "vitest";
import { listSessions, setLink } from "../../src/host/session";
import { readLink, type SessionLink, sessionChip } from "../../src/host/sessionChip";

// The session chip of the host page and the calls of its route. The picker itself is in the
// browser tests, because it needs a DOM.

const route = "/artifacts/tok/session";
const cfg = { url: route };
const session = {
	id: "cli:9f1c4a7e2b6d",
	agent: "claude",
	title: "plan the header of the page",
	folder: "/Users/me/Projects/acme",
	lastTurn: "2026-12-21T10:00:00Z",
};

interface Call {
	url: string;
	init?: RequestInit;
}

/** Stubs fetch. Each call gives the status and the body, and records the call. */
function stub(status: number, body: unknown): Call[] {
	const calls: Call[] = [];
	vi.stubGlobal("fetch", async (url: URL, init?: RequestInit) => {
		calls.push({ url: String(url), init });
		return new Response(JSON.stringify(body), {
			status,
			headers: { "Content-Type": "application/json" },
		});
	});
	return calls;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("sessionChip", () => {
	it("gives a symbol and words for each state, with and without a session", () => {
		const name = "claude · “plan the header of the page”";
		const cases: [SessionLink, string, string, string][] = [
			[{ state: "live", session }, "●", `Linked · ${name}`, "live"],
			[{ state: "live" }, "●", "Linked", "live"],
			[{ state: "queued", session }, "◐", `Linked · ${name}`, "queued"],
			[{ state: "queued" }, "◐", "Linked", "queued"],
			[{ state: "broken", session }, "✕", `Link broken · ${name}`, ""],
			[{ state: "broken" }, "✕", "Link broken", ""],
			// A link with no session shows none, even when the host sends one.
			[{ state: "none", session }, "○", "Not linked", ""],
			[{ state: "none" }, "○", "Not linked", ""],
		];
		for (const [link, symbol, text, state] of cases)
			expect(sessionChip(link)).toEqual({ symbol, text, state });
	});

	it("skips an agent or a title that is empty", () => {
		expect(sessionChip({ state: "live", session: { id: "s1", agent: "claude" } }).text).toBe(
			"Linked · claude",
		);
		expect(sessionChip({ state: "live", session: { id: "s1", agent: "" } }).text).toBe("Linked");
	});
});

describe("the calls of the session route", () => {
	it("readLink sends a GET to the route and gives the link", async () => {
		const link: SessionLink = { state: "queued", session, reason: "The agent works." };
		const calls = stub(200, link);
		expect(await readLink(cfg)).toEqual(link);
		expect(calls).toEqual([{ url: route, init: undefined }]);
	});

	it("listSessions sends a GET to the list route and gives the sessions", async () => {
		const calls = stub(200, { sessions: [session] });
		expect(await listSessions(cfg)).toEqual([session]);
		expect(calls).toEqual([{ url: `${route}/sessions`, init: undefined }]);
		stub(200, {});
		expect(await listSessions(cfg)).toEqual([]);
	});

	it("setLink POSTs the session to the route, and an empty session clears the link", async () => {
		const link: SessionLink = { state: "live", session };
		const calls = stub(200, link);
		expect(await setLink(cfg, session.id)).toEqual(link);
		expect(await setLink(cfg, "")).toEqual(link);
		expect(calls.map((c) => c.url)).toEqual([route, route]);
		for (const call of calls) {
			expect(call.init?.method).toBe("POST");
			expect(call.init?.headers).toEqual({ "content-type": "application/json" });
		}
		expect(calls.map((c) => c.init?.body)).toEqual([
			JSON.stringify({ session: session.id }),
			JSON.stringify({ session: "" }),
		]);
	});

	it("gives the message of an error envelope, else a line with the status", async () => {
		const calls = {
			readLink: () => readLink(cfg),
			listSessions: () => listSessions(cfg),
			setLink: () => setLink(cfg, "s1"),
		};
		for (const [name, call] of Object.entries(calls)) {
			stub(409, {
				error: { code: "conflict", message: "The session ended. Link a running session." },
			});
			await expect(call(), name).rejects.toThrow("The session ended. Link a running session.");
			stub(500, {});
			await expect(call(), name).rejects.toThrow("the session route answered 500");
		}
	});
});
