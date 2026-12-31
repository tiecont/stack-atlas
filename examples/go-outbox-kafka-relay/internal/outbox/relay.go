package outbox

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"sync/atomic"
	"time"
)

// Event represents a durable transactional outbox record claimed for publishing.
type Event struct {
	ID             string
	Topic          string
	PartitionKey   string
	EventType      string
	IdempotencyKey string
	Payload        json.RawMessage
	AttemptCount   int
	CreatedAt      time.Time
}

// Store abstracts transactional batch leasing and terminal state transitions.
type Store interface {
	ClaimBatch(ctx context.Context, workerID string, batchSize int, leaseTTL time.Duration) ([]Event, error)
	MarkPublished(ctx context.Context, id string, workerID string) error
	ScheduleRetry(ctx context.Context, id string, workerID string, nextAttemptAt time.Time, errMsg string) error
	MarkDeadLetter(ctx context.Context, id string, workerID string, errMsg string) error
}

// Publisher sends a single partition-keyed record to Kafka/Redpanda.
type Publisher interface {
	Publish(ctx context.Context, evt Event) error
}

// Config governs polling cadence, lease recovery, and backoff ceilings.
type Config struct {
	WorkerID     string
	BatchSize    int
	PollInterval time.Duration
	LeaseTTL     time.Duration
	MaxAttempts  int
	BaseBackoff  time.Duration
	MaxBackoff   time.Duration
}

func (c Config) withDefaults() Config {
	if c.WorkerID == "" {
		c.WorkerID = "relay-worker-1"
	}
	if c.BatchSize <= 0 {
		c.BatchSize = 50
	}
	if c.PollInterval <= 0 {
		c.PollInterval = 250 * time.Millisecond
	}
	if c.LeaseTTL <= 0 {
		c.LeaseTTL = 30 * time.Second
	}
	if c.MaxAttempts <= 0 {
		c.MaxAttempts = 6
	}
	if c.BaseBackoff <= 0 {
		c.BaseBackoff = 500 * time.Millisecond
	}
	if c.MaxBackoff <= 0 {
		c.MaxBackoff = 30 * time.Second
	}
	return c
}

// Metrics exposes lock-free delivery counters for Prometheus/health inspection.
type Metrics struct {
	Published  atomic.Int64
	Retried    atomic.Int64
	DeadLetter atomic.Int64
}

// Relay coordinates lease acquisition, Kafka publication, and backoff recovery.
type Relay struct {
	cfg       Config
	store     Store
	publisher Publisher
	logger    *slog.Logger
	metrics   Metrics
}

func NewRelay(store Store, publisher Publisher, cfg Config, logger *slog.Logger) *Relay {
	if logger == nil {
		logger = slog.Default()
	}
	return &Relay{
		cfg:       cfg.withDefaults(),
		store:     store,
		publisher: publisher,
		logger:    logger,
	}
}

func (r *Relay) Metrics() (published, retried, deadLetter int64) {
	return r.metrics.Published.Load(), r.metrics.Retried.Load(), r.metrics.DeadLetter.Load()
}

// Run polls and drains outbox batches until ctx is cancelled.
func (r *Relay) Run(ctx context.Context) error {
	ticker := time.NewTicker(r.cfg.PollInterval)
	defer ticker.Stop()

	for {
		processed, err := r.ProcessOnce(ctx)
		if err != nil && !errors.Is(err, context.Canceled) {
			r.logger.Error("outbox relay tick failed", "worker_id", r.cfg.WorkerID, "error", err)
		}

		// Drain immediately without sleeping when a full batch was found.
		if processed >= r.cfg.BatchSize && ctx.Err() == nil {
			continue
		}

		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		}
	}
}

