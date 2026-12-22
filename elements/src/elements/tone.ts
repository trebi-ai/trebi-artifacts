/** The tones of a status color, and the token of each. */
export const TONES = {
	good: "--t-ok",
	warn: "--t-wait",
	bad: "--t-fail",
	info: "--t-run",
	neutral: "--t-muted-foreground",
} as const;

export type Tone = keyof typeof TONES;

/** The tone of an attribute value. An unknown value is neutral. Null when the value is empty. */
export function toneOf(value: string | null): Tone | null {
	const v = value?.trim().toLowerCase() ?? "";
	if (!v) return null;
	return Object.hasOwn(TONES, v) ? (v as Tone) : "neutral";
}

/** CSS that sets the custom property `prop` from the data-tone attribute of `selector`. */
export const toneRules = (selector: string, prop: string): string =>
	Object.entries(TONES)
		.map(([tone, token]) => `${selector}[data-tone="${tone}"] { ${prop}: var(${token}); }`)
		.join("\n");

/** The colors of a pill whose tone is in `--tone`. The text mixes to keep its contrast. */
export const tonePill = (selector: string): string =>
	`${selector} { color: color-mix(in oklch, var(--tone) 70%, var(--t-foreground)); background: color-mix(in oklch, var(--tone) 14%, transparent); }`;
