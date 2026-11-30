package buildinfo

import (
	"runtime/debug"
	"testing"
)

func TestBuildIdentity(t *testing.T) {
	for _, tc := range []struct {
		version, revision string
		build             *debug.BuildInfo
		want              string
	}{
		{want: "tinydocs dev"},
		{build: &debug.BuildInfo{Main: debug.Module{Version: "v1.2.3"}}, want: "tinydocs v1.2.3"},
		{build: &debug.BuildInfo{Settings: []debug.BuildSetting{{Key: "vcs.revision", Value: "abc"}, {Key: "vcs.modified", Value: "true"}}}, want: "tinydocs dev (revision abc, modified)"},
		{version: "v2.0.0", revision: "release", want: "tinydocs v2.0.0 (revision release)"},
	} {
		if got := resolve(tc.version, tc.revision, tc.build).String(); got != tc.want {
			t.Errorf("got %q want %q", got, tc.want)
		}
	}
}
