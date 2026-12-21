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
)

// ErrorCodes lists every error code of the protocol.
func ErrorCodes() []string {
	return []string{
		CodeNotDeclared, CodePendingAccess, CodeNotAllowed, CodeDenied, CodeConfirmNeeded,
		CodeOperationOff, CodeRateLimited, CodeHeld, CodeRefused, CodeInvalid,
		CodeOperationError, CodeUnavailable, CodeUnauthorized, CodeTooLarge, CodeConflict,
		CodeRevoked, CodeNotPicked,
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
	}
	CommentsListResult struct {
		Comments []Comment `json:"comments"`
	}
	CommentsAddArgs struct {
		Anchor   Anchor `json:"anchor"`
		Text     string `json:"text"`
		ParentID string `json:"parent_id,omitempty"`
		Send     bool   `json:"send,omitempty"`
	}
	// UserGetResult is who looks at the page. Role is owner, and viewer on a
	// share or for a person of the private network who opens a page of an app.
	UserGetResult struct {
		Name string `json:"name"`
		Role string `json:"role"`
	}
)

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
// of the agent names. Orphaned means that the anchor is not in the version
// that the reader looks at.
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
	ConversationID string       `json:"conversation_id,omitempty"`
	Revision       int64        `json:"revision"`
	CreatedAt      time.Time    `json:"created_at"`
	UpdatedAt      time.Time    `json:"updated_at"`
}

// Batch is one submit of the pending comments of a version. Comments lists
// the ids of the comments. Note is the text that goes with them.
type Batch struct {
	ID         string    `json:"id"`
	ArtifactID string    `json:"artifact_id"`
	Version    int       `json:"version"`
	Note       string    `json:"note"`
	Comments   []string  `json:"comments"`
	Author     string    `json:"author"`
	CreatedAt  time.Time `json:"created_at"`
}

// CommentNewArgs is the body of the POST that adds a comment to the comments
// route of the host. ParentID makes a reply.
type CommentNewArgs struct {
	Version  int    `json:"version"`
	Anchor   Anchor `json:"anchor"`
	Text     string `json:"text"`
	ParentID string `json:"parent_id,omitempty"`
}

// CommentEditArgs is the body of the POST that changes the text of a pending
// comment.
type CommentEditArgs struct {
	Text string `json:"text"`
}

// CommentSubmitArgs is the body of the POST that sends the pending comments of
// a version as one batch.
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

// AnchorKind is the kind of place that an anchor points at.
type AnchorKind string

const (
	AnchorText    AnchorKind = "text"
	AnchorBlock   AnchorKind = "block"
	AnchorElement AnchorKind = "element"
)

// Box is a rectangle in pixels of the document of a page, or of a board of a
// canvas.
type Box struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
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
// is the board of a canvas.
type Anchor struct {
	Block   string         `json:"block,omitempty"`
	Quote   string         `json:"quote,omitempty"`
	Prefix  string         `json:"prefix,omitempty"`
	Suffix  string         `json:"suffix,omitempty"`
	Board   string         `json:"board,omitempty"`
	Element *ElementAnchor `json:"element,omitempty"`
}

// Kind gives the kind of the place that a points at: a quote is text, then an
// element, else a block.
func (a Anchor) Kind() AnchorKind {
	switch {
	case a.Quote != "":
		return AnchorText
	case a.Element != nil:
		return AnchorElement
	}
	return AnchorBlock
}

// Empty reports whether a points at nothing.
func (a Anchor) Empty() bool { return a.Block == "" && a.Quote == "" && a.Element == nil }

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
