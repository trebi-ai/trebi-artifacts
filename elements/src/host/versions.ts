/** One saved version in the version picker. */
export interface HostVersion {
	n: number;
	at: string;
	by?: string;
	/** How the version came, for example "snapshot". */
	label?: string;
}

/**
 * The saved versions of an artifact, newest first, and the count of files of the newest state
 * that differ from the newest version. With no version, each file counts.
 */
export interface Timeline {
	versions: HostVersion[];
	changed: number;
}

/** One row of the version picker. */
export interface PickerRow {
	/** "latest", or the number of a version. */
	key: "latest" | number;
	text: string;
	detail: string;
	/** The row is the page that is open. */
	current: boolean;
	/** The row marks a state that is not a saved version: a dashed ring. */
	progress: boolean;
	href: string;
}

/** A version of a list: its number is a positive integer, so it is safe in an address. */
function isVersion(v: unknown): v is HostVersion {
	const n = (v as { n?: unknown } | null)?.n;
	return typeof n === "number" && Number.isInteger(n) && n > 0;
}

/**
 * Reads a timeline from the config or from the data of a stream event. The data can be the JSON
 * text. A missing list is empty, and a version with a bad number is out. Undefined when the text
 * is not JSON.
 */
export function readTimeline(data: unknown): Timeline | undefined {
	let raw: unknown = data;
	if (typeof data === "string") {
		try {
			raw = JSON.parse(data);
		} catch {
			return undefined;
		}
	}
	const t = (typeof raw === "object" && raw !== null ? raw : {}) as {
		versions?: unknown;
		changed?: unknown;
	};
	return {
		versions: Array.isArray(t.versions) ? t.versions.filter(isVersion) : [],
		changed: typeof t.changed === "number" && t.changed > 0 ? Math.floor(t.changed) : 0,
	};
}

/** The number of the newest version, or 0 when there is none. */
export function newest(t: Timeline): number {
	return t.versions[0]?.n ?? 0;
}

/** True while the newest state is not a saved version: files changed since the newest version, or there is no version. */
export function inProgress(t: Timeline): boolean {
	return t.changed > 0 || t.versions.length === 0;
}

/** The text of the version picker: the newest state on a page that follows it, else the open version. */
export function pickerText(t: Timeline, follow: boolean, n: number): string {
	if (follow) return inProgress(t) ? "Latest · in progress" : `Latest · v${newest(t)}`;
	return n === newest(t) ? `v${n} · latest` : `v${n} · old`;
}

/** The text of the pill of a fixed page on the newest version: the changes since that version. Empty when there is nothing to show. */
export function sinceText(t: Timeline, follow: boolean, n: number): string {
	if (follow || t.changed <= 0 || n !== newest(t)) return "";
	return `${t.changed} ${t.changed === 1 ? "change" : "changes"} since v${n}`;
}

/** The time of a version in words: "now", "5 min ago", "3 h ago", "2 d ago", or its date. */
function ago(at: string, now: Date): string {
	const then = new Date(at).getTime();
	const s = (now.getTime() - then) / 1000;
	if (!Number.isFinite(then) || s < 60) return "now";
	if (s < 3600) return `${Math.floor(s / 60)} min ago`;
	if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
	if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
	return new Date(at).toLocaleDateString("en", { day: "numeric", month: "short" });
}

/** The address `url` with the query and the hash of `from`, for example a board that Play shows. */
export function withQuery(url: string, from: Location): string {
	const to = new URL(url, from.href);
	to.search = from.search;
	to.hash = from.hash;
	return to.href;
}

/** The address of the page of version n. {n} in the address is the number of the version. */
export function versionHref(versionURL: string, n: number, from: Location): string {
	return withQuery(versionURL.replaceAll("{n}", String(n)), from);
}

/** The rows of the menu: Latest first, then each version. The rows of the addresses that the host does not give are out. */
export function pickerRows(
	t: Timeline,
	follow: boolean,
	n: number,
	latestURL: string,
	versionURL: string,
	now: Date,
): PickerRow[] {
	const progress = inProgress(t);
	const rows: PickerRow[] = [];
	if (latestURL) {
		rows.push({
			key: "latest",
			text: "Latest",
			detail: progress ? "in progress" : `v${newest(t)}`,
			current: follow,
			progress,
			href: withQuery(latestURL, location),
		});
	}
	if (versionURL) {
		for (const v of t.versions) {
			rows.push({
				key: v.n,
				text: v.label ? `v${v.n} · ${v.label}` : `v${v.n}`,
				detail: [v.by, ago(v.at, now)].filter((part) => part).join(" · "),
				current: !follow && v.n === n,
				progress: false,
				href: versionHref(versionURL, v.n, location),
			});
		}
	}
	return rows;
}

