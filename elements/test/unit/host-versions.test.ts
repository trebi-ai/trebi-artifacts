import { describe, expect, it, vi } from "vitest";
import {
	type HostVersion,
	inProgress,
	newest,
	pickerRows,
	pickerText,
	postSnapshot,
	readTimeline,
	sinceText,
	type Timeline,
	versionHref,
} from "../../src/host/versions";

const version = (n: number, extra: Partial<HostVersion> = {}): HostVersion => ({
	n,
	at: "2026-12-21T10:00:00Z",
	by: "you",
	...extra,
});

/** A draft with no version yet: each of its files is a change. */
const draft: Timeline = { versions: [], changed: 3 };
/** The newest state is the newest version. */
const saved: Timeline = { versions: [version(4), version(3)], changed: 0 };
/** The newest state has two files that differ from v5. */
const changed: Timeline = {
	versions: [version(5, { by: "browser", label: "snapshot" }), version(4)],
	changed: 2,
};
const now = new Date("2026-12-21T10:05:00Z");

/** The page of a test, with a board and a flag in its address. */
const page = {
	href: "http://127.0.0.1:7690/h/cap/?board=b.html&comment=1#top",
	search: "?board=b.html&comment=1",
	hash: "#top",
};

describe("the timeline of the version picker", () => {
	it("newest gives the first version of the list, or 0", () => {
		expect(newest(draft)).toBe(0);
		expect(newest(saved)).toBe(4);
		expect(newest(changed)).toBe(5);
	});

	it("inProgress is true with no version or with a change, and false when the newest state is a saved version", () => {
		expect(inProgress(draft)).toBe(true);
		expect(inProgress(saved)).toBe(false);
		expect(inProgress(changed)).toBe(true);
	});
});

describe("the words of the header", () => {
	it("pickerText names the newest state on a page that follows it, and the open version on a fixed page", () => {
		expect(pickerText(draft, true, 0)).toBe("Latest · in progress");
		expect(pickerText(changed, true, 0)).toBe("Latest · in progress");
		expect(pickerText(saved, true, 0)).toBe("Latest · v4");
		expect(pickerText(changed, false, 5)).toBe("v5 · latest");
		expect(pickerText(changed, false, 3)).toBe("v3 · old");
	});

	it("sinceText counts the changes of a fixed page on the newest version, and is empty in each other case", () => {
		expect(sinceText(changed, false, 5)).toBe("2 changes since v5");
		expect(sinceText({ ...changed, changed: 1 }, false, 5)).toBe("1 change since v5");
		// No change since the open version.
		expect(sinceText(saved, false, 4)).toBe("");
		// The open version is not the newest.
		expect(sinceText(changed, false, 4)).toBe("");
		// A page that follows the newest state has no pill.
		expect(sinceText(changed, true, 5)).toBe("");
	});
});

