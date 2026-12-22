// Package artifacts is the public page-host core of a Trebi artifact: the
// wire types of trebi-artifact/1, the elements library, and the contract
// fixtures. Trebi and OverSire import it as core.
package artifacts

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// Protocol is the version string of every bridge frame. The contract is
// contract/CONTRACT.md.
const Protocol = "trebi-artifact/1"

// MaxDownloadBytes is the largest file that a page saves with downloads.save.
const MaxDownloadBytes = 64 << 20

// ErrUnknownProtocol is a frame with a "v" other than Protocol.
var ErrUnknownProtocol = errors.New("unknown artifact protocol version")

// Frame types.
const (
	FrameHello    = "hello"
	FrameReady    = "ready"
	FrameRequest  = "request"
	FrameResponse = "response"
	FrameError    = "error"
	FrameEvent    = "event"
	FrameCancel   = "cancel"
)

// Capability is a bridge capability that a manifest declares.
type Capability string

const (
	CapData       Capability = "data"
	CapConnectors Capability = "connectors"
	CapDB         Capability = "db"
	CapAsk        Capability = "ask"
	CapDownloads  Capability = "downloads"
	CapAssets     Capability = "assets"
	CapComments   Capability = "comments"
	CapUser       Capability = "user"
	CapChat       Capability = "chat"
	CapLog        Capability = "log"
)

// LogWrite is the method of the log capability of an app page. See "Page
// log" in contract/CONTRACT.md.
const LogWrite = "log.write"

// The limits of one log.write: the lines of a call, and the bytes of the JSON
// of one line.
const (
	MaxLogLines     = 20
	MaxLogLineBytes = 2 << 10
)

// Methods of the chat capability of an app. See "App chat" in
// contract/CONTRACT.md.
const (
	ChatOptions    = "chat.options"
	ChatOpen       = "chat.open"
	ChatSend       = "chat.send"
	ChatInterrupt  = "chat.interrupt"
	ChatAnswer     = "chat.answer"
	ChatThreads    = "chat.threads"
	ChatHistory    = "chat.history"
	ChatClose      = "chat.close"
	ChatAttach     = "chat.attach"
	ChatPageResult = "chat.page_result"
)

// The stream of a thread: ChatStreamPath is below the address of the app, and
// ChatFrameEvent is the SSE event of each frame.
const (
	ChatStreamPath = "_trebi/chat"
	ChatFrameEvent = "chat"
)

// Event names. The daemon side or the host sends dataset.changed,
// access.changed, theme, params, comments.changed, snapshot, canvas.play,
// canvas.stop, files.changed, and scroll.restore to the page. The page sends
// page.ready, page.error, canvas.open, canvas.close, comment.focus,
// snapshot.result, and page.scroll to the host. A board page (board.js) sends
// canvas.close, canvas.link, and canvas.step to the canvas viewer that shows
// it in Play.
const (
	EventDatasetChanged = "dataset.changed"
	EventAccessChanged  = "access.changed"
	EventTheme          = "theme"
	EventParams         = "params"
	EventPageReady      = "page.ready"
	EventPageError      = "page.error"
	EventCanvasOpen     = "canvas.open"
	EventCanvasClose    = "canvas.close"
	EventCanvasPlay     = "canvas.play"
	EventCanvasStop     = "canvas.stop"
	EventCanvasLink     = "canvas.link"
	EventCanvasStep     = "canvas.step"

	EventCommentFocus    = "comment.focus"
	EventCommentsChanged = "comments.changed"
	EventSnapshot        = "snapshot"
	EventSnapshotResult  = "snapshot.result"
	// EventFilesChanged goes from the host page to the frame: the paths that changed. The
	// canvas viewer sends it to the frame of a board that said page.live.
	EventFilesChanged = "files.changed"
	// EventPageScroll goes from the frame to the host page: its scroll position.
	EventPageScroll = "page.scroll"
	// EventScrollRestore goes from the host page to a new frame: the scroll to restore.
	EventScrollRestore = "scroll.restore"
	// EventPageLive says that the page can patch itself in place. From then on the host, or
	// the canvas viewer for a board,
	// page sends files.changed to the page.
	EventPageLive = "page.live"
	// EventPagePatched tells the host page what a patch of the page changed.
	EventPagePatched = "page.patched"
	// EventPageRemount asks the host page for a new frame, at the same element.
	EventPageRemount = "page.remount"
	// EventLiveJump asks the page to show a change of the last patch.
	EventLiveJump = "live.jump"
	// The comment events are the comment mode of the host page. It sends
	// EventCommentMode and EventCommentPins to the page. The page sends back
	// EventCommentPick and EventCommentKey. The canvas viewer sends
	// EventCommentProbe to a board in Play, and the board answers with
	// EventCommentHit and EventCommentBoxes.
	EventCommentMode  = "comment.mode"
	EventCommentPick  = "comment.pick"
	EventCommentPins  = "comment.pins"
	EventCommentKey   = "comment.key"
	EventCommentProbe = "comment.probe"
	EventCommentHit   = "comment.hit"
	EventCommentBoxes = "comment.boxes"
	// The canvas viewer sends EventCommentRegion to the frame of a board for
	// the elements and the picture under a box that a person drew, and the board
	// answers with EventCommentUnder. The host page, or the canvas viewer in
	// Play, sends EventCommentSnapshot to a frame, and the frame answers with
	// EventCommentSnapshotted.
	EventCommentRegion      = "comment.region"
	EventCommentUnder       = "comment.under"
	EventCommentSnapshot    = "comment.snapshot"
	EventCommentSnapshotted = "comment.snapshotted"
	// EventCommentAnchored goes from a page, or from the canvas viewer for a board, to the host
	// page: the anchors of the pins as the page measured them.
	EventCommentAnchored = "comment.anchored"
)

// Error codes of a bridge error frame. A code is also the code of the /v1
// error envelope of the same failure.
const (
	CodeNotDeclared    = "not_declared"
	CodePendingAccess  = "pending_access"
	CodeNotAllowed     = "not_allowed"
	CodeDenied         = "denied"
	CodeConfirmNeeded  = "confirm_required" // made by the host from a 409
	CodeOperationOff   = "operation_off"
	CodeRateLimited    = "rate_limited"
	CodeHeld           = "held"
	CodeRefused        = "refused"
	CodeInvalid        = "invalid"
	CodeOperationError = "operation_failed"
	CodeUnavailable    = "unavailable"
	CodeUnauthorized   = "unauthorized"
	CodeTooLarge       = "too_large"
	CodeConflict       = "conflict"
	CodeRevoked        = "revoked"
	// CodeNotPicked: the owner did not pick this write for a guest viewer.
	CodeNotPicked = "not_picked"
	// CodeInUse: a link of another record blocks a remove.
	CodeInUse = "in_use"
	// CodeNeedsApproval: a change of the record tables waits for a person.
	CodeNeedsApproval = "needs_approval"
	// CodePageClosed: no page is attached to the chat thread.
	CodePageClosed = "page_closed"
	// CodePageTimeout: the attached page did not answer a page action in time.
	CodePageTimeout = "page_timeout"
)

