/** One scope of a share, from the config of the host page. */
export interface ShareScope {
	scope: string;
	label: string;
	/** A line that tells what the scope opens. */
	detail?: string;
	/** False when the host cannot make this scope now; `reason` says why. */
	available: boolean;
	reason?: string;
}

/** The share route in the config of the host page. */
export interface ShareConfig {
	url: string;
	/** The number of the open page. "Only v<n>" makes a link of that version. */
	version: number;
	scopes: ShareScope[];
}

/** A share of the artifact: its id, the link that it opens, the version (0 is the latest), and when it was made. */
export interface Share {
	id: string;
	url: string;
	/** The shared version. 0 is the latest; a host may leave the field out for it. */
	version?: number;
	createdAt: string;
	/** Set when the host ended the share. The host may list the ended shares; `listShares` drops them. */
	revokedAt?: string;
}

/** The answer of the list route of the host. */
export interface ShareList {
	shares: Share[];
}

/** The state of the popover of the share. `latest` is the toggle: Latest, else Only v<version>. */
export interface PopoverState {
	scopes: ShareScope[];
	shares: Share[];
	version: number;
	latest: boolean;
}

/** The absolute URL of the share route of the config. */
function route(cfg: ShareConfig): URL {
	return new URL(cfg.url, location.href);
}

/** The message of an error envelope of the host, else a line with the status. */
async function failure(res: Response): Promise<Error> {
	const body = (await res.json().catch(() => null)) as { error?: { message?: unknown } } | null;
	const message = body?.error?.message;
	return new Error(
		typeof message === "string" && message !== ""
			? message
			: `the share route answered ${res.status}`,
	);
}

/** The share of a host with its version set: 0 when the host left the field out (the latest). */
function normalize(share: Share): Share {
	return { ...share, version: typeof share.version === "number" ? share.version : 0 };
}

/** Lists the active shares of the artifact. A share that the host ended (`revokedAt`) is not in the list. */
export async function listShares(cfg: ShareConfig): Promise<ShareList> {
	const res = await fetch(route(cfg));
	if (!res.ok) throw await failure(res);
	const body = (await res.json()) as Partial<ShareList>;
	const shares = Array.isArray(body.shares) ? body.shares : [];
	return { shares: shares.filter((share) => !share.revokedAt).map(normalize) };
}

/** Makes a share of version n. 0 is the latest. */
export async function makeShare(cfg: ShareConfig, version: number): Promise<Share> {
	const res = await fetch(route(cfg), {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ version }),
	});
	if (!res.ok) throw await failure(res);
	return normalize((await res.json()) as Share);
}

/** Ends a share. */
export async function revokeShare(cfg: ShareConfig, id: string): Promise<void> {
	const res = await fetch(`${route(cfg).href}/${encodeURIComponent(id)}/revoke`, {
		method: "POST",
	});
	if (!res.ok) throw await failure(res);
}

/** Copies text. True when the clipboard or the fallback took it; false when the reader must copy it by hand. */
export async function copyText(doc: Document, text: string): Promise<boolean> {
	const nav = doc.defaultView?.navigator;
	const clipboard = nav?.clipboard as { writeText?(text: string): Promise<void> } | undefined;
	if (clipboard?.writeText) {
		try {
			await clipboard.writeText(text);
			return true;
		} catch {
			// The clipboard refused: the fallback is next.
		}
	}
	// A plain http origin has no navigator.clipboard: a hidden field and execCommand.
	const field = doc.createElement("textarea");
	field.value = text;
	field.setAttribute("readonly", "");
	field.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";
	doc.body.appendChild(field);
	field.select();
	let ok = false;
	try {
		ok = doc.execCommand("copy");
	} catch {
		ok = false;
	}
	field.remove();
	return ok;
}

/** The share of the current selection: the latest (version 0), or one version. */
export function currentShare(s: PopoverState): Share | undefined {
	const want = s.latest ? 0 : s.version;
	return s.shares.find((share) => share.version === want);
}

/** The date of a share in words, for the footer: "18 Dec". */
export function madeOn(share: Share): string {
	const at = new Date(share.createdAt);
	if (Number.isNaN(at.getTime())) return "";
	const day = at.getDate();
	const month = at.toLocaleString("en", { month: "short" });
	return `${day} ${month}`;
}

function el<K extends keyof HTMLElementTagNameMap>(
	doc: Document,
	tag: K,
	className?: string,
	text?: string,
): HTMLElementTagNameMap[K] {
	const node = doc.createElement(tag);
	if (className !== undefined) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** Renders the popover of the share: the scope, the toggle, the link, and the shares with Revoke. */
export function renderPopover(root: HTMLElement, s: PopoverState): void {
	const doc = root.ownerDocument;
	const on = s.scopes.filter((scope) => scope.available);
	const off = s.scopes.filter((scope) => !scope.available);
	const head = on[0];
	const parts: HTMLElement[] = [];
	parts.push(el(doc, "h2", undefined, head?.label ?? "Share"));
	if (head?.detail) parts.push(el(doc, "p", "line", head.detail));
	// The toggle: Latest, or Only v<n> of the open page.
	const set = doc.createElement("fieldset");
	const latest = doc.createElement("input");
	latest.type = "radio";
	latest.name = "share-version";
	latest.value = "latest";
	latest.checked = s.latest;
	const latestLabel = doc.createElement("label");
	latestLabel.append(latest, " Latest");
	const only = doc.createElement("input");
	only.type = "radio";
	only.name = "share-version";
	only.value = "version";
	only.checked = !s.latest;
	const onlyLabel = doc.createElement("label");
	onlyLabel.append(only, ` Only v${s.version}`);
	set.append(latestLabel, onlyLabel);
	parts.push(set);
	// The link and its button: Share link makes one, Copy copies it, Copied confirms.
	const share = currentShare(s);
	const link = el(doc, "div", "link");
	if (share) {
		const a = el(doc, "a", undefined, share.url);
		a.href = share.url;
		link.append(a);
		const copy = el(doc, "button", "btn", "Copy");
		copy.type = "button";
		copy.dataset.share = "copy";
		link.append(copy);
	} else {
		const make = el(doc, "button", "btn", "Share link");
		make.type = "button";
		make.dataset.share = "make";
		link.append(make);
	}
	parts.push(link);
	// A scope that is off shows its reason and has no button.
	for (const scope of off) {
		const row = el(doc, "div", "scope off");
		row.append(el(doc, "span", undefined, scope.label));
		if (scope.reason) row.append(el(doc, "small", undefined, scope.reason));
		parts.push(row);
	}
	// The footer: the count, the date of the oldest share, and Revoke for each.
	const foot = el(doc, "div", "foot");
	const oldest = [...s.shares].sort((a, b) =>
		(a.createdAt ?? "").localeCompare(b.createdAt ?? ""),
	)[0];
	const count = s.shares.length === 1 ? "1 share" : `${s.shares.length} shares`;
	foot.append(el(doc, "span", undefined, oldest ? `${count} · made ${madeOn(oldest)}` : count));
	for (const item of s.shares) {
		const row = el(doc, "div", "share-row");
		row.append(el(doc, "span", undefined, `v${item.version === 0 ? "latest" : item.version}`));
		const revoke = el(doc, "button", "btn", "Revoke");
		revoke.type = "button";
		revoke.dataset.share = "revoke";
		revoke.dataset.id = item.id;
		row.append(revoke);
		foot.append(row);
	}
	parts.push(foot);
	root.replaceChildren(...parts);
}
