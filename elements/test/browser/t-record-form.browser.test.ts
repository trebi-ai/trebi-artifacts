import { userEvent } from "@vitest/browser/context";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../src/app/index";
import type { TRecordForm } from "../../src/app/t-record-form";
import { cleanup, mount, ready, until } from "../helpers/page";
import { RecordsServer, record } from "../helpers/recordsServer";

let server: RecordsServer;
beforeEach(() => {
	server = RecordsServer.start([
		record("car", "rec_car", { name: "Blue Gol" }),
		record("thing", "rec_1", {
			text: "Pump",
			price: 320,
			yen: 500,
			at: "2026-12-20T10:00:30.000Z",
		}),
	]);
});
afterEach(() => {
	cleanup();
	server.stop();
});

async function form(attrs = ""): Promise<TRecordForm> {
	const host = mount(`<t-record-form records="thing" ${attrs}></t-record-form>`);
	const el = host.querySelector("t-record-form") as TRecordForm;
	await ready(el);
	return el;
}

const input = <T extends Element = HTMLInputElement>(el: Element, name: string) =>
	el.shadowRoot?.querySelector(`#field-${name}`) as unknown as T;
const errorOf = (el: Element, name: string) =>
	el.shadowRoot?.querySelector(`[data-field=${name}] [part=error]`)?.textContent;
const alert = (el: Element) => el.shadowRoot?.querySelector("[role=alert]")?.textContent;