/** Asks the host to save the newest state as a version. The answer is the number of the version, and true when the files had no change. An error envelope of the host gives an Error with its message. */
export async function postSnapshot(
	url: string,
	f: typeof fetch = fetch,
): Promise<{ version: number; unchanged: boolean }> {
	const res = await f(url, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: "{}",
	});
	const body = (await res.json().catch(() => null)) as {
		version?: unknown;
		unchanged?: unknown;
		error?: { message?: unknown };
	} | null;
	if (!res.ok) {
		const message = body?.error?.message;
		throw new Error(
			typeof message === "string" && message !== ""
				? message
				: `the snapshot route answered ${res.status}`,
		);
	}
	return {
		version: typeof body?.version === "number" ? body.version : 0,
		unchanged: body?.unchanged === true,
	};
}

/** The controls of the version picker in host.html. */
export interface Picker {
	btn: HTMLButtonElement;
	text: HTMLElement;
	menu: HTMLDivElement;
	go: HTMLButtonElement;
	since: HTMLDivElement;
	sinceText: HTMLElement;
	sinceShow: HTMLButtonElement;
}

/** What the picker knows of the page: its mode, the open version, and the addresses of the host. */
export interface PickerConfig {
	follow: boolean;
	n: number;
	latestURL: string;
	versionURL: string;
}

const rowsOf = (c: PickerConfig, t: Timeline): PickerRow[] =>
	pickerRows(t, c.follow, c.n, c.latestURL, c.versionURL, new Date());

/**
 * Shows a timeline in the header: the picker with its ring, Go to latest, and the pill. An open
 * menu gets the new rows, and the focus stays on the same row.
 */
export function renderHeader(p: Picker, c: PickerConfig, t: Timeline): void {
	const progress = inProgress(t);
	// A fixed page shows a saved version: its ring is solid, and the pill carries the dashed ring.
	p.btn.classList.toggle("progress", c.follow && progress);
	p.text.textContent = pickerText(t, c.follow, c.n);
	p.btn.hidden = !c.latestURL && (!c.versionURL || t.versions.length === 0);
	p.go.hidden = c.follow || c.n === newest(t) || !c.latestURL;
	const since = sinceText(t, c.follow, c.n);
	p.sinceText.textContent = since;
	p.since.hidden = since === "";
	// Show goes to the latest page: it has no address to go to when the host gives none.
	p.sinceShow.hidden = c.latestURL === "";
	if (!p.menu.hidden) renderMenu(p, rowsOf(c, t));
}

/** Opens the menu with the rows of the timeline. The focus goes to the row of the open page. The menu shows before a row takes the focus: a hidden element cannot take it. */
export function openMenu(p: Picker, c: PickerConfig, t: Timeline): void {
	p.menu.hidden = false;
	renderMenu(p, rowsOf(c, t));
	p.btn.setAttribute("aria-expanded", "true");
}

/** Closes the menu. */
export function closeMenu(p: Picker): void {
	if (p.menu.hidden) return;
	p.menu.hidden = true;
	p.menu.replaceChildren();
	p.btn.setAttribute("aria-expanded", "false");
}

function renderMenu(p: Picker, rows: PickerRow[]): void {
	const had = p.menu.querySelector<HTMLElement>(".row:focus")?.dataset.key;
	p.menu.replaceChildren(
		...rows.map((row) => {
			const a = document.createElement("a");
			a.className = row.progress ? "row progress" : "row";
			a.setAttribute("role", "menuitem");
			a.href = row.href;
			a.dataset.key = String(row.key);
			if (row.current) a.setAttribute("aria-current", "page");
			const ring = document.createElement("span");
			ring.className = "ring";
			ring.setAttribute("aria-hidden", "true");
			const text = document.createElement("span");
			text.className = "text";
			const label = document.createElement("span");
			label.className = "label";
			label.textContent = row.text;
			const detail = document.createElement("small");
			detail.textContent = row.detail;
			text.append(label, detail);
			a.append(ring, text);
			return a;
		}),
	);
	const items = [...p.menu.querySelectorAll<HTMLElement>(".row")];
	(
		items.find((el) => el.dataset.key === had) ??
		items.find((el) => el.getAttribute("aria-current") !== null) ??
		items[0]
	)?.focus();
}
