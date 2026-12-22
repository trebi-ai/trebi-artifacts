// Package contract embeds the fixtures of trebi-artifact/1.
package contract

import (
	"embed"
	"io/fs"
)

//go:embed *.json CONTRACT.md all:check all:dataset all:manifest all:host-icons all:anchor all:records all:app-design all:chat
var files embed.FS

// FS gives the fixture tree: one JSON file for each frame, CONTRACT.md, the
// dataset fixture, and the cases of Check and of the match of an anchor.
func FS() fs.FS { return files }