describe("t-record-form", () => {
	it("builds one input per field type (table above)", async () => {
		const el = await form();
		const shape = (name: string) => {
			const x = input(el, name);
			return x.localName === "input" ? `input:${x.type}` : x.localName;
		};
		expect(
			Object.fromEntries(
				[
					..."text long amount price day at took size color done car labels marks every".split(" "),
				].map((n) => [n, shape(n)]),
			),
		).toEqual({
			text: "input:text",
			long: "textarea",
			amount: "input:text",
			price: "input:text",
			day: "input:date",
			at: "input:datetime-local",
			took: "input:text",
			size: "t-segment",
			color: "select",
			done: "input:checkbox",
			car: "select",
			labels: "input:text",
			marks: "div",
			every: "select",
		});
		expect(input(el, "amount").inputMode).toBe("decimal");
		expect([shape("photo"), shape("paper")]).toEqual(["div", "div"]);
		expect(
			input(el, "done").closest("label")?.getBoundingClientRect().height,
		).toBeGreaterThanOrEqual(44);
		await until(() => input<HTMLSelectElement>(el, "car").options.length === 2);
	});

	it("a missing required field shows its error and gets the focus", async () => {
		const el = await form();
		let fields: unknown;
		el.addEventListener("invalid", (e) => {
			fields = (e as CustomEvent).detail.fields;
		});
		expect(await el.submit()).toBeNull();
		expect(errorOf(el, "text")).toBe("Enter a value");
		expect(el.shadowRoot?.activeElement).toBe(input(el, "text"));
		expect(fields).toEqual([{ field: "text", message: "Enter a value" }]);
		expect(server.writes).toHaveLength(0);
	});

	it("adds a record with the values of the inputs", async () => {
		const el = await form(`fields='["text","took","labels","every","done"]'`);
		await userEvent.fill(input(el, "text"), "Belt");
		await userEvent.fill(input(el, "took"), "90");
		await userEvent.type(input(el, "labels"), "a,b{Enter}");
		await userEvent.selectOptions(input(el, "every"), "MONTHLY");
		const row = await el.submit();
		expect(row?.title).toBe("Belt");
		expect(server.writes[0]?.body?.fields).toEqual({
			text: "Belt",
			took: 5400,
			labels: ["a", "b"],
			every: "FREQ=MONTHLY",
		});
		expect(input(el, "text").value).toBe("");
	});

	it("server field errors go to their fields", async () => {
		server.refuse = {
			status: 422,
			body: {
				error: {
					code: "invalid",
					message: "not valid",
					details: { fields: [{ field: "fields.text", message: "is taken" }] },
				},
			},
		};
		const el = await form(`record-id="rec_1"`);
		await userEvent.fill(input(el, "text"), "Belt");
		await el.submit();
		expect(errorOf(el, "text")).toBe("is taken");
		expect(input(el, "text").getAttribute("aria-invalid")).toBe("true");
	});

	it("412 conflict shows the conflict line", async () => {
		server.refuse = { status: 412, body: { error: { code: "conflict", message: "changed" } } };
		const el = await form(`record-id="rec_1"`);
		await userEvent.fill(input(el, "text"), "Belt");
		await el.submit();
		expect(alert(el)).toContain("This record changed. Load the new values?");
		expect(server.writes[0]?.body).toEqual({ fields: { text: "Belt" }, if_revision: 1 });
		el.shadowRoot?.querySelector<HTMLElement>("[role=alert] button")?.click();
		await until(() => input(el, "text").value === "Pump");
	});

	it("read-only with the readonly attribute", async () => {
		const el = await form(`record-id="rec_1" readonly`);
		expect(input(el, "text").readOnly).toBe(true);
		expect(input<HTMLSelectElement>(el, "color").disabled).toBe(true);
		expect(el.shadowRoot?.querySelector("[type=submit]")).toBeNull();
		expect(await el.submit()).toBeNull();
	});

	it("money keeps the decimals of the currency", async () => {
		const el = await form(`record-id="rec_1"`);
		expect(input(el, "price").value).toMatch(/^320[.,]00$/);
		expect(input(el, "yen").value).toBe("500");
		await userEvent.fill(input(el, "price"), "1,234");
		await el.submit();
		expect(errorOf(el, "price")).toBe("Use at most 2 decimals");
		await userEvent.fill(input(el, "price"), "12,5");
		await el.submit();
		// The untouched time keeps its seconds, so it is not sent.
		expect(server.writes[0]?.body?.fields).toEqual({ price: 12.5 });
	});

	const pickFile = async (el: TRecordForm, field: string, file: File) => {
		const picker = input(el, field).querySelector("input[type=file]") as HTMLInputElement;
		await userEvent.upload(picker, file);
		return picker;
	};
	const photo = () => new File(["x"], "my pump.jpg", { type: "image/jpeg" });

	it("sends an image and keeps the path", async () => {
		const sent: { url: URL; init?: RequestInit }[] = [];
		server.route = (url, init) => {
			if (init?.method !== "POST" || !url.pathname.endsWith("_trebi/files")) return null;
			sent.push({ url, init });
			return Response.json({ path: "files/thing/01.jpg" }, { status: 201 });
		};
		const el = await form(`record-id="rec_1" fields='["photo","paper"]'`);
		// The picture has no file here, so keep its address before its error.
		const pictures: (string | null)[] = [];
		new MutationObserver(() => {
			const img = input(el, "photo").querySelector("img");
			if (img) pictures.push(img.getAttribute("src"));
		}).observe(input(el, "photo"), { childList: true, subtree: true });
		const picker = await pickFile(el, "photo", photo());
		expect([picker.accept, picker.getAttribute("capture")]).toEqual([
			"image/jpeg,image/png,image/webp,image/gif",
			null,
		]);
		const src = await until(() => pictures[0]);
		expect(src).toBe("_trebi/files/files/thing/01.jpg?thumb=256");
		expect(sent[0]?.url.search).toBe("?type=thing&field=photo");
		expect(sent[0]?.init?.headers).toEqual({ "X-Trebi-File-Name": "my%20pump.jpg" });
		expect(sent[0]?.init?.body).toHaveProperty("name", "my pump.jpg");
		await el.submit();
		expect(server.writes[0]?.body?.fields).toEqual({ photo: "files/thing/01.jpg" });
	});

	it("a phone takes a photo or chooses one", async () => {
		const touch = vi
			.spyOn(window, "matchMedia")
			.mockReturnValue({ matches: true } as MediaQueryList);
		const el = await form(`fields='["photo"]'`);
		touch.mockRestore();
		const box = input<HTMLElement>(el, "photo");
		const picker = box.querySelector("input[type=file]") as HTMLInputElement;
		const captures: (string | null)[] = [];
		picker.click = () => void captures.push(picker.getAttribute("capture"));
		const buttons = [...box.querySelectorAll("button")].filter((b) => !b.hidden);
		for (const b of buttons) b.click();
		expect(buttons.map((b) => b.textContent)).toEqual(["Take a photo", "Choose a photo"]);
		expect(captures).toEqual(["environment", null]);
	});

	it("shows the 413 message", async () => {
		const message = "the file is too large: at most 15 MiB";
		server.route = (_url, init) =>
			init?.method === "POST"
				? Response.json({ error: { code: "too_large", message } }, { status: 413 })
				: null;
		const el = await form(`fields='["photo"]'`);
		await pickFile(el, "photo", photo());
		await until(() => input(el, "photo").querySelector("[role=alert]")?.textContent === message);
		expect(input(el, "photo").querySelector("img")).toBeNull();
		expect(input<HTMLElement>(el, "photo").querySelector("progress")?.hidden).toBe(true);
	});
});
