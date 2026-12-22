import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeSource, fakeChat } from "../helpers/chat";

const hide = (hidden: boolean) => {
	Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
	document.dispatchEvent(new Event("visibilitychange"));
};
const source = () => FakeSource.all.at(-1) as FakeSource;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	hide(false);
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("chat.follow", () => {
	it("delivers frames in order and reconnects after the last stored seq", async () => {
		const { chat } = fakeChat();
		const got: number[] = [];
		const states: string[] = [];
		const stop = chat.follow("cth_1", {
			onFrame: (f) => got.push(f.seq),
			onState: (s) => states.push(s),
		});
		expect(source().url).toBe("/apps/cars/_trebi/chat?thread=cth_1&after=0");
		source().onopen?.();
		source().push({ seq: 1, type: "user" });
		source().push({ seq: 2, type: "assistant" });
		source().push({ seq: 0, type: "assistant", delta: true });
		expect(got).toEqual([1, 2, 0]);
		for (const wait of [1000, 2000, 4000, 8000, 15_000, 15_000]) {
			const count = FakeSource.all.length;
			source().onerror?.();
			await vi.advanceTimersByTimeAsync(wait - 1);
			expect(FakeSource.all).toHaveLength(count);
			await vi.advanceTimersByTimeAsync(1);
			expect(source().url).toBe("/apps/cars/_trebi/chat?thread=cth_1&after=2");
		}
		expect(states.slice(0, 2)).toEqual(["open", "retry"]);
		stop();
		expect(source().closed).toBe(true);
	});

	it("stops on hide when idle, and opens again from the last seq", () => {
		const { chat } = fakeChat();
		const states: string[] = [];
		chat.follow("cth_1", { onFrame: () => {}, onState: (s) => states.push(s) });
		source().push({ seq: 1, type: "user" });
		hide(true);
		// A turn is in progress.
		expect(source().closed).toBe(false);
		source().push({ seq: 2, type: "result" });
		expect(source().closed).toBe(true);
		expect(states).toEqual(["closed"]);
		hide(false);
		expect(FakeSource.all).toHaveLength(2);
		expect(source().url).toContain("after=2");
	});
});
