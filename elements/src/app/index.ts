// The pack app@1: the app shell and its small parts. The import installs the runtime and
// the elements@1 parts.
import "@trebi/elements";
import { define } from "../elements/define";
import { TAction } from "./t-action";
import { TApp } from "./t-app";
import { TEmpty } from "./t-empty";
import { TSegment } from "./t-segment";
import { TSheet } from "./t-sheet";
import { TToast } from "./t-toast";

export { TAction, TApp, TEmpty, TSegment, TSheet, TToast };

// The shell uses a t-sheet, so the sheet registers first.
if (typeof customElements !== "undefined") {
	define("t-sheet", TSheet);
	define("t-toast", TToast);
	define("t-empty", TEmpty);
	define("t-segment", TSegment);
	define("t-action", TAction);
	define("t-app", TApp);
}