// ErrorCodes lists every error code of the protocol.
func ErrorCodes() []string {
	return []string{
		CodeNotDeclared, CodePendingAccess, CodeNotAllowed, CodeDenied, CodeConfirmNeeded,
		CodeOperationOff, CodeRateLimited, CodeHeld, CodeRefused, CodeInvalid,
		CodeOperationError, CodeUnavailable, CodeUnauthorized, CodeTooLarge, CodeConflict,
		CodeRevoked, CodeNotPicked, CodeInUse, CodeNeedsApproval,
		CodePageClosed, CodePageTimeout,
	}
}

// Head is the part that every frame has. A reader decodes it first.
type Head struct {
	V    string `json:"v"`
	Type string `json:"type"`
	ID   string `json:"id,omitempty"`
}

// Check refuses a frame with an unknown version.
func (h Head) Check() error {
	if h.V != Protocol {
		return fmt.Errorf("%w: %q", ErrUnknownProtocol, h.V)
	}
	return nil
}

// Hello is the first frame of a page. The host answers with Ready.
type Hello struct {
	V       string `json:"v"`
	Type    string `json:"type"`
	Runtime string `json:"runtime"`
}

// Ready is the answer to Hello. Capabilities lists only the declared ones.
type Ready struct {
	V            string            `json:"v"`
	Type         string            `json:"type"`
	Artifact     ReadyArtifact     `json:"artifact"`
	Capabilities []Capability      `json:"capabilities"`
	Viewer       Viewer            `json:"viewer"`
	Params       map[string]string `json:"params,omitempty"`
}

// ReadyArtifact names the artifact and the version that the page shows.
type ReadyArtifact struct {
	ID      string `json:"id"`
	Version int    `json:"version"`
	Title   string `json:"title"`
	Type    string `json:"type"`
}

// Viewer is who looks at the page. Kind is ViewerOwner, "share" with the id of
// the share, ViewerNetwork with the viewer of NetworkViewer, or ViewerExport.
type Viewer struct {
	Kind string `json:"kind"`
	ID   string `json:"id"`
}

// Request is a call from the page. Method is the method inside Capability.
type Request struct {
	V          string          `json:"v"`
	Type       string          `json:"type"`
	ID         string          `json:"id"`
	Capability Capability      `json:"capability"`
	Method     string          `json:"method"`
	Args       json.RawMessage `json:"args,omitempty"`
}

// Response is the result of one Request.
type Response struct {
	V      string          `json:"v"`
	Type   string          `json:"type"`
	ID     string          `json:"id"`
	Result json.RawMessage `json:"result"`
}

// ErrorFrame is the failure of one Request.
type ErrorFrame struct {
	V     string      `json:"v"`
	Type  string      `json:"type"`
	ID    string      `json:"id"`
	Error BridgeError `json:"error"`
}

// BridgeError is the object of the /v1 error envelope.
type BridgeError struct {
	Code    string         `json:"code"`
	Message string         `json:"message"`
	Details map[string]any `json:"details,omitempty"`
}

func (e *BridgeError) Error() string { return e.Code + ": " + e.Message }

// Event is a message with no answer. Data depends on Name.
type Event struct {
	V    string          `json:"v"`
	Type string          `json:"type"`
	Name string          `json:"name"`
	Data json.RawMessage `json:"data,omitempty"`
}

// Cancel withdraws the Request with the same id.
type Cancel struct {
	V    string `json:"v"`
	Type string `json:"type"`
	ID   string `json:"id"`
}

// Data of the events.
type (
	DatasetChangedData struct {
		Dataset string `json:"dataset"`
		Version int    `json:"version"`
	}
	ThemeData struct {
		Mode string `json:"mode"` // light or dark
	}
	PageErrorData struct {
		Message string `json:"message"`
		Stack   string `json:"stack,omitempty"`
	}
	CanvasOpenData struct {
		Board string `json:"board"`
	}
	// CanvasPlayData names the board that Play shows. No board starts at the first board.
	CanvasPlayData struct {
		Board string `json:"board,omitempty"`
	}
	// CanvasLinkData is the absolute URL of a link that a person clicked in a board.
	CanvasLinkData struct {
		Href string `json:"href"`
	}
	// CanvasStepData moves Play one board: By is 1 or -1.
	CanvasStepData struct {
		By int `json:"by"`
	}
	// CommentFocusData names a comment, or a block, that the person clicked.
	CommentFocusData struct {
		Comment string `json:"comment,omitempty"`
		Block   string `json:"block,omitempty"`
	}
	// SnapshotData asks the page for an image of each block, or of the
	// blocks that Blocks names.
	SnapshotData struct {
		Request string   `json:"request"`
		Blocks  []string `json:"blocks,omitempty"`
	}
	// SnapshotResultData answers a SnapshotData with an image for each block id.
	SnapshotResultData struct {
		Request string                `json:"request"`
		Images  map[string]BlockImage `json:"images"`
	}
)

// FilesChanged is the data of files.changed: the paths that changed in the folder.
type FilesChanged struct {
	Paths []string `json:"paths"`
}

// ScrollAnchor is the element that keeps the place of the reader across a
// change. Path is a child-index path from body, for example "0/2/5". ID is
// the id of the element, Text the first 64 characters of its text, Offset its
// top in pixels from the top of the viewport.
type ScrollAnchor struct {
	Path   string  `json:"path"`
	ID     string  `json:"id,omitempty"`
	Text   string  `json:"text,omitempty"`
	Offset float64 `json:"offset"`
}

// Scroll is the data of page.scroll and scroll.restore.
type Scroll struct {
	X      float64       `json:"x"`
	Y      float64       `json:"y"`
	Anchor *ScrollAnchor `json:"anchor,omitempty"`
}

// PageLiveData is the data of page.live: the page can patch itself in place.
type PageLiveData struct {
	Patch bool `json:"patch"`
}

// PageChange is one change that a patch made. Kind is text, added, removed,
// style, image or board. Target is an opaque id for live.jump.
type PageChange struct {
	Kind   string `json:"kind"`
	Label  string `json:"label"`
	Target string `json:"target"`
}

// PagePatchedData is the data of page.patched: what the patch changed.
type PagePatchedData struct {
	Changes []PageChange `json:"changes"`
	Board   string       `json:"board,omitempty"`
}

// PageRemountData is the data of page.remount: the page cannot patch, so the
// host makes a new frame. Anchor returns the view to the same element.
type PageRemountData struct {
	Anchor *ScrollAnchor `json:"anchor,omitempty"`
}

// LiveJumpData is the data of live.jump: the page shows this change.
type LiveJumpData struct {
	Target string `json:"target,omitempty"`
	Board  string `json:"board,omitempty"`
}

