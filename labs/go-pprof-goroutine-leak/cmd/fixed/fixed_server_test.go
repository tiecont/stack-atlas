package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"runtime"
	"testing"
	"time"
)

func TestFixedFetchHandlerNoGoroutineLeakOnClientCancel(t *testing.T) {
	srv := httptest.NewServer(newFixedHandler())
	defer srv.Close()

	client := srv.Client()
	// Warm up runtime and capture baseline goroutine count.
	runtime.GC()
	time.Sleep(20 * time.Millisecond)
	baseline := runtime.NumGoroutine()

	const cancelledRequests = 120
	for range cancelledRequests {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Millisecond)
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/fetch?delay=500ms", nil)
		if err != nil {
			cancel()
			t.Fatalf("build request: %v", err)
		}
		resp, err := client.Do(req)
		if err == nil {
			_ = resp.Body.Close()
		}
		cancel()
	}

	// Allow cancelled handlers and HTTP transport goroutines to unwind.
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		runtime.GC()
		if runtime.NumGoroutine() <= baseline+4 {
			return
		}
		time.Sleep(25 * time.Millisecond)
	}

	after := runtime.NumGoroutine()
	t.Fatalf("possible goroutine leak detected: baseline=%d after=%d (delta=%d)", baseline, after, after-baseline)
}

func TestFixedFetchHandlerCompletesWithinDeadline(t *testing.T) {
	srv := httptest.NewServer(newFixedHandler())
	defer srv.Close()

	resp, err := srv.Client().Get(srv.URL + "/fetch?delay=10ms")
	if err != nil {
		t.Fatalf("request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", resp.StatusCode)
	}
}
