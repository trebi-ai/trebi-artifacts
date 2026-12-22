import { describe, expect, it } from "vitest";
import { parseRoute, type Route, routeHref } from "../../src/app/router";

const plain = ({ query, ...route }: Route) => ({ ...route, query: query.toString() });

describe("parseRoute", () => {
	it.each([
		// An empty view is the first view of the app.
		["", { view: "", query: "" }, "#/"],
		["#/due", { view: "due", query: "" }, "#/due"],
		["#/history/01J", { view: "history", id: "01J", query: "" }, "#/history/01J"],
		["#/history/new", { view: "history", mode: "new", query: "" }, "#/history/new"],
		[
			"#/history/01J/edit",
			{ view: "history", id: "01J", mode: "edit", query: "" },
			"#/history/01J/edit",
		],
		["#/due?month=2026-03", { view: "due", query: "month=2026-03" }, "#/due?month=2026-03"],
		["#/a%20b/c%2Fd", { view: "a b", id: "c/d", query: "" }, "#/a%20b/c%2Fd"],
	])("%s and back", (hash, want, href) => {
		const route = parseRoute(hash);
		expect(plain(route)).toEqual(want);
		expect(routeHref(route)).toBe(href);
		expect(plain(parseRoute(href))).toEqual(want);
	});
});
