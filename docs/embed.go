// Package docs embeds the API contract and agent reference shipped with the binary.
package docs

import _ "embed"

//go:embed openapi.json
var OpenAPI []byte

//go:embed reference.md
var Reference string
