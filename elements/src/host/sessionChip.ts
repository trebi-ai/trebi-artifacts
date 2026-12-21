import { failure } from "./error";

/** The session route in the config of the host page. */
export interface SessionConfig {
	url: string;
}

/** The state of the link of an artifact to an agent session. */
export type SessionState = "live" | "queued" | "broken" | "none";

/** One agent session that the host can link to the artifact. */
export interface AgentSession {
	id: string;
	/** The name of the coding agent, for example "claude". */
	agent: string;
	title?: string;
	folder?: string;
	/** The time of the last turn of the session, in RFC 3339. */
	lastTurn?: string;
}

/** The link of an artifact to an agent session. `session` is absent when there is no link. `reason` tells why the state is not live. */
export interface SessionLink {
	state: SessionState;
	session?: AgentSession;
	reason?: string;
}

/** The name of a session for the chip and for a row of the picker: `claude · “title”`. Empty when there is no session. */
export function sessionName(session?: AgentSession | null): string {
	if (!session) return "";
	return [session.agent, session.title ? `“${session.title}”` : ""]
		.filter((part) => part !== "")
		.join(" · ");
}

/** The symbol and the words of the chip for the state of the link. The symbol is for the eye only. `text` is the link and its session, and a narrow bar can cut it. `state` is the state in words, and it stays visible. */
export function sessionChip(link: SessionLink): { symbol: string; text: string; state: string } {
	const name = sessionName(link.session);
	const linked = name ? `Linked · ${name}` : "Linked";
	switch (link.state) {
		case "none":
			return { symbol: "○", text: "Not linked", state: "" };
		case "broken":
			return { symbol: "✕", text: name ? `Link broken · ${name}` : "Link broken", state: "" };
		case "live":
			return { symbol: "●", text: linked, state: "live" };
		case "queued":
			return { symbol: "◐", text: linked, state: "queued" };
	}
}

/** Reads the link of the artifact to an agent session. An error envelope of the host gives an Error with its message. */
export async function readLink(cfg: SessionConfig): Promise<SessionLink> {
	const res = await fetch(cfg.url);
	if (!res.ok) throw await failure(res, "session route");
	return (await res.json()) as SessionLink;
}
