// The pixels of a picture under a point, or in a region, of the box of its element. It has no
// DOM, so the unit tests run it in node. The picture must have a natural size above 0.
import type { Point, Rect, Size } from "../canvas/camera";
import type { ImagePoint } from "../runtime/protocol";

/** How CSS draws a picture in the box of its element: object-fit. */
export type ObjectFit = "fill" | "contain" | "cover" | "none" | "scale-down";

/** The picture in the box of its element: its size, and the place of its top left corner. The rules are those of object-fit and object-position, where a percentage is a share of the free room and a length is in px. A scale of 0 is fill: the picture takes the size of the box. */
function drawn(box: Rect, natural: Size, fit: ObjectFit, position: string): Rect {
	const contain = Math.min(box.w / natural.w, box.h / natural.h);
	const scale = {
		fill: 0,
		contain,
		"scale-down": Math.min(contain, 1),
		cover: Math.max(box.w / natural.w, box.h / natural.h),
		none: 1,
	}[fit];
	const w = scale > 0 ? natural.w * scale : box.w;
	const h = scale > 0 ? natural.h * scale : box.h;
	const [x, y = "50%"] = position.split(/\s+/);
	const at = (part: string, free: number): number =>
		part.endsWith("px") ? Number.parseFloat(part) : free * (Number.parseFloat(part) / 100);
	return { x: box.x + at(x ?? "50%", box.w - w), y: box.y + at(y, box.h - h), w, h };
}

/** The pixel of the picture under the point `at`, in the coordinates of `box`. Null on the letterbox: the point is on no pixel. */
export function imagePixel(
	box: Rect,
	natural: Size,
	fit: ObjectFit,
	position: string,
	at: Point,
): ImagePoint | null {
	const d = drawn(box, natural, fit, position);
	const u = at.x - d.x;
	const v = at.y - d.y;
	if (u < 0 || v < 0 || u >= d.w || v >= d.h) return null;
	const x = Math.min(natural.w - 1, Math.floor((u / d.w) * natural.w));
	const y = Math.min(natural.h - 1, Math.floor((v / d.h) * natural.h));
	return { natural, x, y, fx: x / natural.w, fy: y / natural.h };
}

/** The natural pixels of a region, in the coordinates of `box`, clamped to the picture. Null when the region meets no pixel. */
export function imageBox(
	box: Rect,
	natural: Size,
	fit: ObjectFit,
	position: string,
	region: Rect,
): Rect | null {
	const d = drawn(box, natural, fit, position);
	const lo = Math.max(0, Math.floor(((region.x - d.x) / d.w) * natural.w));
	const to = Math.max(0, Math.floor(((region.y - d.y) / d.h) * natural.h));
	const right = Math.min(natural.w, Math.ceil(((region.x + region.w - d.x) / d.w) * natural.w));
	const bottom = Math.min(natural.h, Math.ceil(((region.y + region.h - d.y) / d.h) * natural.h));
	return right > lo && bottom > to ? { x: lo, y: to, w: right - lo, h: bottom - to } : null;
}
