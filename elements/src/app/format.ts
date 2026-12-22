import { appBase } from "../runtime/bridge";
import type { RecordFieldInfo } from "../runtime/protocol";

const EMPTY = "—";
const EVERY: Record<string, string> = {
	DAILY: "day",
	WEEKLY: "week",
	MONTHLY: "month",
	YEARLY: "year",
};

/** A repeat rule in words. The parts that name days stay out. */
function repeatText(rule: string): string {
	const parts = new Map(rule.split(";").map((p) => p.split("=") as [string, string]));
	const unit = EVERY[parts.get("FREQ") ?? ""];
	if (!unit) return rule;
	const n = Number(parts.get("INTERVAL") ?? 1);
	return n > 1 ? `Every ${n} ${unit}s` : `Every ${unit}`;
}

function durationText(seconds: number): string {
	if (seconds > 0 && seconds < 60) return `${seconds} s`;
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	if (!hours) return `${minutes} min`;
	return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}

/** A value of a record field as a person reads it. A link stays its id: the caller has titles. */
export function fieldText(v: unknown, f: RecordFieldInfo, locale?: string): string {
	if (v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0))
		return EMPTY;
	switch (f.type) {
		case "money":
			return new Intl.NumberFormat(locale, { style: "currency", currency: f.currency }).format(
				Number(v),
			);
		case "number": {
			const digits = f.decimals ?? 6;
			const n = new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(Number(v));
			return f.unit ? `${n} ${f.unit}` : n;
		}
		case "duration":
			return durationText(Number(v));
		case "date":
			return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
				new Date(String(v)),
			);
		case "datetime":
			return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
				new Date(String(v)),
			);
		case "yes_no":
			return v === true || v === "true" ? "Yes" : "No";
		case "tags":
			return Array.isArray(v) ? v.join(", ") : String(v);
		case "repeat":
			return repeatText(String(v));
		case "image":
		case "file":
			return String(v).split("/").pop() ?? "";
		default:
			return String(v);
	}
}

/** The address of the value of an image or file field. */
export const fileSrc = (path: string): string => `${appBase() ?? ""}_trebi/files/${path}`;

export function fieldLabel(f: RecordFieldInfo): string {
	if (f.label) return f.label;
	const words = f.name.replaceAll("_", " ");
	return words.charAt(0).toUpperCase() + words.slice(1);
}