// BridgeCall is the body of POST /v1/artifacts/{id}/bridge and of the bridge
// route of an app page. It holds Hello or Request. The body of an app page has
// no Cap: the app knows the person from the request.
type BridgeCall struct {
	Cap     string   `json:"cap,omitempty"`
	Hello   *Hello   `json:"hello,omitempty"`
	Request *Request `json:"request,omitempty"`
}

// ConfirmCall is the body of POST /v1/artifacts/{id}/bridge/confirm.
// Decision is once, always or deny.
type ConfirmCall struct {
	Cap       string `json:"cap"`
	ConfirmID string `json:"confirm_id"`
	Decision  string `json:"decision"`
}

// Decisions of a ConfirmCall.
const (
	DecisionOnce   = "once"
	DecisionAlways = "always"
	DecisionDeny   = "deny"
)

// ConfirmDenied is the answer to a ConfirmCall with the decision deny.
type ConfirmDenied struct {
	Decision string `json:"decision"`
}

// Confirm is in the details of a 409 confirm_required. The values come from
// the daemon. Display only repeats the hints of the page.
type Confirm struct {
	ConfirmID       string         `json:"confirm_id"`
	Title           string         `json:"title"`
	Summary         string         `json:"summary"`
	Connection      string         `json:"connection"`
	ConnectionLabel string         `json:"connection_label"`
	Operation       string         `json:"operation"`
	OperationLabel  string         `json:"operation_label"`
	Input           map[string]any `json:"input,omitempty"`
	Display         *Display       `json:"display,omitempty"`
	ExpiresAt       time.Time      `json:"expires_at"`
}

// Display holds the hints of a page for the confirm dialog.
type Display struct {
	Subject string `json:"subject,omitempty"`
	Before  string `json:"before,omitempty"`
}

// ConnectorsCallArgs is the args of connectors.call. SaveAs names a dataset
// that stores the rows of the result.
type ConnectorsCallArgs struct {
	Connection string         `json:"connection"`
	Operation  string         `json:"operation"`
	Input      map[string]any `json:"input,omitempty"`
	SaveAs     string         `json:"save_as,omitempty"`
	Display    *Display       `json:"display,omitempty"`
}

// ConnectorsCallResult is the result of connectors.call.
type ConnectorsCallResult struct {
	Format string          `json:"format"`
	Output json.RawMessage `json:"output,omitempty"`
	Text   string          `json:"text,omitempty"`
	Rows   *Rows           `json:"rows,omitempty"`
	TookMS int64           `json:"took_ms"`
}

// Rows is the table of a connectors.call result.
type Rows struct {
	Columns []string   `json:"columns"`
	Values  [][]string `json:"values"`
}

// ConnectorsListResult is the result of connectors.list. The method has no
// args.
type ConnectorsListResult struct {
	Operations []DeclaredOp `json:"operations"`
}

// DeclaredOp is an operation that the manifest declares. Access is pending,
// allowed or denied. Gate is the state of the operation of the connection.
type DeclaredOp struct {
	Connection string  `json:"connection"`
	Operation  string  `json:"operation"`
	Label      string  `json:"label"`
	Write      bool    `json:"write"`
	Access     string  `json:"access"`
	Gate       OpState `json:"gate"`
}

// DBRecord is one document of a collection. The daemon takes the viewer from
// the link, so no frame has it.
type DBRecord struct {
	Collection string          `json:"collection"`
	Key        string          `json:"key"`
	Doc        json.RawMessage `json:"doc"`
	Revision   int64           `json:"revision"`
	UpdatedAt  time.Time       `json:"updated_at"`
}

// Arguments and results of the db methods.
type (
	DBGetArgs struct {
		Collection string `json:"collection"`
		Key        string `json:"key"`
	}
	// DBGetResult has a null record when the key does not exist.
	DBGetResult struct {
		Record *DBRecord `json:"record"`
	}
	// DBPutArgs creates or replaces a document. A set IfRevision must match
	// the stored revision, else the call fails with conflict. Zero means that
	// the document must not exist.
	DBPutArgs struct {
		Collection string          `json:"collection"`
		Key        string          `json:"key"`
		Doc        json.RawMessage `json:"doc"`
		IfRevision *int64          `json:"if_revision,omitempty"`
	}
	DBListArgs struct {
		Collection string `json:"collection"`
		After      string `json:"after,omitempty"`
		Limit      int    `json:"limit,omitempty"`
	}
	DBListResult struct {
		Items     []DBRecord `json:"items"`
		NextAfter string     `json:"next_after,omitempty"`
	}
	DBDeleteArgs struct {
		Collection string `json:"collection"`
		Key        string `json:"key"`
	}
	DBDeleteResult struct {
		Deleted bool `json:"deleted"`
	}
)

// Ask formats.
const (
	AskText = "text"
	AskJSON = "json"
)

// AskArgs is the args of ask.ask. Format is text or json.
type AskArgs struct {
	Prompt string          `json:"prompt"`
	Data   json.RawMessage `json:"data,omitempty"`
	Format string          `json:"format,omitempty"`
}

// AskReply has Text for the format text and JSON for the format json.
type AskReply struct {
	Text   string          `json:"text,omitempty"`
	JSON   json.RawMessage `json:"json,omitempty"`
	TookMS int64           `json:"took_ms"`
}

// Arguments and results of the data methods. data.list has no args.
type (
	DataListResult struct {
		Datasets []Dataset `json:"datasets"`
	}
	DataRefreshArgs struct {
		Dataset string            `json:"dataset"`
		Inputs  map[string]string `json:"inputs,omitempty"`
	}
	DataAppendArgs struct {
		Dataset string     `json:"dataset"`
		Columns []string   `json:"columns"`
		Rows    [][]string `json:"rows"`
	}
)

// DownloadsSaveArgs is the args of downloads.save. The host handles it alone.
// The content is at most MaxDownloadBytes.
type DownloadsSaveArgs struct {
	Name          string `json:"name"`
	MIME          string `json:"mime"`
	ContentBase64 string `json:"content_base64"`
}

// DownloadsSaveResult is the answer after the person chose a place.
type DownloadsSaveResult struct {
	Name  string `json:"name"`
	Bytes int64  `json:"bytes"`
}

// Arguments and results of the assets, comments and user methods.
type (
	// AssetsPutArgs uploads one file. The content is at most MaxDownloadBytes.
	AssetsPutArgs struct {
		Name          string `json:"name"`
		MIME          string `json:"mime"`
		ContentBase64 string `json:"content_base64"`
	}
	AssetsPutResult struct {
		Path string `json:"path"`
	}
	AssetsListResult struct {
		Assets []Asset `json:"assets"`
	}
	CommentsListArgs struct {
		Version int          `json:"version,omitempty"`
		State   CommentState `json:"state,omitempty"`
		// AllVersions asks for the threads of each version, newest first.
		AllVersions bool `json:"all_versions,omitempty"`
	}
	CommentsListResult struct {
		Comments []Comment `json:"comments"`
		// Batches are the batches of the artifact that have open comments.
		Batches []Batch `json:"batches,omitempty"`
	}
	CommentsAddArgs struct {
		Anchor   Anchor `json:"anchor"`
		Text     string `json:"text"`
		ParentID string `json:"parent_id,omitempty"`
		Send     bool   `json:"send,omitempty"`
	}
	// UserGetResult is who looks at the page. Role is owner, and viewer on a
	// share. A page of an app gives admin, member or guest, the person name,
	// and guest for a viewer that no person matches.
	UserGetResult struct {
		Name   string `json:"name"`
		Role   string `json:"role"`
		Person string `json:"person,omitempty"`
		Guest  bool   `json:"guest,omitempty"`
	}
)

