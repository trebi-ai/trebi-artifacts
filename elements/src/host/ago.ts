/** The time of a date in words: "now", "5 min ago", "3 h ago", "2 d ago", or its date. */
export function ago(at: string, now: Date): string {
	const then = new Date(at).getTime();
	const s = (now.getTime() - then) / 1000;
	if (!Number.isFinite(then) || s < 60) return "now";
	if (s < 3600) return `${Math.floor(s / 60)} min ago`;
	if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
	if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
	return new Date(at).toLocaleDateString("en", { day: "numeric", month: "short" });
}
