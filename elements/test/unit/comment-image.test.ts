import { describe, expect, it } from "vitest";
import { imageBox, imagePixel } from "../../src/live/image";

// The pixels of a picture in the box of its element: the rules of object-fit and object-position.

const box = { x: 0, y: 0, w: 600, h: 400 };
const natural = { w: 1200, h: 800 };

describe("imagePixel", () => {
	it("fill maps each axis of the box to the natural size: a 600 px box to 1200 natural px", () => {
		expect(imagePixel(box, natural, "fill", "50% 50%", { x: 206, y: 48 })).toEqual({
			natural,
			x: 412,
			y: 96,
			fx: 412 / 1200,
			fy: 0.12,
		});
	});

	it("contain maps the picture at its scale, and gives null on the letterbox", () => {
		const square = { w: 1200, h: 1200 };
		// The picture is 400 by 400 in the middle of the box.
		expect(imagePixel(box, square, "contain", "50% 50%", { x: 300, y: 200 })).toEqual({
			natural: square,
			x: 600,
			y: 600,
			fx: 0.5,
			fy: 0.5,
		});
		expect(imagePixel(box, square, "contain", "50% 50%", { x: 50, y: 200 })).toBeNull();
		expect(imagePixel(box, square, "contain", "50% 50%", { x: 550, y: 200 })).toBeNull();
	});

	it("cover with object-position 0 0 maps from the top left, and 100% 100% from the bottom right", () => {
		// A picture of 1200 by 400 covers the box at 1200 by 400: the box shows half of it.
		const wide = { w: 1200, h: 400 };
		expect(imagePixel(box, wide, "cover", "0 0", { x: 412, y: 0 })).toMatchObject({ x: 412, y: 0 });
		expect(imagePixel(box, wide, "cover", "100% 100%", { x: 412, y: 0 })).toMatchObject({
			x: 1012,
			y: 0,
		});
		// A length moves the picture by that many pixels.
		expect(imagePixel(box, wide, "cover", "10px 0px", { x: 412, y: 0 })).toMatchObject({
			x: 402,
			y: 0,
		});
	});

	it("none draws at the natural size, and scale-down is none for a small picture and contain for a large one", () => {
		expect(imagePixel(box, natural, "none", "50% 50%", { x: 300, y: 200 })).toMatchObject({
			x: 600,
			y: 400,
		});
		expect(imagePixel(box, natural, "scale-down", "50% 50%", { x: 206, y: 48 })).toMatchObject({
			x: 412,
			y: 96,
		});
		const small = { w: 300, h: 200 };
		expect(imagePixel(box, small, "scale-down", "50% 50%", { x: 300, y: 200 })).toMatchObject({
			x: 150,
			y: 100,
		});
	});
});

describe("imageBox", () => {
	it("gives the natural pixels of a region", () => {
		expect(imageBox(box, natural, "fill", "50% 50%", { x: 300, y: 100, w: 300, h: 200 })).toEqual({
			x: 600,
			y: 200,
			w: 600,
			h: 400,
		});
	});

	it("clamps a region over the edge of the picture, and gives null when the region meets no pixel", () => {
		expect(imageBox(box, natural, "fill", "50% 50%", { x: 500, y: 300, w: 200, h: 200 })).toEqual({
			x: 1000,
			y: 600,
			w: 200,
			h: 200,
		});
		const square = { w: 1200, h: 1200 };
		expect(imageBox(box, square, "contain", "50% 50%", { x: 0, y: 0, w: 50, h: 400 })).toBeNull();
	});
});