// The wire types of the page log.
type (
	// LogWriteArgs is the args of log.write.
	LogWriteArgs struct {
		Lines []PageLogLine `json:"lines"`
	}
	// PageLogLine is one line of an app page. TS is RFC 3339, and Level is
	// debug, info, warn, or error.
	PageLogLine struct {
		TS     string          `json:"ts"`
		Level  string          `json:"level"`
		Event  string          `json:"event"`
		Msg    string          `json:"msg,omitempty"`
		Trace  string          `json:"trace,omitempty"`
		Err    string          `json:"err,omitempty"`
		Stack  string          `json:"stack,omitempty"`
		URL    string          `json:"url,omitempty"`
		Fields json.RawMessage `json:"fields,omitempty"`
	}
	// LogWriteResult is the count of the lines that the log took.
	LogWriteResult struct {
		Accepted int `json:"accepted"`
	}
)

// Check verifies the limits of the lines.
func (a LogWriteArgs) Check() error {
	if len(a.Lines) > MaxLogLines {
		return Invalid("lines", "at most %d lines", MaxLogLines)
	}
	for i, line := range a.Lines {
		var b bytes.Buffer
		enc := json.NewEncoder(&b)
		// The page does not escape HTML, and a stack has "<anonymous>".
		enc.SetEscapeHTML(false)
		if err := enc.Encode(line); err != nil {
			return Invalid(fmt.Sprintf("lines[%d]", i), "%s", err.Error())
		}
		if b.Len()-1 > MaxLogLineBytes {
			return Invalid(fmt.Sprintf("lines[%d]", i), "at most %d bytes", MaxLogLineBytes)
		}
	}
	return nil
}

// ErrUnavailable is a call to a capability that this daemon does not serve yet.
var ErrUnavailable = errors.New("this capability is not available")

// RateLimitError is a call that comes too soon after the last ones.
type RateLimitError struct{ RetryAfter time.Duration }

func (e *RateLimitError) Error() string {
	return fmt.Sprintf("too many calls; try again in %s", e.RetryAfter.Round(time.Second))
}

// ConfirmRequiredError is a call that waits for the person. The host shows
// Confirm in its dialog and answers with Bridge.Confirm.
type ConfirmRequiredError struct{ Confirm Confirm }

func (e *ConfirmRequiredError) Error() string {
	return fmt.Sprintf("operation %s.%s needs the confirmation of the user", e.Confirm.Connection, e.Confirm.Operation)
}

// OpState is the state of an operation of a connection, as a manifest
// declares it.
type OpState string

// CommentState is where a thread stands. A pending comment is not sent yet.
// Open means that the comment waits for the agent. Sent means that a user
// comment went to the owner agent. Addressed means that the agent named the
// version with the change. The user resolves a thread.
type CommentState string

const (
	CommentPending   CommentState = "pending"
	CommentOpen      CommentState = "open"
	CommentSent      CommentState = "sent"
	CommentAddressed CommentState = "addressed"
	CommentResolved  CommentState = "resolved"
)

// Valid reports whether c is a state that the protocol knows.
func (c CommentState) Valid() bool {
	return c == CommentPending || c == CommentOpen || c == CommentSent || c == CommentAddressed || c == CommentResolved
}

// Who wrote a comment.
const (
	AuthorUser  = "user"
	AuthorAgent = "agent"
)

// Comment is one message of a thread on a doc or a page. A top-level comment
// has an anchor. A reply has a ParentID and the anchor of its parent. Batch is
// the submit that sent the comment. Addressed is the version that the answer
// of the agent names. Version is the origin of the comment. Match is where
// its anchor stands in the version that the reader looks at. Orphaned is true
// when that match is missing. Crop is the small picture of the place of the
// comment. A reply has no crop.
type Comment struct {
	ID             string       `json:"id"`
	ArtifactID     string       `json:"artifact_id"`
	Version        int          `json:"version"`
	ParentID       string       `json:"parent_id,omitempty"`
	Anchor         Anchor       `json:"anchor"`
	Text           string       `json:"text"`
	AuthorKind     string       `json:"author_kind"`
	Author         string       `json:"author"`
	State          CommentState `json:"state"`
	Batch          string       `json:"batch,omitempty"`
	Addressed      int          `json:"addressed,omitempty"`
	Orphaned       bool         `json:"orphaned"`
	Match          *AnchorMatch `json:"match,omitempty"`
	Crop           *CommentCrop `json:"crop,omitempty"`
	ConversationID string       `json:"conversation_id,omitempty"`
	Revision       int64        `json:"revision"`
	CreatedAt      time.Time    `json:"created_at"`
	UpdatedAt      time.Time    `json:"updated_at"`
}

// Batch is one submit of the pending comments of an artifact. Version is the
// version that the page showed. Comments lists the ids of the comments. Note is the text that goes with them. Delivery
// says how the batch goes to the agent.
type Batch struct {
	ID         string         `json:"id"`
	ArtifactID string         `json:"artifact_id"`
	Version    int            `json:"version"`
	Note       string         `json:"note"`
	Comments   []string       `json:"comments"`
	Author     string         `json:"author"`
	CreatedAt  time.Time      `json:"created_at"`
	Delivery   *BatchDelivery `json:"delivery,omitempty"`
}

// BatchDelivery is how a batch goes to the agent. State is queued (the batch
// waits), sending (a path has the batch) or delivered. Label says the state
// in words. At is when the state was set.
type BatchDelivery struct {
	State DeliveryState `json:"state"`
	Label string        `json:"label"`
	At    *time.Time    `json:"at,omitempty"`
}

// DeliveryState is where the delivery of a batch stands.
type DeliveryState string

const (
	// DeliveryQueued: the batch waits for a path to the agent.
	DeliveryQueued DeliveryState = "queued"
	// DeliverySending: a path has the batch.
	DeliverySending DeliveryState = "sending"
	// DeliveryDone: the agent got the batch.
	DeliveryDone DeliveryState = "delivered"
)

// Valid reports whether d is a state that the protocol knows.
func (d DeliveryState) Valid() bool {
	return d == DeliveryQueued || d == DeliverySending || d == DeliveryDone
}

// CommentNewArgs is the body of the POST that adds a comment to the comments
// route of the host. ParentID makes a reply. Snapshot is a copy of the DOM of
// the page at the comment, for the crop of the comment. A reply has none.
type CommentNewArgs struct {
	Version  int          `json:"version"`
	Anchor   Anchor       `json:"anchor"`
	Text     string       `json:"text"`
	ParentID string       `json:"parent_id,omitempty"`
	Snapshot *DOMSnapshot `json:"snapshot,omitempty"`
}

