// Package buildinfo reports release overrides or Go's module and VCS metadata.
package buildinfo

import (
	"runtime/debug"
	"strings"
)

// Version and Revision are optional go build -ldflags -X overrides.
var Version, Revision string

type Info struct {
	Version  string `json:"version"`
	Revision string `json:"revision"`
	Modified bool   `json:"modified"`
}

func Current() Info { b, _ := debug.ReadBuildInfo(); return resolve(Version, Revision, b) }

func resolve(version, revision string, b *debug.BuildInfo) Info {
	i := Info{Version: version, Revision: revision}
	if b != nil {
		source := false
		for _, s := range b.Settings {
			switch s.Key {
			case "vcs":
				source = true
			case "vcs.revision":
				source = true
				if i.Revision == "" {
					i.Revision = s.Value
				}
			case "vcs.modified":
				i.Modified = s.Value == "true"
			}
		}
		if i.Version == "" && !source && b.Main.Version != "(devel)" {
			i.Version = b.Main.Version
		}
	}
	if i.Version == "" {
		i.Version = "dev"
	}
	return i
}

func (i Info) String() string {
	text := "tinydocs " + i.Version
	details := []string{}
	if i.Revision != "" {
		details = append(details, "revision "+i.Revision)
	}
	if i.Modified {
		details = append(details, "modified")
	}
	if len(details) > 0 {
		text += " (" + strings.Join(details, ", ") + ")"
	}
	return text
}
