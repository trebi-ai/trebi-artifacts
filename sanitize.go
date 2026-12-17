package artifacts

import "github.com/microcosm-cc/bluemonday"

// sanitizeHTML strips scripts, forms, and event handlers from untrusted doc
// HTML. It keeps layout, links, images, and simple inline styles. It is the
// policy of Trebi's email.SanitizeHTML (internal/email/render.go).
func sanitizeHTML(in string) string {
	p := bluemonday.UGCPolicy()
	p.AllowStyles("color", "background-color", "font-size", "font-weight", "font-style",
		"font-family", "text-align", "text-decoration", "line-height", "margin", "padding",
		"border", "width", "max-width", "height").Globally()
	p.AllowAttrs("align", "valign", "bgcolor", "width", "height").Globally()
	p.AddTargetBlankToFullyQualifiedLinks(true)
	return p.Sanitize(in)
}
