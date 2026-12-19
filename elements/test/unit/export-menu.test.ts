import { describe, expect, it } from "vitest";
import { fileNameOf, menuRows, rows, safeName } from "../../src/host/export";

describe("the Export menu", () => {
	it("the rows of each kind", () => {
		expect(Object.keys(rows)).toEqual(["canvas", "page", "doc"]);
		expect(rows.canvas.map((r) => r.label)).toEqual(["PDF", "PNG", "PNG of this board", "HTML"]);
		expect(rows.page.map((r) => r.format)).toEqual(["pdf", "png", "html"]);
		expect(rows.doc.map((r) => r.format)).toEqual(["pdf", "docx", "md", "html"]);
		for (const list of Object.values(rows))
			for (const r of list) {
				expect(r.label).not.toBe("");
				expect(r.detail).not.toBe("");
			}
	});

	it("menuRows keeps the formats of the route, and the board only with a board", () => {
		expect(menuRows("canvas", ["pdf", "png", "html"]).map((r) => r.label)).toEqual([
			"PDF",
			"PNG",
			"HTML",
		]);
		expect(
			menuRows("canvas", ["pdf", "png", "html"], "boards/cart.html").map((r) => r.label),
		).toEqual(["PDF", "PNG", "PNG of this board", "HTML"]);
		// The row of the board needs the png format too.
		expect(menuRows("canvas", ["pdf"], "boards/cart.html").map((r) => r.label)).toEqual(["PDF"]);
		expect(menuRows("canvas", []).map((r) => r.label)).toEqual([]);
	});

	it("each other kind of page has the rows of a page", () => {
		expect(menuRows("app", ["pdf"])[0]?.label).toBe("PDF");
		expect(menuRows("html", ["pdf"])[0]?.label).toBe("PDF");
		expect(menuRows("doc", ["md", "docx"]).map((r) => r.label)).toEqual(["Word", "Markdown"]);
	});

	it("fileNameOf reads both forms of Content-Disposition", () => {
		expect(fileNameOf(null)).toBe("");
		expect(fileNameOf("inline")).toBe("");
		expect(fileNameOf('attachment; filename="pricing.pdf"')).toBe("pricing.pdf");
		expect(fileNameOf("attachment; filename=report.docx")).toBe("report.docx");
		expect(fileNameOf("attachment; filename*=UTF-8''relat%C3%B3rio.pdf")).toBe("relatório.pdf");
		expect(fileNameOf(`attachment; filename="a.pdf"; filename*=UTF-8''b.pdf`)).toBe("b.pdf");
	});

	it("safeName keeps a name that a browser can save", () => {
		expect(safeName("pricing.pdf")).toBe("pricing.pdf");
		expect(safeName("../../etc/passwd")).toBe("passwd");
		expect(safeName("C:\\dir\\x.png")).toBe("x.png");
		expect(safeName("..")).toBe("download");
		expect(safeName("a\u0000b.pdf")).toBe("ab.pdf");
	});
});
