export const PHONE_MAX = 599;
export const DESKTOP_MIN = 1024;
/** The height of the bottom tabs, in px. A toast sits above them. */
export const TABS_HEIGHT = 56;

export type SizeClass = "phone" | "tablet" | "desktop";

export function sizeClass(width: number): SizeClass {
	if (width <= PHONE_MAX) return "phone";
	return width < DESKTOP_MIN ? "tablet" : "desktop";
}
