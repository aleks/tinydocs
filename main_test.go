package main

import (
	"bytes"
	"context"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestVersionDoesNotOpenDatabase(t *testing.T) {
	home := filepath.Join(t.TempDir(), "missing")
	t.Setenv("HOME", home)
	var out bytes.Buffer
	if e := runCLI(context.Background(), []string{"-version", "-db", filepath.Join(home, "should-not-exist.db")}, &out); e != nil {
		t.Fatal(e)
	}
	if !strings.HasPrefix(out.String(), "tinydocs ") {
		t.Fatal(out.String())
	}
	if _, e := os.Stat(home); !os.IsNotExist(e) {
		t.Fatal("version accessed database/home")
	}
}

func TestHTTPShutdownAndBindFailure(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- serveHTTP(ctx, http.NotFoundHandler(), "127.0.0.1:0") }()
	cancel()
	select {
	case e := <-done:
		if e != nil {
			t.Fatal(e)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("shutdown did not finish")
	}
	l, e := net.Listen("tcp", "127.0.0.1:0")
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = l.Close() }()
	if e = serveHTTP(context.Background(), http.NotFoundHandler(), l.Addr().String()); e == nil {
		t.Fatal("bind unexpectedly succeeded")
	}
}

func TestStdioHelper(t *testing.T) {
	if os.Getenv("TINYDOCS_STDIO_HELPER") != "1" {
		return
	}
	if e := runCLI(context.Background(), []string{"-mcp-stdio", "-db", os.Getenv("TINYDOCS_TEST_DB")}, os.Stdout); e != nil {
		os.Exit(1)
	}
	os.Exit(0)
}

func TestMCPStdioProtocol(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestStdioHelper$")
	cmd.Env = append(os.Environ(), "TINYDOCS_STDIO_HELPER=1", "TINYDOCS_TEST_DB="+filepath.Join(t.TempDir(), "stdio.db"))
	client := mcp.NewClient(&mcp.Implementation{Name: "stdio-test", Version: "1"}, nil)
	s, e := client.Connect(ctx, &mcp.CommandTransport{Command: cmd, TerminateDuration: time.Second}, nil)
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = s.Close() }()
	tools, e := s.ListTools(ctx, nil)
	if e != nil || len(tools.Tools) != 12 {
		t.Fatal("stdio tool catalog", tools, e)
	}
	r, e := s.CallTool(ctx, &mcp.CallToolParams{Name: "get_workspace", Arguments: map[string]any{}})
	if e != nil || r.IsError {
		t.Fatal("stdio workspace", r, e)
	}
}
