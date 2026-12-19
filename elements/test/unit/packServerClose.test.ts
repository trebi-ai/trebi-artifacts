import { connect } from "node:net";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { startPackServer } from "../helpers/packServer";

const packs = path.resolve(import.meta.dirname, "../../packs");

describe("startPackServer", () => {
	// The browser run of CI did not end after its summary from v1.15.0: a browser kept one
	// connection of a pack server active, close() waited for it, and vitest never came to close
	// the pages and the browsers. The tests are over at that point, so close() ends the connection.
	it("close() returns while a connection is active", async () => {
		const server = await startPackServer(packs);
		const socket = connect({ port: Number(new URL(server.origin).port), host: "127.0.0.1" });
		await new Promise<void>((resolve, reject) => {
			socket.once("connect", () => resolve());
			socket.once("error", reject);
		});
		// The body of this POST never ends, so the server keeps the request open.
		socket.write(
			'POST /__pages/p1 HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: 40\r\n\r\n{"html":"<p>a',
		);
		await new Promise((r) => setTimeout(r, 200));
		await server.close();
		socket.destroy();
		await expect(fetch(server.origin)).rejects.toThrow();
	});
});