// MaxSnapshotBytes is the most bytes of the HTML of a DOMSnapshot.
const MaxSnapshotBytes = 2 << 20

// DOMSnapshot is a copy of the DOM of a page, or of a board, as it was on the
// screen at a comment. Board is the path of that board. Viewport is the size of
// the page frame. The data is private: the host keeps it only until it makes
// the crop, and a Comment never holds it.
type DOMSnapshot struct {
	HTML     string `json:"html"`
	Board    string `json:"board,omitempty"`
	Viewport Size   `json:"viewport"`
}

// Check verifies the args of a new comment: the anchor of a comment that is not
// a reply, then its snapshot. Errors: the errors of Anchor.Check, an
// *InvalidError for a snapshot on a reply, and a *BridgeError with CodeTooLarge
// for a snapshot over MaxSnapshotBytes.
func (a CommentNewArgs) Check() error {
	if a.ParentID != "" {
		if a.Snapshot != nil {
			return Invalid("snapshot", "a reply has no snapshot")
		}
		return nil
	}
	if err := a.Anchor.Check(); err != nil {
		return err
	}
	if a.Snapshot != nil && len(a.Snapshot.HTML) > MaxSnapshotBytes {
		return &BridgeError{Code: CodeTooLarge, Message: "the snapshot is over 2 MiB", Details: map[string]any{"what": "snapshot", "limit": MaxSnapshotBytes}}
	}
	return nil
}

// CropState says where the crop of a comment stands.
type CropState string

const (
	// CropQueued: the crop waits for a render.
	CropQueued CropState = "queued"
	// CropReady: the crop is an image.
	CropReady CropState = "ready"
	// CropNone: the comment has no crop. Reason says why.
	CropNone CropState = "none"
)

// CommentCrop is the crop of a comment: a small picture of its place with the
// mark of the anchor on it. W and H are the size of the picture.
type CommentCrop struct {
	State  CropState `json:"state"`
	Reason string    `json:"reason,omitempty"`
	W      int       `json:"w,omitempty"`
	H      int       `json:"h,omitempty"`
}

// CommentEditArgs is the body of the POST that changes the text of a pending
// comment.
type CommentEditArgs struct {
	Text string `json:"text"`
}

// CommentSubmitArgs is the body of the POST that sends all pending comments
// of the artifact as one batch. Version is the version that the page shows.
type CommentSubmitArgs struct {
	Version int    `json:"version"`
	Note    string `json:"note"`
}

// CommentChange is the data of one comments frame of the stream of the
// comments route. The page reads the list again.
type CommentChange struct {
	ArtifactID string       `json:"artifact_id"`
	Comment    string       `json:"comment"`
	State      CommentState `json:"state"`
	Revision   int64        `json:"revision"`
}

// AnchorStatus is where an anchor of an older version stands in a newer version.
type AnchorStatus string

const (
	// AnchorSame: the anchor is at the same place, with the same text.
	AnchorSame AnchorStatus = "same"
	// AnchorChanged: the place is there, but its text, its box, its picture or its board differs.
	AnchorChanged AnchorStatus = "changed"
	// AnchorMissing: the newer version has no such place.
	AnchorMissing AnchorStatus = "missing"
	// AnchorPending: a script builds the place, so a browser must find it.
	AnchorPending AnchorStatus = "pending"
)

// Valid reports whether s is a status that the protocol knows.
func (s AnchorStatus) Valid() bool {
	return s == AnchorSame || s == AnchorChanged || s == AnchorMissing || s == AnchorPending
}

// AnchorCheck says who found the anchor: the source files, or the layout of a page.
type AnchorCheck string

const (
	CheckSource AnchorCheck = "source"
	CheckLayout AnchorCheck = "layout"
)

// AnchorMatch is the place of an anchor of an older version in version Version.
// Anchor is the locator in that version; it is nil when the status is missing.
// Changes holds text, box, image or board.
type AnchorMatch struct {
	Version int          `json:"version"`
	Status  AnchorStatus `json:"status"`
	Anchor  *Anchor      `json:"anchor,omitempty"`
	Changes []string     `json:"changes,omitempty"`
	Check   AnchorCheck  `json:"check"`
}

// AnchorReport is one anchor of a page, as its browser measured it.
type AnchorReport struct {
	CommentID string       `json:"comment_id"`
	Status    AnchorStatus `json:"status"`
	Anchor    *Anchor      `json:"anchor,omitempty"`
	Changes   []string     `json:"changes,omitempty"`
}

// CommentsAnchoredArgs is the body of the POST of the reports of a page to the
// comments route. It is also the data of the event comment.anchored, with no version.
type CommentsAnchoredArgs struct {
	Version int            `json:"version,omitempty"`
	Reports []AnchorReport `json:"reports"`
}

// AnchorKind is the kind of place that an anchor points at.
type AnchorKind string

const (
	AnchorPoint   AnchorKind = "point"
	AnchorRegion  AnchorKind = "region"
	AnchorCanvas  AnchorKind = "canvas"
	AnchorText    AnchorKind = "text"
	AnchorBlock   AnchorKind = "block"
	AnchorElement AnchorKind = "element"
	AnchorBoard   AnchorKind = "board"
)

// Box is a rectangle in pixels of the document of a page, or of a board of a
// canvas.
type Box struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

// Size is a size in pixels.
type Size struct {
	W int `json:"w"`
	H int `json:"h"`
}

// Point is a position in pixels.
type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// ImagePoint is a pixel of a picture. Path is the path of the picture in the
// bundle, from its root. Src is the URL of a picture that is not in the bundle.
// Natural is the size that the browser gives the picture: it follows the EXIF
// orientation and the density of srcset. X and Y are pixels in that size. FX
// and FY are the same pixel as a fraction from 0 to 1.
type ImagePoint struct {
	Path    string  `json:"path,omitempty"`
	Src     string  `json:"src,omitempty"`
	Natural Size    `json:"natural"`
	X       int     `json:"x"`
	Y       int     `json:"y"`
	FX      float64 `json:"fx"`
	FY      float64 `json:"fy"`
}

// ImageBox is a region on a picture. Box is in natural pixels.
type ImageBox struct {
	Path    string `json:"path,omitempty"`
	Src     string `json:"src,omitempty"`
	Natural Size   `json:"natural"`
	Box     Box    `json:"box"`
}

// ElementAnchor points at an element of a page. OID is its data-oid, ID is
// its id, and Path is a short CSS path. Tag is the tag name. Text is an
// excerpt of at most 80 characters. Box is the rectangle of the element when
// the page sent it.
type ElementAnchor struct {
	OID  string `json:"oid,omitempty"`
	ID   string `json:"id,omitempty"`
	Path string `json:"path,omitempty"`
	Tag  string `json:"tag"`
	Text string `json:"text,omitempty"`
	Box  *Box   `json:"box,omitempty"`
}

