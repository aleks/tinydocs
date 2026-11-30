package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/aleks/tinydocs/internal/httpapi"
	"github.com/aleks/tinydocs/internal/store"
)

//go:embed all:web/dist
var frontend embed.FS

var version = "dev"

func main() {
	if err := run(); err != nil {
		log.Print(err)
		os.Exit(1)
	}
}

func run() error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	addr := flag.String("addr", "127.0.0.1:8081", "HTTP listen address (no authentication; keep local)")
	dbPath := flag.String("db", filepath.Join(home, ".tinydocs", "tinydocs.db"), "SQLite database path")
	showVersion := flag.Bool("version", false, "print version and exit")
	flag.Parse()
	if *showVersion {
		fmt.Println("TinyDocs " + version)
		return nil
	}
	if err = os.MkdirAll(filepath.Dir(*dbPath), 0700); err != nil {
		return err
	}
	s, err := store.Open(*dbPath)
	if err != nil {
		return err
	}
	defer func() { _ = s.Close() }()
	assets, err := fs.Sub(frontend, "web/dist")
	if err != nil {
		return err
	}
	server := &http.Server{Addr: *addr, Handler: httpapi.New(s, assets), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	done := make(chan error, 1)
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		return err
	}
	go func() { log.Printf("TinyDocs → http://%s", listener.Addr()); done <- server.Serve(listener) }()
	select {
	case err = <-done:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return server.Shutdown(shutdown)
	}
}
