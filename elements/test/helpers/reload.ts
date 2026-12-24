// The change stream of the host page of a test. hostServer.ts keeps the SSE route; this
// file runs in the browser, where the test sends the events.
/** The reload URL that a host page config uses to listen to the stream of `id`. */
export function reloadURL(id: string): string {
	return `${location.origin}/__reload/${id}`;
}

/** Sends one files event with these paths to the stream of `id`. */
export async function pushFiles(id: string, paths: string[]): Promise<void> {
	const res = await fetch(reloadURL(id), { method: "POST", body: JSON.stringify(paths) });
	if (!res.ok) throw new Error(`pushFiles ${id}: ${res.status} ${await res.text()}`);
}

/** Sends one timeline event to the stream of `id`: the saved versions and the count of the changed files. */
export async function pushTimeline(id: string, timeline: unknown): Promise<void> {
	const res = await fetch(`${reloadURL(id)}/timeline`, {
		method: "POST",
		body: JSON.stringify(timeline),
	});
	if (!res.ok) throw new Error(`pushTimeline ${id}: ${res.status} ${await res.text()}`);
}

/** Sets the tree of `id`: an open stream gets it now, and each later stream gets it when it connects. */
export async function setTree(id: string, tree: Record<string, string>): Promise<void> {
	const res = await fetch(`${reloadURL(id)}/tree`, { method: "POST", body: JSON.stringify(tree) });
	if (!res.ok) throw new Error(`setTree ${id}: ${res.status} ${await res.text()}`);
}

/** Tells if the host page of `id` has an open stream. */
export async function streaming(id: string): Promise<boolean> {
	return (await fetch(reloadURL(id), { method: "HEAD" })).ok;
}
