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
