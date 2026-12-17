// Checks that elements/packs/ is a fresh build of the committed source:
//   node scripts/check-packs.mjs
//
// It builds the packs into a temp folder and compares the decoded bytes and
// raw_sha256 of each file, the sha256 of each committed file with its
// manifest entry, and the version of each manifest with package.json.
// Exit 1 with the list of files that differ.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const committedDir = path.join(root, "packs");
const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const decode = (file, entry) => {
	const raw = readFileSync(file);
	return entry?.encoding === "gzip" ? gunzipSync(raw) : raw;
};

const tmp = mkdtempSync(path.join(tmpdir(), "trebi-artifacts-packs-"));
try {
	const freshDir = path.join(tmp, "packs");
	execFileSync(
		process.execPath,
		[path.join(root, "scripts/pack.mjs"), "--packs", freshDir, "--out", path.join(tmp, "out")],
		{ stdio: "inherit" },
	);
	const problems = [];
	const committed = new Set(readdirSync(committedDir));
	const fresh = new Set(readdirSync(freshDir));
	for (const name of committed)
		if (!fresh.has(name)) problems.push(`${name}: missing from a fresh build`);
	for (const name of fresh) if (!committed.has(name)) problems.push(`${name}: not committed`);
	for (const name of committed) {
		if (!fresh.has(name)) continue;
		const cf = path.join(committedDir, name);
		const ff = path.join(freshDir, name);
		const cm = JSON.parse(readFileSync(path.join(cf, "manifest.json"), "utf8"));
		const fm = JSON.parse(readFileSync(path.join(ff, "manifest.json"), "utf8"));
		if (cm.version !== version)
			problems.push(`${name}: manifest version ${cm.version} is not ${version}`);
		if (fm.version !== version)
			problems.push(`${name}: fresh manifest version ${fm.version} is not ${version}`);
		const names = new Set([...Object.keys(cm.files), ...Object.keys(fm.files)]);
		for (const file of names) {
			const ce = cm.files[file];
			const fe = fm.files[file];
			if (!ce || !fe) {
				problems.push(`${name}/${file}: ${ce ? "not in a fresh build" : "not committed"}`);
				continue;
			}
			const cRaw = readFileSync(path.join(cf, file));
			if (sha256(cRaw) !== ce.sha256)
				problems.push(`${name}/${file}: committed sha256 is not its manifest entry`);
			if (ce.encoding === "gzip" && sha256(gunzipSync(cRaw)) !== ce.raw_sha256)
				problems.push(`${name}/${file}: committed raw_sha256 does not match its bytes`);
			const cBytes = decode(path.join(cf, file), ce);
			const fBytes = decode(path.join(ff, file), fe);
			if (!cBytes.equals(fBytes))
				problems.push(`${name}/${file}: decoded bytes differ from a fresh build`);
			if (ce.raw_sha256 !== fe.raw_sha256)
				problems.push(`${name}/${file}: raw_sha256 differs from a fresh build`);
		}
	}
	if (problems.length) {
		console.error(problems.join("\n"));
		process.exit(1);
	}
	console.log(`packs match a fresh build of ${version}`);
} finally {
	rmSync(tmp, { recursive: true, force: true });
}
