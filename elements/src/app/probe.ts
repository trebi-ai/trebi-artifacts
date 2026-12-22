// Measures a page: sideways scroll, small touch targets, and accessibility faults. A check
// loads it into a page. No page imports it.
export type ProbeFinding = {
	kind: "overflow" | "target" | "axe" | "not_ready";
	impact?: "minor" | "moderate" | "serious" | "critical";
	rule?: string;
	target: string;
	message: string;
};

export type ProbeOptions = { targets: boolean; axe: boolean; wait?: number };
export type ProbeResult = { width: number; height: number; findings: ProbeFinding[] };

const CONTROLS =
	"a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=menuitem], [role=tab], [role=switch], [role=checkbox], [role=radio], [role=option]";
const TARGET = 44;

/** Each element below root in the composed tree. */
function* walk(root: ParentNode): Generator<HTMLElement> {
	for (const el of root.querySelectorAll<HTMLElement>("*")) {
		yield el;
		if (el.shadowRoot) yield* walk(el.shadowRoot);
	}
}

/** A short path that a person can find, through each shadow root. */
function describe(el: Element): string {
	const part = el.getAttribute("part");
	const text = el.textContent?.trim().replace(/\s+/g, " ").slice(0, 30);
	const own = `${el.localName}${el.id ? `#${el.id}` : ""}${part ? `[part="${part}"]` : ""}${text ? ` "${text}"` : ""}`;
	const root = el.getRootNode();
	return root instanceof ShadowRoot ? `${root.host.localName} > ${own}` : own;
}

/** The box of an element that a person can see and point at, else null. */
function shown(el: Element): DOMRect | null {
	const style = getComputedStyle(el);
	if (style.visibility === "hidden" || style.opacity === "0") return null;
	const box = el.getBoundingClientRect();
	// A box of one pixel is text for a screen reader. A box off the page is a skip link.
	if (box.width <= 1 || box.height <= 1 || box.bottom <= 0 || box.right <= 0) return null;
	return box;
}

/** A link inside a line of text takes the height of the line. */
function inText(el: Element): boolean {
	if (el.localName !== "a" || getComputedStyle(el).display !== "inline") return false;
	const around = el.parentElement?.textContent?.trim() ?? "";
	return around.length > (el.textContent?.trim().length ?? 0);
}

function targets(): ProbeFinding[] {
	const out: ProbeFinding[] = [];
	for (const el of walk(document.body)) {
		if (!el.matches(CONTROLS) || el.matches(":disabled") || inText(el)) continue;
		if (!shown(el)) continue;
		// A tap on its label checks a box.
		const check = el instanceof HTMLInputElement && /^(checkbox|radio)$/.test(el.type);
		const box = ((check && el.labels?.[0]) || el).getBoundingClientRect();
		if (box.width >= TARGET - 0.5 && box.height >= TARGET - 0.5) continue;
		out.push({
			kind: "target",
			target: describe(el),
			message: `The control is ${Math.round(box.width)} × ${Math.round(box.height)} px. Make it at least ${TARGET} × ${TARGET} px.`,
		});
	}
	return out;
}

/** The document, and each area of the app shell that scrolls in place of it. */
function overflow(): ProbeFinding[] {
	const areas: [Element, ParentNode][] = [[document.documentElement, document.body]];
	for (const el of walk(document.body)) {
		const root = el.getRootNode();
		if (!(root instanceof ShadowRoot) || root.host.localName !== "t-app") continue;
		if (el.matches('[part="main"], .pane') && shown(el)) areas.push([el, root.host]);
	}
	const out: ProbeFinding[] = [];
	for (const [area, content] of areas) {
		const over = area.scrollWidth - area.clientWidth;
		if (over <= 0) continue;
		let widest: Element = area;
		let right = 0;
		for (const el of walk(content)) {
			const box = shown(el);
			if (box && box.right > right) {
				right = box.right;
				widest = el;
			}
		}
		out.push({
			kind: "overflow",
			target: describe(widest),
			message: `The page scrolls ${over} px sideways.`,
		});
	}
	return out;
}

async function axe(): Promise<ProbeFinding[]> {
	const { default: core } = await import("axe-core");
	const { violations } = await core.run(document, { resultTypes: ["violations"] });
	return violations.flatMap((v) =>
		v.impact === "moderate" || v.impact === "serious" || v.impact === "critical"
			? v.nodes.map((n) => ({
					kind: "axe" as const,
					impact: v.impact as ProbeFinding["impact"],
					rule: v.id,
					target: n.target.flat().join(" > "),
					message: v.help,
				}))
			: [],
	);
}

const loading = () => [...walk(document.body)].filter((el) => el.dataset.state === "loading");

/** Waits for the parts of the page, then measures it. */
export async function probe(o: ProbeOptions): Promise<ProbeResult> {
	const end = Date.now() + (o.wait ?? 5000);
	while (loading().length > 0 && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
	const findings: ProbeFinding[] = loading().map((el) => ({
		kind: "not_ready",
		target: describe(el),
		message: "The part is still loading.",
	}));
	findings.push(...overflow());
	if (o.targets) findings.push(...targets());
	if (o.axe) findings.push(...(await axe()));
	return { width: innerWidth, height: innerHeight, findings };
}

declare global {
	interface Window {
		__trebiProbe?: typeof probe;
	}
}

window.__trebiProbe = probe;
