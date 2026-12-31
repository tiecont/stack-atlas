package main

import (
	"fmt"
	"log"
	"net/http"
	_ "net/http/pprof"
	"runtime"
	"time"
)

// leakyFetchHandler intentionally reproduces two classic production goroutine leaks:
//  1. Unbuffered channel send whose receiver returns early on timeout.
//  2. Unstopped time.Tick created inside a request handler.
func leakyFetchHandler(w http.ResponseWriter, r *http.Request) {
	delay, err := time.ParseDuration(r.URL.Query().Get("delay"))
	if err != nil || delay <= 0 {
		delay = 150 * time.Millisecond
	}

	// Bug #1: unbuffered channel — if request context cancels first, the sender leaks forever.
	ch := make(chan string)
	go func() {
		// Bug #2: time.Tick allocates a ticker that can never be stopped or GC'd.
		tick := time.Tick(delay)
		<-tick
		ch <- fmt.Sprintf("upstream-ok delay=%s", delay)
	}()

	select {
	case res := <-ch:
		w.WriteHeader(http.StatusOK)
		_, _ = fmt.Fprintln(w, res)
	case <-r.Context().Done():
		http.Error(w, "client timed out", http.StatusGatewayTimeout)
	}
}

func main() {
	http.HandleFunc("/fetch", leakyFetchHandler)
	http.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprintf(w, "ok goroutines=%d\n", runtime.NumGoroutine())
	})

	addr := "127.0.0.1:18091"
	log.Printf("leaky pprof lab server listening on http://%s (pprof at /debug/pprof/)", addr)
	if err := http.ListenAndServe(addr, nil); err != nil {
		log.Fatal(err)
	}
}
