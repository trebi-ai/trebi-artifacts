import { page } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../../src/app/index";
import { pageActionsReady } from "../../src/app/page-actions";
import { cleanup, mount, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
beforeEach(async () => {
	history.replaceState(null, "", location.pathname + location.search);
	await page.viewport(1280, 800);
	server = RecordsServer.start([
		record("car", "c1", { name: "Blue Gol" }),
		record("car", "c2", { name: "White Onix" }),
	]);
});
afterEach(() => {
	cleanup();
	document.querySelector("t-sheet")?.remove();
	server.stop();
});

const nav = JSON.stringify([
	{ id: "home", label: "Home" },
	{ id: "car", label: "Cars" },
]);

async function cars() {
	const host = mount(
		`<t-app title="Garage" nav='${nav}'><t-list records="car" sort="name" href="#/car/{id}"></t-list></t-app>`,
	);
	const list = host.querySelector("t-list") as HTMLElement;
	await pageActionsReady;
	const rows = () => [...(list.shadowRoot?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
	await until(() => rows().length === 2);
	return { list, rows };
}

const run = (name: string, input: unknown) => app.actions.run(name, input);

describe("page actions", () => {
	it("gives the AI the real names of the views, types, and fields", async () => {
		await cars();
		const actions = app.actions.list();
		expect(actions.map((a) => a.name)).toEqual([
			"open_view",
			"filter",
			"open_record",
			"fill_form",
			"highlight",
		]);
		expect(actions[0]?.input).toMatchObject({ properties: { view: { enum: ["home", "car"] } } });
		expect(actions[3]?.description).toContain("car: name");
		expect((window as unknown as { app: unknown }).app).toBe(app);
		for (const a of actions) expect(JSON.stringify(a.input).length).toBeLessThan(8192);
	});

	it("opens a view and a record, and goes back", async () => {
		await cars();
		const view = await run("open_view", { view: "car" });
		expect(location.hash).toBe("#/car");
		const open = await run("open_record", { type: "car", id: "c2" });
		expect(open.output).toEqual({ opened: "White Onix" });
		expect(location.hash).toBe("#/car/c2");
		open.undo?.();
		expect(location.hash).toBe("#/car");
		view.undo?.();
		expect(location.hash).toBe("#/home");
	});

	it("filters the list with a chip, and restores the filter before", async () => {
		const { list, rows } = await cars();
		const first = await run("filter", {
			where: [{ field: "name", op: "eq", value: "Blue Gol" }],
			label: "Blue",
		});
		await until(() => rows().length === 1);
		const chip = () => document.querySelector("[data-ai-filter]")?.shadowRoot?.textContent;
		expect(chip()).toContain("AIBlue");
		const second = await run("filter", {
			where: [{ field: "name", op: "eq", value: "White Onix" }],
			label: "White",
		});
		await until(() => rows()[0]?.textContent === "White Onix");
		second.undo?.();
		await until(() => rows()[0]?.textContent === "Blue Gol");
		expect(chip()).toContain("AIBlue");
		first.undo?.();
		await until(() => rows().length === 2);
		expect(list.getAttribute("where")).toBeNull();
		expect(chip()).toBeUndefined();
	});

	it("fills a form and does not save it", async () => {
		await cars();
		const filled = await run("fill_form", { type: "car", fields: { name: "Red Uno" } });
		const sheet = document.querySelector("body > t-sheet") as HTMLElement;
		const form = sheet.querySelector("t-record-form") as HTMLElement;
		const input = () => form.shadowRoot?.querySelector<HTMLInputElement>("#field-name");
		await until(() => input()?.value === "Red Uno");
		expect(form.shadowRoot?.querySelector("[part=ai]")?.textContent).toBe(" · AI");
		expect(server.writes).toEqual([]);
		filled.undo?.();
		expect(sheet.isConnected).toBe(false);
	});

	it("marks rows", async () => {
		const { rows } = await cars();
		const marked = await run("highlight", { type: "car", ids: ["c2"] });
		expect(marked.undo).toBeUndefined();
		expect(rows().map((r) => getComputedStyle(r).outlineStyle)).toEqual(["none", "solid"]);
	});

	it("names the allowed values for a bad view, type, or field", async () => {
		await cars();
		await expect(run("open_view", { view: "bikes" })).rejects.toThrow("Use one of: home, car");
		await expect(run("open_record", { type: "bike", id: "1" })).rejects.toThrow("car, service");
		await expect(run("fill_form", { type: "car", fields: { color: "red" } })).rejects.toThrow(
			'Unknown field "color". Use one of: name',
		);
	});
});