// Anchor points at a place in a doc, a page, or a board. A text range is a
// quote with the text before and after it, which tells equal quotes apart.
// Block set with no Quote means the whole block. Quote with Block set
// searches that block only. Element points at an element of a page. A text
// anchor can also have the Element of the block that holds the quote. Board
// is the board of a canvas. Point is a pixel of a picture; the anchor also has
// the Element of the picture. Region is a box in the pixels of the page or of
// the board. It has Image when it is on a picture, and Under, the top elements
// that are fully in it (at most 8). Canvas is a position on the empty surface
// of a canvas, and Near is its nearest board. Viewport is the size of the page
// frame at the comment. The size of a board is in the canvas.
type Anchor struct {
	Block    string          `json:"block,omitempty"`
	Quote    string          `json:"quote,omitempty"`
	Prefix   string          `json:"prefix,omitempty"`
	Suffix   string          `json:"suffix,omitempty"`
	Board    string          `json:"board,omitempty"`
	Element  *ElementAnchor  `json:"element,omitempty"`
	Point    *ImagePoint     `json:"point,omitempty"`
	Region   *Box            `json:"region,omitempty"`
	Image    *ImageBox       `json:"image,omitempty"`
	Under    []ElementAnchor `json:"under,omitempty"`
	Canvas   *Point          `json:"canvas,omitempty"`
	Near     string          `json:"near,omitempty"`
	Viewport *Size           `json:"viewport,omitempty"`
}

// Kind gives the kind of the place that a points at: a pixel, a region, a
// canvas position, a quote, an element, a board with no block, else a block.
func (a Anchor) Kind() AnchorKind {
	switch {
	case a.Point != nil:
		return AnchorPoint
	case a.Region != nil:
		return AnchorRegion
	case a.Canvas != nil:
		return AnchorCanvas
	case a.Quote != "":
		return AnchorText
	case a.Element != nil:
		return AnchorElement
	case a.Board != "" && a.Block == "":
		return AnchorBoard
	}
	return AnchorBlock
}

// Empty reports whether a points at nothing.
func (a Anchor) Empty() bool {
	return a.Block == "" && a.Quote == "" && a.Element == nil && a.Point == nil &&
		a.Region == nil && a.Canvas == nil && a.Kind() != AnchorBoard
}

// Check verifies the fields of the kind of a. Errors: an *InvalidError for a
// pixel outside its picture, a region with no area, a canvas position that has
// an element or a region, or more than 8 elements under a region.
func (a Anchor) Check() error {
	if a.Canvas != nil && (a.Element != nil || a.Region != nil) {
		return Invalid("anchor.canvas", "a canvas position has no element and no region")
	}
	switch {
	case a.Point != nil:
		n := a.Point.Natural
		if n.W <= 0 || n.H <= 0 || a.Point.X < 0 || a.Point.Y < 0 || a.Point.X >= n.W || a.Point.Y >= n.H {
			return Invalid("anchor.point", "the pixel is outside the picture")
		}
	case a.Region != nil:
		if a.Region.W <= 0 || a.Region.H <= 0 {
			return Invalid("anchor.region", "the region has no area")
		}
	}
	if len(a.Under) > 8 {
		return Invalid("anchor.under", "at most 8 elements")
	}
	return nil
}

// anchorBlock is one top-level element fence of a doc.
type anchorBlock struct {
	id         string
	start, end int
}

// Find returns the byte range of the anchor in src. A quote matches the text
// without Markdown marks, so a quote of the rendered text finds its source.
func (a Anchor) Find(src []byte) (start, end int, ok bool) {
	lo, hi := 0, len(src)
	if a.Block != "" {
		b, found := findAnchorBlock(src, a.Block)
		if !found {
			return 0, 0, false
		}
		if a.Quote == "" {
			return b.start, b.end, true
		}
		lo, hi = b.start, b.end
	}
	q := normalizeText(a.Quote)
	if q == "" {
		return 0, 0, false
	}
	plain, pos := projectText(src[lo:hi])
	prefix, suffix := normalizeText(a.Prefix), normalizeText(a.Suffix)
	best, bestScore := -1, -1
	for from := 0; ; {
		i := strings.Index(plain[from:], q)
		if i < 0 {
			break
		}
		i += from
		score := 0
		if prefix != "" && strings.HasSuffix(strings.TrimRight(plain[:i], " "), prefix) {
			score++
		}
		if suffix != "" && strings.HasPrefix(strings.TrimLeft(plain[i+len(q):], " "), suffix) {
			score++
		}
		if score > bestScore {
			best, bestScore = i, score
		}
		from = i + 1
	}
	if best < 0 {
		return 0, 0, false
	}
	return lo + pos[best], lo + pos[best+len(q)-1] + 1, true
}

// findAnchorBlock finds the top-level element fence with id. A fence inside
// a list or a quote is indented, so it does not count.
func findAnchorBlock(src []byte, id string) (anchorBlock, bool) {
	for _, b := range anchorBlocks(src) {
		if b.id == id {
			return b, true
		}
	}
	return anchorBlock{}, false
}

// anchorBlocks scans the top-level element fences of src: a fence whose info
// string starts with "t-", at column 0 to 3.
func anchorBlocks(src []byte) []anchorBlock {
	var out []anchorBlock
	for pos := 0; pos < len(src); {
		lineStart := pos
		lineEnd := len(src)
		if nl := bytes.IndexByte(src[pos:], '\n'); nl >= 0 {
			lineEnd = pos + nl
		}
		line := src[lineStart:lineEnd]
		mark, info, ok := fenceOpen(line)
		if !ok || !strings.HasPrefix(info, "t-") {
			pos = lineEnd + 1
			continue
		}
		fields := strings.Fields(info)
		id := ""
		for _, f := range fields[1:] {
			if v, found := strings.CutPrefix(f, "#"); found {
				id = v
				break
			}
		}
		body := lineEnd + 1
		end := len(src)
		for p := body; p < len(src); {
			le := len(src)
			if nl := bytes.IndexByte(src[p:], '\n'); nl >= 0 {
				le = p + nl
			}
			if fenceClose(src[p:le], mark) {
				end = le + 1
				if end > len(src) {
					end = len(src)
				}
				break
			}
			p = le + 1
		}
		out = append(out, anchorBlock{id: id, start: lineStart, end: end})
		pos = end
	}
	return out
}

// fenceOpen reads the opening fence of line. mark is the fence character.
func fenceOpen(line []byte) (mark byte, info string, ok bool) {
	t := bytes.TrimLeft(line, " ")
	if len(line)-len(t) > 3 || len(t) < 3 || (t[0] != '`' && t[0] != '~') {
		return 0, "", false
	}
	mark = t[0]
	n := 0
	for n < len(t) && t[n] == mark {
		n++
	}
	if n < 3 {
		return 0, "", false
	}
	return mark, strings.TrimSpace(string(t[n:])), true
}

