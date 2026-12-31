package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/tiecont/stack-atlas/examples/pg-redis-singleflight-service/internal/cache"
)

type memoryCacheStore struct {
	mu      sync.RWMutex
	entries map[string]cache.Entry
}

func newMemoryCacheStore() *memoryCacheStore {
	return &memoryCacheStore{entries: make(map[string]cache.Entry)}
}

func (m *memoryCacheStore) Get(_ context.Context, key string) (cache.Entry, bool, error) {
	m.mu.RLock()
	e, ok := m.entries[key]
	m.mu.RUnlock()
	if !ok {
		return cache.Entry{}, false, nil
	}
	return e, true, nil
}

func (m *memoryCacheStore) Set(_ context.Context, key string, entry cache.Entry, _ time.Duration) error {
	m.mu.Lock()
	m.entries[key] = entry
	m.mu.Unlock()
	return nil
}

func (m *memoryCacheStore) Delete(_ context.Context, key string) error {
	m.mu.Lock()
	delete(m.entries, key)
	m.mu.Unlock()
	return nil
}

type simulatedPostgresRepo struct {
	latency time.Duration
	catalog map[string]cache.Product
}

func newSimulatedPostgresRepo(latency time.Duration) *simulatedPostgresRepo {
	now := time.Now().UTC().Format(time.RFC3339)
	return &simulatedPostgresRepo{
		latency: latency,
		catalog: map[string]cache.Product{
			"atlas-pro":        {SKU: "atlas-pro", Name: "Stack Atlas Pro Annual", PriceCents: 29900, UpdatedAt: now},
			"atlas-enterprise": {SKU: "atlas-enterprise", Name: "Stack Atlas Enterprise Seat", PriceCents: 99000, UpdatedAt: now},
		},
	}
}

func (r *simulatedPostgresRepo) FindBySKU(ctx context.Context, sku string) (cache.Product, error) {
	select {
	case <-time.After(r.latency):
	case <-ctx.Done():
		return cache.Product{}, ctx.Err()
	}
	prod, ok := r.catalog[sku]
	if !ok {
		return cache.Product{}, cache.ErrNotFound
	}
	return prod, nil
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	dbLatency := 35 * time.Millisecond
	if raw := os.Getenv("SIMULATED_DB_LATENCY"); raw != "" {
		if d, err := time.ParseDuration(raw); err == nil && d >= 0 {
			dbLatency = d
		}
	}

	repo := cache.NewSingleflightRepo(
		newMemoryCacheStore(),
		newSimulatedPostgresRepo(dbLatency),
		cache.Config{
			PositiveTTL: 60 * time.Second,
			NegativeTTL: 15 * time.Second,
			LoadTimeout: 3 * time.Second,
			XFetchBeta:  1.0,
		},
	)

	mux := http.NewServeMux()
	mux.HandleFunc("/v1/products/", func(w http.ResponseWriter, r *http.Request) {
		sku := strings.TrimPrefix(r.URL.Path, "/v1/products/")
		if sku == "" || strings.Contains(sku, "/") {
			http.Error(w, "invalid sku", http.StatusBadRequest)
			return
		}
		if r.Method == http.MethodDelete {
			_ = repo.Invalidate(r.Context(), sku)
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		product, err := repo.GetProduct(r.Context(), sku)
		if errors.Is(err, cache.ErrNotFound) {
			http.Error(w, "product not found", http.StatusNotFound)
			return
		}
		if err != nil {
			http.Error(w, "upstream read failed", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(product)
	})
	mux.HandleFunc("/v1/cache/stats", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(repo.Stats())
	})
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("/readyz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ready\n"))
	})

	addr := os.Getenv("API_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18103"
	}

	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()

	logger.Info("starting pg-redis-singleflight service", "addr", addr, "db_latency", dbLatency.String())
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		logger.Error("service exited with error", "error", err)
		os.Exit(1)
	}
}
