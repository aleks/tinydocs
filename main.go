package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/aleks/tinydocs/internal/buildinfo"
	"github.com/aleks/tinydocs/internal/httpapi"
	"github.com/aleks/tinydocs/internal/mcpserver"
	"github.com/aleks/tinydocs/internal/store"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

//go:embed all:web/dist
var frontend embed.FS

func main() {
	if err := run(); err != nil {
		log.Print(err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return runCLI(ctx, os.Args[1:], os.Stdout)
}

func runCLI(ctx context.Context, args []string, stdout io.Writer) error {
	flags := flag.NewFlagSet("tinydocs", flag.ContinueOnError)
	addr := flags.String("addr", "127.0.0.1:8081", "HTTP listen address (no authentication; keep local)")
	dbPath := flags.String("db", "", "SQLite database path (default ~/.tinydocs/tinydocs.db)")
	stdio := flags.Bool("mcp-stdio", false, "run only the MCP stdio server, without HTTP")
	showVersion := flags.Bool("version", false, "print version and revision without opening a database")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if flags.NArg() != 0 {
		return fmt.Errorf("unexpected positional arguments")
	}
	if *showVersion {
		_, err := fmt.Fprintln(stdout, buildinfo.Current().String())
		return err
	}
	if *dbPath == "" || strings.HasPrefix(*dbPath, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return err
		}
		if *dbPath == "" {
			*dbPath = filepath.Join(home, ".tinydocs", "tinydocs.db")
		} else {
			*dbPath = filepath.Join(home, (*dbPath)[2:])
		}
	}
	if err := os.MkdirAll(filepath.Dir(*dbPath), 0700); err != nil {
		return err
	}
	s, err := store.Open(*dbPath)
	if err != nil {
		return err
	}
	defer func() { _ = s.Close() }()
	if *stdio {
		return mcpserver.New(s).Run(ctx, &mcp.StdioTransport{})
	}
	assets, err := fs.Sub(frontend, "web/dist")
	if err != nil {
		return err
	}
	return serveHTTP(ctx, httpapi.New(s, assets), *addr)
}

func serveHTTP(ctx context.Context, handler http.Handler, addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return err
	}
	local := host == "localhost" || net.ParseIP(host).IsLoopback()
	if !local {
		log.Print("Warning: TinyDocs has no authentication; do not expose it to an untrusted network")
	}
	server := &http.Server{Addr: addr, Handler: httpapi.GuardHost(handler, local), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, IdleTimeout: 60 * time.Second, BaseContext: func(net.Listener) context.Context { return ctx }}
	defer func() { _ = server.Close() }()
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() {
		log.Printf("TinyDocs → http://%s (MCP: /mcp)", listener.Addr())
		done <- server.Serve(listener)
	}()
	select {
	case err := <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}