// fenceClose reports whether line closes a fence of mark.
func fenceClose(line []byte, mark byte) bool {
	t := bytes.TrimLeft(line, " ")
	if len(line)-len(t) > 3 || len(t) < 3 || t[0] != mark {
		return false
	}
	return len(bytes.TrimSpace(bytes.TrimLeft(t, string(mark)))) == 0
}

// normalizeText strips Markdown marks from s and collapses its spaces.
func normalizeText(s string) string {
	plain, _ := projectText([]byte(s))
	return strings.TrimSpace(plain)
}

// projectText returns src without emphasis marks, code ticks, link syntax and
// repeated spaces. pos maps each byte of the result to its offset in src.
func projectText(src []byte) (string, []int) {
	var out []byte
	var pos []int
	space := false
	for i := 0; i < len(src); i++ {
		c := src[i]
		switch {
		case bytes.IndexByte([]byte("*_`~["), c) >= 0:
			continue
		case c == ']' && i+1 < len(src) && src[i+1] == '(':
			if j := bytes.IndexByte(src[i:], ')'); j >= 0 {
				i += j
			}
			continue
		case bytes.IndexByte([]byte(" \t\n\r"), c) >= 0:
			if !space {
				out, pos = append(out, ' '), append(pos, i)
			}
			space = true
			continue
		}
		out, pos = append(out, c), append(pos, i)
		space = false
	}
	return string(out), pos
}

// Dataset is one dataset of an artifact.
type Dataset struct {
	Name     string     `json:"name"`
	Version  int        `json:"version"`
	Rows     int64      `json:"rows"`
	Bytes    int64      `json:"bytes"`
	Files    int        `json:"files"`
	AsOf     *time.Time `json:"as_of"`
	Error    string     `json:"error,omitempty"`
	Source   string     `json:"source,omitempty"`
	Refresh  string     `json:"refresh,omitempty"`
	Writable bool       `json:"writable"`
}

// Asset is one uploaded file of a version.
type Asset struct {
	Path  string `json:"path"`
	Name  string `json:"name"`
	MIME  string `json:"mime"`
	Bytes int64  `json:"bytes"`
}

// BlockImage is the picture of one element block. The doc viewer makes it:
// PNG bytes (base64 in JSON), or SVG text.
type BlockImage struct {
	PNG []byte `json:"png,omitempty"`
	SVG string `json:"svg,omitempty"`
}

// Column is one column of a dataset schema.
type Column struct {
	Name string     `json:"name"`
	Type ColumnType `json:"type"`
}

// Schema lists the columns of a dataset in file order.
type Schema []Column

// IndexFile is one data file of an index. Path is relative to the dataset.
type IndexFile struct {
	Path   string         `json:"path"`
	SHA256 string         `json:"sha256"`
	Rows   int64          `json:"rows"`
	Bytes  int64          `json:"bytes"`
	Min    map[string]any `json:"min,omitempty"`
	Max    map[string]any `json:"max,omitempty"`
}

// DatasetIndex is the file _dataset.json of one data version. This is the
// twin of the trebi type: the same JSON, no behavior.
type DatasetIndex struct {
	V         int         `json:"v"`
	Version   int         `json:"version"`
	AsOf      time.Time   `json:"as_of"`
	Rows      int64       `json:"rows"`
	Schema    Schema      `json:"schema"`
	Partition []string    `json:"partition,omitempty"`
	Sort      []string    `json:"sort,omitempty"`
	Files     []IndexFile `json:"files"`
	Head      [][]any     `json:"head"`
}

// The wire types of the records of an app. See "App records" in contract/CONTRACT.md.

// RecordItem is one record. The times are RFC 3339 in UTC with milliseconds.
type RecordItem struct {
	ID        string                     `json:"id"`
	Type      string                     `json:"type"`
	Revision  int64                      `json:"revision"`
	CreatedAt string                     `json:"created_at"`
	UpdatedAt string                     `json:"updated_at"`
	Title     string                     `json:"title"`
	Fields    map[string]json.RawMessage `json:"fields"`
}

// RecordPage is one page of a list. Total is set when the query asks for the count.
type RecordPage struct {
	Items      []RecordItem `json:"items"`
	NextCursor string       `json:"next_cursor,omitempty"`
	Total      *int64       `json:"total,omitempty"`
}

// RecordWrite is the body of an add or a change. ID is for an add, IfRevision for a change.
type RecordWrite struct {
	Fields     map[string]json.RawMessage `json:"fields"`
	ID         string                     `json:"id,omitempty"`
	IfRevision *int64                     `json:"if_revision,omitempty"`
}

// RecordRemoved is the answer to a remove.
type RecordRemoved struct {
	ID      string `json:"id"`
	Removed bool   `json:"removed"`
}

// RecordTypes is the answer of the records root.
type RecordTypes struct {
	AppVersion int              `json:"app_version"`
	Types      []RecordTypeInfo `json:"types"`
}

// RecordTypeInfo is one record type.
type RecordTypeInfo struct {
	Name   string            `json:"name"`
	Label  string            `json:"label"`
	Title  string            `json:"title"`
	Sort   string            `json:"sort"`
	Count  int64             `json:"count"`
	Fields []RecordFieldInfo `json:"fields"`
}

// RecordFieldInfo is one field of a record type. Max is the rune limit of a text, or the
// highest number. MaxMB is the upload limit of an image or a file, and Accept the kinds of a file.
type RecordFieldInfo struct {
	Name     string   `json:"name"`
	Label    string   `json:"label"`
	Type     string   `json:"type"`
	Required bool     `json:"required"`
	Unit     string   `json:"unit,omitempty"`
	Currency string   `json:"currency,omitempty"`
	Options  []string `json:"options,omitempty"`
	To       string   `json:"to,omitempty"`
	OnRemove string   `json:"on_remove,omitempty"`
	Max      *float64 `json:"max,omitempty"`
	Min      *float64 `json:"min,omitempty"`
	Decimals *int     `json:"decimals,omitempty"`
	MaxMB    int      `json:"max_mb,omitempty"`
	Accept   []string `json:"accept,omitempty"`
}

// RecordAggregate is the answer of an aggregate query.
type RecordAggregate struct {
	Groups    []RecordGroup `json:"groups"`
	Truncated bool          `json:"truncated"`
}

// RecordGroup is one group: the values of the group fields, and the value of each measure.
type RecordGroup struct {
	Key    map[string]json.RawMessage `json:"key"`
	Values map[string]json.RawMessage `json:"values"`
}

// Types of a live frame.
const (
	LiveHello  = "hello"
	LiveChange = "change"
	LiveResync = "resync"
)

// Actions of a live change.
const (
	RecordActionAdded   = "added"
	RecordActionChanged = "changed"
	RecordActionRemoved = "removed"
)

// Close codes of the live socket.
const (
	CloseNewVersion = 1012 // a new version of the app, or a stop of Trebi
	CloseGone       = 1001 // the app is gone
	ClosePolicy     = 1008 // the viewer lost access
)