describe("the rows of the menu", () => {
	it("pickerRows puts Latest first, marks the row in progress with the dashed ring, and marks the open page", () => {
		vi.stubGlobal("location", page);
		try {
			const rows = pickerRows(changed, false, 5, "/artifacts/t", "/artifacts/t/v/{n}", now);
			expect(rows).toHaveLength(3);
			expect(rows[0]).toMatchObject({
				key: "latest",
				text: "Latest",
				detail: "in progress",
				current: false,
				progress: true,
			});
			expect(rows[1]).toMatchObject({
				key: 5,
				text: "v5 · snapshot",
				detail: "browser · 5 min ago",
				current: true,
				progress: false,
			});
			expect(rows[2]).toMatchObject({
				key: 4,
				text: "v4",
				detail: "you · 5 min ago",
				current: false,
				progress: false,
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("the Latest row is the open page on a page that follows, and has a solid ring when the newest state is a saved version", () => {
		vi.stubGlobal("location", page);
		try {
			const rows = pickerRows(saved, true, 0, "/artifacts/t", "/artifacts/t/v/{n}", now);
			expect(rows[0]).toMatchObject({
				key: "latest",
				text: "Latest",
				detail: "v4",
				current: true,
				progress: false,
			});
			expect(rows.slice(1).map((r) => [r.key, r.current])).toEqual([
				[4, false],
				[3, false],
			]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("each row keeps the query and the hash of the page, and a missing address gives no row", () => {
		vi.stubGlobal("location", page);
		try {
			const rows = pickerRows(changed, false, 5, "/artifacts/t", "/artifacts/t/v/{n}", now);
			expect(rows.map((r) => r.href)).toEqual([
				"http://127.0.0.1:7690/artifacts/t?board=b.html&comment=1#top",
				"http://127.0.0.1:7690/artifacts/t/v/5?board=b.html&comment=1#top",
				"http://127.0.0.1:7690/artifacts/t/v/4?board=b.html&comment=1#top",
			]);
			expect(
				pickerRows(changed, false, 5, "", "/artifacts/t/v/{n}", now).map((r) => r.key),
			).toEqual([5, 4]);
			expect(pickerRows(changed, false, 5, "/artifacts/t", "", now).map((r) => r.key)).toEqual([
				"latest",
			]);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("the time of a version is in words up to a week, then its date", () => {
		vi.stubGlobal("location", page);
		try {
			const at = (time: string) =>
				pickerRows(
					{ versions: [version(1, { at: time })], changed: 0 },
					true,
					0,
					"/t",
					"/v/{n}",
					now,
				)[1]?.detail;
			expect(at("2026-12-21T10:04:40Z")).toBe("you · now");
			expect(at("2026-12-21T10:00:00Z")).toBe("you · 5 min ago");
			expect(at("2026-12-21T07:00:00Z")).toBe("you · 3 h ago");
			expect(at("2026-12-19T10:00:00Z")).toBe("you · 2 d ago");
			expect(at("2026-12-01T10:00:00Z")).toBe("you · Dec 1");
			expect(at("bad")).toBe("you · now");
		} finally {
			vi.unstubAllGlobals();
		}
	});
});

describe("the addresses and the snapshot", () => {
	it("versionHref fills {n} and keeps the query and the hash of the page", () => {
		vi.stubGlobal("location", page);
		try {
			expect(versionHref("/artifacts/t/v/{n}", 5, location)).toBe(
				"http://127.0.0.1:7690/artifacts/t/v/5?board=b.html&comment=1#top",
			);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it("readTimeline reads the JSON text of a stream event, and drops what is not a version", () => {
		const text = JSON.stringify({
			versions: [{ n: 5, at: "2026-12-21T10:00:00Z" }, { n: "4" }, { n: 0 }, null],
			changed: 2,
		});
		expect(readTimeline(text)).toEqual({
			versions: [{ n: 5, at: "2026-12-21T10:00:00Z" }],
			changed: 2,
		});
		// A host that has no version may send no list.
		expect(readTimeline({ changed: -1 })).toEqual({ versions: [], changed: 0 });
		expect(readTimeline({ versions: null })).toEqual({ versions: [], changed: 0 });
		expect(readTimeline("not json")).toBeUndefined();
		expect(readTimeline(undefined)).toEqual({ versions: [], changed: 0 });
	});

	it("postSnapshot posts {} and reads the version and the unchanged flag", async () => {
		const calls: [string | URL | Request, RequestInit | undefined][] = [];
		const answer = (body: unknown) => async (url: string | URL | Request, init?: RequestInit) => {
			calls.push([url, init]);
			return new Response(JSON.stringify(body), {
				headers: { "Content-Type": "application/json" },
			});
		};
		expect(
			await postSnapshot("/artifacts/t/snapshot", answer({ version: 5, unchanged: false })),
		).toEqual({
			version: 5,
			unchanged: false,
		});
		expect(
			await postSnapshot("/artifacts/t/snapshot", answer({ version: 4, unchanged: true })),
		).toEqual({
			version: 4,
			unchanged: true,
		});
		expect(calls[0]?.[0]).toBe("/artifacts/t/snapshot");
		expect(calls[0]?.[1]).toMatchObject({
			method: "POST",
			headers: { "content-type": "application/json" },
			body: "{}",
		});
	});

	it("postSnapshot throws the message of the error envelope of the host", async () => {
		const fail = (status: number, body: unknown) => async () =>
			new Response(JSON.stringify(body), {
				status,
				headers: { "Content-Type": "application/json" },
			});
		await expect(
			postSnapshot(
				"/artifacts/t/snapshot",
				fail(400, { error: { code: "invalid", message: "The draft has no content yet." } }),
			),
		).rejects.toThrow("The draft has no content yet.");
		await expect(postSnapshot("/artifacts/t/snapshot", fail(500, {}))).rejects.toThrow(
			"the snapshot route answered 500",
		);
	});
});
