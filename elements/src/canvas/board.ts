// The module board.js. The daemon adds it to each board page of a canvas. It forwards Escape,
// the left and right arrows and the board links to the parent, posts page.ready at load, and
// patches the board in place when the parent sends files.changed (live/sync.ts).

import { sync } from "../live/sync";
import { forwardKeys, forwardLinks, postEvent } from "./escape";

forwardKeys(window);
forwardLinks(window);
if (document.readyState === "complete") postEvent(window, "page.ready");
else window.addEventListener("load", () => postEvent(window, "page.ready"), { once: true });
sync();
