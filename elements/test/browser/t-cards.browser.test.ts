import { page, userEvent } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../src/app/index";
import { cleanup, mount, once, ready, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
beforeEach(() => {
	server = RecordsServer.start(
		Array.from({ length: 8 }, (_, i) => record("car", `rec_${i}`, { name: `Blue Car ${i}` })),
	);
});
afterEach(() => {
	cleanup();
	server.stop();
});

describe("t-cards", () => {
	it("two columns at 390 px, more at 1280 px; Enter sends open", async () => {
		await page.viewport(390, 800);
		const host = mount('<t-cards records="car"></t-cards>');
		host.style.width = "100%";
		const el = host.querySelector("t-cards") as HTMLElement;
		await ready(el);
		const cards = () => [...(el.shadowRoot?.querySelectorAll<HTMLElement>("[part=card]") ?? [])];
		const columns = () => new Set(cards().map((c) => Math.round(c.getBoundingClientRect().x))).size;
		expect(columns()).toBe(2);
		expect(cards()[0]?.querySelector("[part=image]")?.textContent).toBe("BC");
		await page.viewport(1280, 800);
		await until(() => columns() > 2);
		let id = "";
		el.addEventListener("open", (e) => {
			id = (e as CustomEvent).detail.id;
		});
		cards()[1]?.focus();
		await userEvent.keyboard("{Enter}");
		expect(id).toBe("rec_1");
	});

	it("reads a photo from the files route of the app", async () => {
		server.items.thing = [record("thing", "rec_p", { text: "Pump", photo: "files/thing/p.jpg" })];
		const host = mount('<t-cards records="thing" image-field="photo"></t-cards>');
		const el = host.querySelector("t-cards") as HTMLElement;
		await once(el, "load");
		expect(el.shadowRoot?.querySelector("img")?.getAttribute("src")).toBe(
			"_trebi/files/files/thing/p.jpg?thumb=256",
		);
	});
});