// LiveFrame is a frame of the live socket. AppVersion is for hello. Record, ID, Action, and
// Revision are for change.
type LiveFrame struct {
	V          string `json:"v"`
	Type       string `json:"type"`
	AppVersion int    `json:"app_version,omitempty"`
	Seq        int64  `json:"seq"`
	Record     string `json:"record,omitempty"`
	ID         string `json:"id,omitempty"`
	Action     string `json:"action,omitempty"`
	Revision   int64  `json:"revision,omitempty"`
}

// Arguments, results and frames of the chat methods.
type (
	// ChatOption is one AI program that a page can pick. Status is ready,
	// not_installed, login_required, not_configured or unsupported.
	ChatOption struct {
		Harness string   `json:"harness"`
		Label   string   `json:"label"`
		Status  string   `json:"status"`
		Models  []string `json:"models"`
		Efforts []string `json:"efforts"`
	}
	ChatChoice struct {
		Harness string `json:"harness"`
		Model   string `json:"model,omitempty"`
		Effort  string `json:"effort,omitempty"`
	}
	// ChatOptionsResult has Fixed when an agent sets the choice. Tools is
	// none, read or change.
	ChatOptionsResult struct {
		Options []ChatOption `json:"options"`
		Default *ChatChoice  `json:"default,omitempty"`
		Fixed   bool         `json:"fixed,omitempty"`
		Tools   string       `json:"tools"`
	}
	ChatOpenArgs struct {
		Thread  string `json:"thread,omitempty"`
		Harness string `json:"harness,omitempty"`
		Model   string `json:"model,omitempty"`
		Effort  string `json:"effort,omitempty"`
		Title   string `json:"title,omitempty"`
	}
	ChatThread struct {
		Thread    string `json:"thread"`
		Title     string `json:"title"`
		Harness   string `json:"harness"`
		Model     string `json:"model,omitempty"`
		Effort    string `json:"effort,omitempty"`
		Status    string `json:"status"`
		UpdatedAt string `json:"updated_at"`
	}
	ChatThreadsResult struct {
		Threads []ChatThread `json:"threads"`
	}
	// ChatSendArgs has a Text of 1 byte to 16 KiB and a Data of at most 64 KiB.
	ChatSendArgs struct {
		Thread         string          `json:"thread"`
		Text           string          `json:"text"`
		Data           json.RawMessage `json:"data,omitempty"`
		IdempotencyKey string          `json:"idempotency_key,omitempty"`
	}
	// ChatSendResult has the Delivery prompted, steered or held, or "" for a
	// repeated key.
	ChatSendResult struct {
		Turn     int    `json:"turn"`
		Delivery string `json:"delivery"`
	}
	// ChatThreadArgs is the args of chat.interrupt and chat.close.
	ChatThreadArgs struct {
		Thread string `json:"thread"`
	}
	// ChatAnswerArgs has the Decision allow_once or deny.
	ChatAnswerArgs struct {
		Thread       string `json:"thread"`
		PermissionID string `json:"permission_id"`
		Decision     string `json:"decision"`
	}
	// PageAction is a change of what the open page shows. Name matches
	// ^[a-z][a-z0-9_]{0,31}$, and Input is a JSON Schema of at most 8 KiB.
	PageAction struct {
		Name        string          `json:"name"`
		Title       string          `json:"title"`
		Description string          `json:"description,omitempty"`
		Input       json.RawMessage `json:"input,omitempty"`
	}
	// ChatAttachArgs has at most 32 actions. View is the view that the person sees.
	ChatAttachArgs struct {
		Thread  string       `json:"thread"`
		Actions []PageAction `json:"actions"`
		View    string       `json:"view,omitempty"`
	}
	ChatAttachResult struct {
		AttachID string `json:"attach_id"`
	}
	// PageCall is one call of a page action.
	PageCall struct {
		CallID   string          `json:"call_id"`
		AttachID string          `json:"attach_id"`
		Name     string          `json:"name"`
		Input    json.RawMessage `json:"input,omitempty"`
	}
	// ChatPageResultArgs has an Output of at most 16 KiB. Undo says that the
	// page can undo the action.
	ChatPageResultArgs struct {
		Thread string          `json:"thread"`
		CallID string          `json:"call_id"`
		OK     bool            `json:"ok"`
		Output json.RawMessage `json:"output,omitempty"`
		Error  string          `json:"error,omitempty"`
		Undo   bool            `json:"undo,omitempty"`
	}
	// ChatHistoryArgs has a Limit of 1 to 500. The default is 200.
	ChatHistoryArgs struct {
		Thread string `json:"thread"`
		After  int64  `json:"after,omitempty"`
		Limit  int    `json:"limit,omitempty"`
	}
	ChatHistoryResult struct {
		Frames []ChatFrame `json:"frames"`
		Next   int64       `json:"next"`
	}
	// ChatFrame is one event of a thread. A frame with the Seq 0 is live only:
	// the history does not keep it.
	ChatFrame struct {
		Seq        int64           `json:"seq"`
		Type       string          `json:"type"`
		Turn       int             `json:"turn,omitempty"`
		At         string          `json:"at,omitempty"`
		Text       string          `json:"text,omitempty"`
		Delta      bool            `json:"delta,omitempty"`
		Tool       *ChatTool       `json:"tool,omitempty"`
		Permission *ChatPermission `json:"permission,omitempty"`
		Answer     *ChatAnswered   `json:"answer,omitempty"`
		Usage      *ChatUsage      `json:"usage,omitempty"`
		Result     *ChatResult     `json:"result,omitempty"`
		Error      *ChatErrorInfo  `json:"error,omitempty"`
		Status     string          `json:"status,omitempty"`
		PageCall   *PageCall       `json:"page_call,omitempty"`
	}
	// ChatTool is a tool row. Label is the plain title of the operation. Kind
	// is record, api, tool or page. Effect is read, write, destructive or view.
	ChatTool struct {
		ID     string          `json:"id"`
		Name   string          `json:"name"`
		Label  string          `json:"label,omitempty"`
		Status string          `json:"status"`
		Kind   string          `json:"kind,omitempty"`
		Effect string          `json:"effect,omitempty"`
		Input  json.RawMessage `json:"input,omitempty"`
		Output string          `json:"output,omitempty"`
	}
	ChatPermission struct {
		ID       string   `json:"id"`
		Tool     string   `json:"tool"`
		Label    string   `json:"label,omitempty"`
		Question string   `json:"question"`
		Options  []string `json:"options"`
	}
	// ChatAnswered is the answer to a ChatPermission.
	ChatAnswered struct {
		PermissionID string `json:"permission_id"`
		Decision     string `json:"decision"`
		By           string `json:"by"`
	}
	ChatUsage struct {
		Input  int64  `json:"input"`
		Output int64  `json:"output"`
		Model  string `json:"model,omitempty"`
	}
	ChatResult struct {
		Subtype string `json:"subtype"`
		IsError bool   `json:"is_error"`
	}
	ChatErrorInfo struct {
		Code    string `json:"code"`
		Message string `json:"message"`
	}
)
