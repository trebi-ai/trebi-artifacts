import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");

it("keeps icons.json equal to a fresh run of app-icons.mjs", () => {
	const dir = mkdtempSync(path.join(tmpdir(), "app-icons-"));
	const out = path.join(dir, "icons.json");
	try {
		execFileSync(process.execPath, [path.join(root, "scripts/app-icons.mjs"), out]);
		const committed = path.resolve(root, "../contract/app-design/icons.json");
		expect(readFileSync(out, "utf8")).toBe(readFileSync(committed, "utf8"));
	} finally {
		rmSync(dir, { recursive: true });
	}
});
