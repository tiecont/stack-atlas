package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"syscall"
	"time"

	"github.com/tiecont/stack-atlas/examples/go-outbox-kafka-relay/internal/outbox"
)

// memoryStore provides a zero-dependency local harness demonstrating lease claim & publish flow.
// In production, wire outbox.NewSQLStore(db) against PostgreSQL using schema.sql.
type memoryStore struct {
	mu      sync.Mutex
	records map[string]*memRecord
}

type memRecord struct {
	evt         outbox.Event
	status      string
	availableAt time.Time
	leasedUntil time.Time
	leasedBy    string
	lastError   string
}

func newSeededMemoryStore() *memoryStore {
	now := time.Now()
	s := &memoryStore{records: make(map[string]*memRecord)}
	for i := 1; i <= 3; i++ {
		id := fmt.Sprintf("evt-order-%03d", i)
		s.records[id] = &memRecord{
			evt: outbox.Event{
				ID:             id,
				Topic:          "orders.events.v1",
				PartitionKey:   fmt.Sprintf("order-%03d", i),
				EventType:      "OrderConfirmed",
				IdempotencyKey: fmt.Sprintf("idem-order-confirmed-%03d", i),
				Payload:        json.RawMessage(fmt.Sprintf(`{"order_id":"order-%03d","total_cents":%d}`, i, i*2500)),
				CreatedAt:      now,
			},
			status:      "PENDING",
			availableAt: now,
		}
	}
	return s
}

func (m *memoryStore) ClaimBatch(_ context.Context, workerID string, batchSize int, leaseTTL time.Duration) ([]outbox.Event, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	var batch []outbox.Event
	for _, rec := range m.records {
		if len(batch) >= batchSize {
			break
		}
		if rec.status != "PENDING" || rec.availableAt.After(now) {
			continue
		}
		if !rec.leasedUntil.IsZero() && rec.leasedUntil.After(now) {
			continue
		}
		rec.leasedBy = workerID
		rec.leasedUntil = now.Add(leaseTTL)
		batch = append(batch, rec.evt)
	}
	return batch, nil
}

func (m *memoryStore) MarkPublished(_ context.Context, id string, workerID string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if rec, ok := m.records[id]; ok && rec.leasedBy == workerID {
		rec.status = "PUBLISHED"
		rec.leasedBy = ""
		rec.leasedUntil = time.Time{}
	}
	return nil
}

func (m *memoryStore) ScheduleRetry(_ context.Context, id string, workerID string, nextAttemptAt time.Time, errMsg string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if rec, ok := m.records[id]; ok && rec.leasedBy == workerID {
		rec.evt.AttemptCount++
		rec.availableAt = nextAttemptAt
		rec.leasedBy = ""
		rec.leasedUntil = time.Time{}
		rec.lastError = errMsg
	}
	return nil
}

func (m *memoryStore) MarkDeadLetter(_ context.Context, id string, workerID string, errMsg string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if rec, ok := m.records[id]; ok && rec.leasedBy == workerID {
		rec.status = "DEAD_LETTER"
		rec.evt.AttemptCount++
		rec.leasedBy = ""
		rec.leasedUntil = time.Time{}
		rec.lastError = errMsg
	}
	return nil
}

type stdoutKafkaPublisher struct {
	logger *slog.Logger
}

func (p *stdoutKafkaPublisher) Publish(_ context.Context, evt outbox.Event) error {
	p.logger.Info("published outbox event to broker",
		"topic", evt.Topic,
		"partition_key", evt.PartitionKey,
		"event_type", evt.EventType,
		"idempotency_key", evt.IdempotencyKey,
	)
	return nil
}

func envDuration(key string, fallback time.Duration) time.Duration {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback
	}
	parsed, err := time.ParseDuration(raw)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

func envInt(key string, fallback int) int {
	raw := os.Getenv(key)
	if raw == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	hostname, _ := os.Hostname()
	if hostname == "" {
		hostname = "relay-local"
	}

	cfg := outbox.Config{
		WorkerID:     hostname,
		BatchSize:    envInt("RELAY_BATCH_SIZE", 50),
		PollInterval: envDuration("RELAY_POLL_INTERVAL", 250*time.Millisecond),
		LeaseTTL:     envDuration("RELAY_LEASE_TTL", 30*time.Second),
		MaxAttempts:  envInt("RELAY_MAX_ATTEMPTS", 6),
	}

	store := newSeededMemoryStore()
	publisher := &stdoutKafkaPublisher{logger: logger}
	relay := outbox.NewRelay(store, publisher, cfg, logger)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	addr := os.Getenv("RELAY_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18101"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok\n"))
	})
	mux.HandleFunc("/readyz", func(w http.ResponseWriter, _ *http.Request) {
		pub, ret, dl := relay.Metrics()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]int64{
			"published":   pub,
			"retried":     ret,
			"dead_letter": dl,
		})
	})

	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("health server failed", "error", err)
		}
	}()

	logger.Info("starting transactional outbox relay", "worker_id", cfg.WorkerID, "health_addr", addr)
	if err := relay.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		logger.Error("relay exited with error", "error", err)
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}
