package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/tiecont/stack-atlas/examples/otel-sre-worker/internal/telemetry"
)

type job struct {
	ID          string
	TenantID    string
	Traceparent string
	SimulateErr bool
}

func processJob(ctx context.Context, provider *telemetry.Provider, j job) {
	jobCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()

	tracedCtx, span := provider.StartSpan(jobCtx, "worker.reconcile_invoice", j.Traceparent)
	span.SetAttribute("job.id", j.ID)
	span.SetAttribute("tenant.id", j.TenantID)

	start := time.Now()
	log := provider.LoggerWithTrace(tracedCtx)

	var err error
	select {
	case <-time.After(35 * time.Millisecond):
		if j.SimulateErr {
			err = fmt.Errorf("upstream ledger returned 503 for job %s", j.ID)
		}
	case <-tracedCtx.Done():
		err = tracedCtx.Err()
	}

	duration := time.Since(start)
	provider.ObserveJob(duration, err)
	span.End(err)

	if err != nil {
		log.Error("job failed", "job_id", j.ID, "duration_ms", duration.Milliseconds(), "error", err)
		return
	}
	log.Info("job completed", "job_id", j.ID, "duration_ms", duration.Milliseconds())
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	serviceName := os.Getenv("OTEL_SERVICE_NAME")
	if serviceName == "" {
		serviceName = "otel-sre-worker"
	}
	otlpEndpoint := os.Getenv("OTEL_EXPORTER_OTLP_ENDPOINT")

	concurrency := 4
	if raw := os.Getenv("WORKER_CONCURRENCY"); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 && n <= 64 {
			concurrency = n
		}
	}

	provider := telemetry.NewProvider(serviceName, otlpEndpoint, logger)
	var ready atomic.Bool
	ready.Store(true)

	addr := os.Getenv("ADMIN_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18104"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/metrics", provider.MetricsHandler)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("/readyz", func(w http.ResponseWriter, _ *http.Request) {
		if !ready.Load() {
			http.Error(w, "draining", http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte("ready\n"))
	})

	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("admin server exited", "error", err)
		}
	}()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	sem := make(chan struct{}, concurrency)
	var wg sync.WaitGroup
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()

	logger.Info("starting otel-sre-worker", "service", serviceName, "admin_addr", addr, "concurrency", concurrency)

	seq := 0
loop:
	for {
		select {
		case <-ctx.Done():
			break loop
		case <-ticker.C:
			seq++
			j := job{
				ID:          fmt.Sprintf("job-%05d", seq),
				TenantID:    fmt.Sprintf("org-%02d", (seq%4)+1),
				Traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
				SimulateErr: seq%20 == 0,
			}
			select {
			case sem <- struct{}{}:
				wg.Add(1)
				go func(work job) {
					defer wg.Done()
					defer func() { <-sem }()
					processJob(ctx, provider, work)
				}(j)
			case <-ctx.Done():
				break loop
			}
		}
	}

	// Drain in-flight work and flush final OTLP span batch cleanly.
	ready.Store(false)
	logger.Info("shutdown signal received; draining worker pool")
	wg.Wait()

	flushCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = provider.Shutdown(flushCtx)
	_ = srv.Shutdown(flushCtx)
}
