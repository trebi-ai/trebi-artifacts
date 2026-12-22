// The pack app@1: the app shell and its small parts. The import installs the runtime and
// the elements@1 parts.
import { actions } from "@trebi/elements";
import { define } from "../elements/define";
import { TAction } from "./t-action";
import { TApp } from "./t-app";
import { TBoard } from "./t-board";
import { TCalendar } from "./t-calendar";
import { TCards } from "./t-cards";
import { TChat } from "./t-chat";
import { TEmpty } from "./t-empty";
import { TList } from "./t-list";
import { TRecord } from "./t-record";
import { TRecordForm } from "./t-record-form";
import { TSegment } from "./t-segment";
import { TSheet } from "./t-sheet";
import { TToast } from "./t-toast";

export { fieldLabel, fieldText } from "./format";
export {
	TAction,
	TApp,
	TBoard,
	TCalendar,
	TCards,
	TChat,
	TEmpty,
	TList,
	TRecord,
	TRecordForm,
	TSegment,
	TSheet,
	TToast,
};

/** The app object of a page: `app.actions.define` adds a page action of the chat. */
export const app = { actions };

// The shell uses a t-sheet, so the sheet registers first.
if (typeof customElements !== "undefined") {
	// An assignment also wins over an element with the id "app".
	(window as unknown as { app: typeof app }).app = app;
	define("t-sheet", TSheet);
	define("t-toast", TToast);
	define("t-empty", TEmpty);
	define("t-segment", TSegment);
	define("t-action", TAction);
	define("t-app", TApp);
	define("t-list", TList);
	define("t-cards", TCards);
	define("t-record", TRecord);
	define("t-record-form", TRecordForm);
	define("t-calendar", TCalendar);
	define("t-board", TBoard);
	define("t-chat", TChat);
}
