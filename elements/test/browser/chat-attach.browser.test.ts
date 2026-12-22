import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeSource, fakeChat } from "../helpers/chat";

afterEach(() => vi.unstubAllGlobals());

const action = (attach_id: string, call_id: string) => ({
	seq: 0,
	type: "page_action" as const,
	page_call: { call_id, attach_id, name: "open_view", input: { view: "cars" } },
});

describe("chat.attach", () => {
	it("runs a page action and posts its result", async () => {
		const { chat, sent } = fakeChat();
		const onCall = vi.fn(async () => ({ output: { view: "cars" }, undo: () => {} }));
		const stop = chat.attach("cth_1", { actions: [], view: "cars", onCall });
		FakeSource.all[0]?.push(action("att_1", "call_1"));
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]).toMatchObject({
			method: "chat.page_result",
			args: {
				thread: "cth_1",
				call_id: "call_1",
				ok: true,
				output: { view: "cars" },
				undo: true,
			},
		});
		stop();
		expect(FakeSource.all[0]?.closed).toBe(true);
	});

	it("posts the error of a failed action", async () => {
		const { chat, sent } = fakeChat();
		chat.attach("cth_1", {
			actions: [],
			onCall: async () => {
				throw new Error("no such view");
			},
		});
		FakeSource.all[0]?.push(action("att_1", "call_1"));
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(sent[1]).toMatchObject({ args: { ok: false, error: "no such view" } });
	});

	it("ignores a call of another page and of another thread", async () => {
		const { chat } = fakeChat();
		const onCall = vi.fn(async () => ({}));
		chat.attach("cth_1", { actions: [], onCall });
		chat.follow("cth_2", { onFrame: () => {} });
		FakeSource.all[0]?.push(action("att_other", "call_1"));
		FakeSource.all[1]?.push(action("att_1", "call_2"));
		FakeSource.all[0]?.push(action("att_1", "call_3"));
		await vi.waitFor(() => expect(onCall).toHaveBeenCalled());
		expect(onCall.mock.calls).toEqual([[expect.objectContaining({ call_id: "call_3" })]]);
	});

	it("sends a new view on the same stream", async () => {
		const { chat, sent } = fakeChat();
		const first = vi.fn(async () => ({}));
		const second = vi.fn(async () => ({}));
		const stopFirst = chat.attach("cth_1", { actions: [], view: "cars", onCall: first });
		chat.attach("cth_1", { actions: [], view: "car/01J", onCall: second });
		stopFirst();
		FakeSource.all[0]?.push(action("att_2", "call_1"));
		await vi.waitFor(() => expect(second).toHaveBeenCalled());
		expect(first).not.toHaveBeenCalled();
		expect(sent[1]).toMatchObject({ method: "chat.attach", args: { view: "car/01J" } });
		expect(FakeSource.all).toHaveLength(1);
		expect(FakeSource.all[0]?.closed).toBe(false);
	});
});