// ProcessOnce claims a single batch and publishes each event outside the DB transaction.
func (r *Relay) ProcessOnce(ctx context.Context) (int, error) {
	batch, err := r.store.ClaimBatch(ctx, r.cfg.WorkerID, r.cfg.BatchSize, r.cfg.LeaseTTL)
	if err != nil {
		return 0, fmt.Errorf("claim batch: %w", err)
	}
	for _, evt := range batch {
		pubCtx, cancel := context.WithTimeout(ctx, r.cfg.LeaseTTL/2)
		pubErr := r.publisher.Publish(pubCtx, evt)
		cancel()

		if pubErr == nil {
			if markErr := r.store.MarkPublished(ctx, evt.ID, r.cfg.WorkerID); markErr != nil {
				r.logger.Error("failed marking event published", "event_id", evt.ID, "error", markErr)
				continue
			}
			r.metrics.Published.Add(1)
			continue
		}

		nextAttempt := evt.AttemptCount + 1
		if nextAttempt >= r.cfg.MaxAttempts {
			if dlErr := r.store.MarkDeadLetter(ctx, evt.ID, r.cfg.WorkerID, pubErr.Error()); dlErr != nil {
				r.logger.Error("failed dead-lettering event", "event_id", evt.ID, "error", dlErr)
				continue
			}
			r.metrics.DeadLetter.Add(1)
			r.logger.Warn("event quarantined to dead_letter",
				"event_id", evt.ID, "topic", evt.Topic, "attempts", nextAttempt, "error", pubErr)
			continue
		}

		delay := r.computeBackoff(nextAttempt)
		if retryErr := r.store.ScheduleRetry(ctx, evt.ID, r.cfg.WorkerID, time.Now().Add(delay), pubErr.Error()); retryErr != nil {
			r.logger.Error("failed scheduling retry", "event_id", evt.ID, "error", retryErr)
			continue
		}
		r.metrics.Retried.Add(1)
	}
	return len(batch), nil
}

func (r *Relay) computeBackoff(attempt int) time.Duration {
	shift := min(max(attempt-1, 0), 10)
	raw := r.cfg.BaseBackoff * time.Duration(1<<shift)
	if raw > r.cfg.MaxBackoff {
		raw = r.cfg.MaxBackoff
	}
	jitter := 0.75 + rand.Float64()*0.50
	return time.Duration(float64(raw) * jitter)
}

// SQLStore implements Store on PostgreSQL using FOR UPDATE SKIP LOCKED leases.
type SQLStore struct {
	db *sql.DB
}

func NewSQLStore(db *sql.DB) *SQLStore {
	return &SQLStore{db: db}
}

const claimBatchSQL = `
WITH next_batch AS (
  SELECT id
  FROM outbox_events
  WHERE status = 'PENDING'
    AND available_at <= now()
    AND (leased_until IS NULL OR leased_until < now())
  ORDER BY available_at ASC, created_at ASC
  FOR UPDATE SKIP LOCKED
  LIMIT $1
)
UPDATE outbox_events AS o
SET leased_until = now() + ($2 * interval '1 millisecond'),
    leased_by = $3
FROM next_batch
WHERE o.id = next_batch.id
RETURNING o.id, o.topic, o.partition_key, o.event_type, o.idempotency_key,
          o.payload, o.attempt_count, o.created_at;
`

func (s *SQLStore) ClaimBatch(ctx context.Context, workerID string, batchSize int, leaseTTL time.Duration) ([]Event, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, "SET LOCAL lock_timeout = '3s'"); err != nil {
		return nil, err
	}

	rows, err := tx.QueryContext(ctx, claimBatchSQL, batchSize, leaseTTL.Milliseconds(), workerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var events []Event
	for rows.Next() {
		var evt Event
		if scanErr := rows.Scan(
			&evt.ID, &evt.Topic, &evt.PartitionKey, &evt.EventType,
			&evt.IdempotencyKey, &evt.Payload, &evt.AttemptCount, &evt.CreatedAt,
		); scanErr != nil {
			return nil, scanErr
		}
		events = append(events, evt)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return events, nil
}

func (s *SQLStore) MarkPublished(ctx context.Context, id string, workerID string) error {
	_, err := s.db.ExecContext(ctx, `
UPDATE outbox_events
SET status = 'PUBLISHED',
    published_at = now(),
    leased_until = NULL,
    leased_by = NULL,
    last_error = NULL
WHERE id = $1 AND leased_by = $2 AND status = 'PENDING'`, id, workerID)
	return err
}

func (s *SQLStore) ScheduleRetry(ctx context.Context, id string, workerID string, nextAttemptAt time.Time, errMsg string) error {
	_, err := s.db.ExecContext(ctx, `
UPDATE outbox_events
SET attempt_count = attempt_count + 1,
    available_at = $3,
    leased_until = NULL,
    leased_by = NULL,
    last_error = left($4, 512)
WHERE id = $1 AND leased_by = $2 AND status = 'PENDING'`, id, workerID, nextAttemptAt, errMsg)
	return err
}

func (s *SQLStore) MarkDeadLetter(ctx context.Context, id string, workerID string, errMsg string) error {
	_, err := s.db.ExecContext(ctx, `
UPDATE outbox_events
SET status = 'DEAD_LETTER',
    attempt_count = attempt_count + 1,
    leased_until = NULL,
    leased_by = NULL,
    last_error = left($3, 512)
WHERE id = $1 AND leased_by = $2 AND status = 'PENDING'`, id, workerID, errMsg)
	return err
}
