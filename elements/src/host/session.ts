import { ago } from "./ago";
import { el } from "./el";
import { failure } from "./error";
import type { AgentSession, SessionConfig, SessionLink } from "./sessionChip";

// The picker of the linked agent session. It is a lazy chunk: the host page loads it at the
// first click on the session chip. It has no DOM at load. It imports no value of the host page:
// a module that both use moves the code of the host page into a shared chunk.

/** Lists the running agent sessions that the host can link to the artifact. */
export async function listSessions(cfg: SessionConfig): Promise<AgentSession[]> {
	const res = await fetch(`${cfg.url}/sessions`);
	if (!res.ok) throw await failure(res, "session route");
	const body = (await res.json().catch(() => null)) as { sessions?: AgentSession[] } | null;
	const sessions = body?.sessions;
	return Array.isArray(sessions) ? sessions : [];
}

/** Sets the link of the artifact to the session id. An empty id clears the link. The answer is the new link. */
export async function setLink(cfg: SessionConfig, id: string): Promise<SessionLink> {
	const res = await fetch(cfg.url, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ session: id }),
	});
	if (!res.ok) throw await failure(res, "session route");
	return (await res.json()) as SessionLink;
}

/** The words of a row of the picker. The label is the name of the session, as in the chip. The detail is the folder and the time of the last turn. */
function sessionWords(s: AgentSession): { label: string; detail: string } {
	const last = s.lastTurn ? `last turn ${ago(s.lastTurn, new Date())}` : "";
	return {
		label: [s.agent, s.title ? `“${s.title}”` : ""].filter((part) => part !== "").join(" · "),
		detail: [s.folder ?? "", last].filter((part) => part !== "").join(" · "),
	};
}

/**
 * The session id of the control of the picker that has the focus. Null when the picker itself
 * has the focus. Undefined when the focus is outside the picker.
 */
function focused(root: HTMLElement): string | null | undefined {
	const active = root.ownerDocument.activeElement;
	if (active === root) return null;
	const control = active?.closest<HTMLElement>("[data-session]");
	return control && root.contains(control) ? (control.dataset.session ?? "") : undefined;
}

/**
 * Renders the picker: the heading, the reason of the link, one row for each session, and Unlink
 * when the artifact is linked. The row of the linked session has a check and the word "Linked".
 * The focus stays on the control that had it, else it goes to the first row. When the picker
 * itself has the focus, it goes to the linked row.
 */
export function renderPicker(root: HTMLElement, link: SessionLink, sessions: AgentSession[]): void {
	const doc = root.ownerDocument;
	const had = focused(root);
	const linked = link.session?.id;
	const parts: HTMLElement[] = [el(doc, "h2", undefined, "Linked session")];
	if (link.reason) parts.push(el(doc, "p", "line", link.reason));
	if (sessions.length === 0) parts.push(el(doc, "p", "line", "No running sessions"));
	for (const s of sessions) {
		const current = s.id === linked;
		const row = el(doc, "button", "row");
		row.type = "button";
		row.dataset.session = s.id;
		if (current) row.setAttribute("aria-current", "true");
		const check = el(doc, "span", "check", current ? "✓" : "");
		check.setAttribute("aria-hidden", "true");
		const text = el(doc, "span", "text");
		const words = sessionWords(s);
		text.append(el(doc, "span", "label", words.label), el(doc, "small", undefined, words.detail));
		row.append(check, text);
		if (current) row.append(el(doc, "span", "tag", "Linked"));
		parts.push(row);
	}
	if (link.session) {
		const unlink = el(doc, "button", "btn", "Unlink");
		unlink.type = "button";
		unlink.dataset.session = "";
		const foot = el(doc, "div", "foot");
		foot.append(unlink);
		parts.push(foot);
	}
	root.replaceChildren(...parts);
	// The focus: the control that had it, else the first row. The picker itself goes to the linked row.
	if (had === undefined) return;
	const rows = [...root.querySelectorAll<HTMLElement>(".row")];
	const unlink = root.querySelector<HTMLElement>(".btn");
	const start = rows.find((row) => row.dataset.session === (had === null ? linked : had));
	(start ?? (had === "" ? null : rows[0]) ?? unlink ?? root).focus();
}
