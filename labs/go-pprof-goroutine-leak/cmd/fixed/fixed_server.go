package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/http/pprof"
	"os"
	"os/signal"
	"runtime"
	"syscall"
	"time"
)

type fetchResult struct {
	body string
	err  error
}

func newFixedHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/fetch", fixedFetchHandler)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprintf(w, "ok goroutines=%d\n", runtime.NumGoroutine())
	})
	mux.HandleFunc("/debug/pprof/", pprof.Index)
	mux.HandleFunc("/debug/pprof/cmdline", pprof.Cmdline)
	mux.HandleFunc("/debug/pprof/profile", pprof.Profile)
	mux.HandleFunc("/debug/pprof/symbol", pprof.Symbol)
	mux.HandleFunc("/debug/pprof/trace", pprof.Trace)
	return mux
}

func fixedFetchHandler(w http.ResponseWriter, r *http.Request) {
	delay, err := time.ParseDuration(r.URL.Query().Get("delay"))
	if err != nil || delay <= 0 {
		delay = 150 * time.Millisecond
	}
	if delay > 5*time.Second {
		delay = 5 * time.Second
	}

	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	// Fix #1: capacity-1 buffered channel ensures sender never blocks even if receiver exits.
	ch := make(chan fetchResult, 1)
	go func() {
		// Fix #2: explicit NewTicker + defer Stop() guarantees timer cleanup.
		ticker := time.NewTicker(delay)
		defer ticker.Stop()

		select {
		case <-ticker.C:
			select {
			case ch <- fetchResult{body: fmt.Sprintf("upstream-ok delay=%s", delay)}:
			case <-ctx.Done():
			}
		case <-ctx.Done():
			// Abort immediately on client disconnect or deadline expiry.
			return
		}
	}()

	select {
	case res := <-ch:
		if res.err != nil {
			http.Error(w, res.err.Error(), http.StatusBadGateway)
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = fmt.Fprintln(w, res.body)
	case <-ctx.Done():
		http.Error(w, "request cancelled or timed out", http.StatusGatewayTimeout)
	}
}

func main() {
	addr := os.Getenv("LISTEN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18092"
	}

	srv := &http.Server{
		Addr:              addr,
		Handler:           newFixedHandler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()

	log.Printf("fixed pprof lab server listening on http://%s", addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}
