package cache

import (
	"context"
	"errors"
	"math"
	"math/rand/v2"
	"sync"
	"sync/atomic"
	"time"
)

// ErrNotFound signals that the requested SKU does not exist in primary storage.
var ErrNotFound = errors.New("product not found")

// Product models a catalog record persisted in PostgreSQL and cached in Redis.
type Product struct {
	SKU        string `json:"sku"`
	Name       string `json:"name"`
	PriceCents int64  `json:"price_cents"`
	UpdatedAt  string `json:"updated_at"`
}

// Entry wraps a cached value or negative tombstone with timing metadata for XFetch refresh.
type Entry struct {
	Product     Product
	NotFound    bool
	ExpiresAt   time.Time
	LoadLatency time.Duration
}

// CacheStore abstracts Redis (or local TTL cache) operations.
type CacheStore interface {
	Get(ctx context.Context, key string) (Entry, bool, error)
	Set(ctx context.Context, key string, entry Entry, ttl time.Duration) error
	Delete(ctx context.Context, key string) error
}

// PrimaryRepo abstracts the authoritative PostgreSQL product table.
type PrimaryRepo interface {
	FindBySKU(ctx context.Context, sku string) (Product, error)
}

// StatsSnapshot reports lock-free cache efficiency metrics.
type StatsSnapshot struct {
	CacheHits      int64 `json:"cache_hits"`
	NegativeHits   int64 `json:"negative_hits"`
	CacheMisses    int64 `json:"cache_misses"`
	CoalescedWaits int64 `json:"coalesced_waits"`
	PrimaryQueries int64 `json:"primary_queries"`
	EarlyRefreshes int64 `json:"early_refreshes"`
	CacheErrors    int64 `json:"cache_errors"`
}

type flightCall[T any] struct {
	done chan struct{}
	val  T
	err  error
}

// FlightGroup coalesces concurrent calls per key while letting each caller respect its own ctx.
type FlightGroup[T any] struct {
	mu    sync.Mutex
	calls map[string]*flightCall[T]
}

func NewFlightGroup[T any]() *FlightGroup[T] {
	return &FlightGroup[T]{calls: make(map[string]*flightCall[T])}
}

func (g *FlightGroup[T]) Do(ctx context.Context, key string, fn func() (T, error)) (T, bool, error) {
	g.mu.Lock()
	if existing, ok := g.calls[key]; ok {
		g.mu.Unlock()
		select {
		case <-existing.done:
			return existing.val, true, existing.err
		case <-ctx.Done():
			var zero T
			return zero, true, ctx.Err()
		}
	}

	call := &flightCall[T]{done: make(chan struct{})}
	g.calls[key] = call
	g.mu.Unlock()

	go func() {
		call.val, call.err = fn()
		close(call.done)

		g.mu.Lock()
		delete(g.calls, key)
		g.mu.Unlock()
	}()

	select {
	case <-call.done:
		return call.val, false, call.err
	case <-ctx.Done():
		var zero T
		return zero, false, ctx.Err()
	}
}

// Config controls cache TTLs, negative caching, XFetch aggressiveness, and detached load timeout.
type Config struct {
	PositiveTTL time.Duration
	NegativeTTL time.Duration
	LoadTimeout time.Duration
	XFetchBeta  float64
}

func (c Config) withDefaults() Config {
	if c.PositiveTTL <= 0 {
		c.PositiveTTL = 60 * time.Second
	}
	if c.NegativeTTL <= 0 {
		c.NegativeTTL = 15 * time.Second
	}
	if c.LoadTimeout <= 0 {
		c.LoadTimeout = 3 * time.Second
	}
	if c.XFetchBeta <= 0 {
		c.XFetchBeta = 1.0
	}
	return c
}

// SingleflightRepo layers stampede-resistant cache-aside over PostgreSQL.
type SingleflightRepo struct {
	store   CacheStore
	primary PrimaryRepo
	cfg     Config
	flights *FlightGroup[Product]

	hits           atomic.Int64
	negativeHits   atomic.Int64
	misses         atomic.Int64
	coalescedWaits atomic.Int64
	primaryQueries atomic.Int64
	earlyRefreshes atomic.Int64
	cacheErrors    atomic.Int64
}

func NewSingleflightRepo(store CacheStore, primary PrimaryRepo, cfg Config) *SingleflightRepo {
	return &SingleflightRepo{
		store:   store,
		primary: primary,
		cfg:     cfg.withDefaults(),
		flights: NewFlightGroup[Product](),
	}
}

func (r *SingleflightRepo) GetProduct(ctx context.Context, sku string) (Product, error) {
	key := "product:v1:" + sku
	entry, ok, err := r.store.Get(ctx, key)
	if err != nil {
		r.cacheErrors.Add(1)
	} else if ok && time.Now().Before(entry.ExpiresAt) {
		if entry.NotFound {
			r.negativeHits.Add(1)
			return Product{}, ErrNotFound
		}
		r.hits.Add(1)
		if r.shouldEarlyRefresh(entry) {
			r.earlyRefreshes.Add(1)
			go r.refreshInBackground(key, sku)
		}
		return entry.Product, nil
	}

	r.misses.Add(1)
	product, shared, loadErr := r.flights.Do(ctx, key, func() (Product, error) {
		return r.loadAndPopulate(key, sku)
	})
	if shared {
		r.coalescedWaits.Add(1)
	}
	return product, loadErr
}

// Invalidate removes both positive and negative cache entries after a product write.
func (r *SingleflightRepo) Invalidate(ctx context.Context, sku string) error {
	return r.store.Delete(ctx, "product:v1:"+sku)
}

func (r *SingleflightRepo) Stats() StatsSnapshot {
	return StatsSnapshot{
		CacheHits:      r.hits.Load(),
		NegativeHits:   r.negativeHits.Load(),
		CacheMisses:    r.misses.Load(),
		CoalescedWaits: r.coalescedWaits.Load(),
		PrimaryQueries: r.primaryQueries.Load(),
		EarlyRefreshes: r.earlyRefreshes.Load(),
		CacheErrors:    r.cacheErrors.Load(),
	}
}

func (r *SingleflightRepo) loadAndPopulate(key, sku string) (Product, error) {
	// Detached bounded context guarantees one cancelled caller does not abort coalesced peers.
	loadCtx, cancel := context.WithTimeout(context.Background(), r.cfg.LoadTimeout)
	defer cancel()

	start := time.Now()
	r.primaryQueries.Add(1)
	product, err := r.primary.FindBySKU(loadCtx, sku)
	latency := time.Since(start)

	if errors.Is(err, ErrNotFound) {
		ttl := jittered(r.cfg.NegativeTTL)
		_ = r.store.Set(loadCtx, key, Entry{
			NotFound:    true,
			ExpiresAt:   time.Now().Add(ttl),
			LoadLatency: latency,
		}, ttl)
		return Product{}, ErrNotFound
	}
	if err != nil {
		return Product{}, err
	}

	ttl := jittered(r.cfg.PositiveTTL)
	_ = r.store.Set(loadCtx, key, Entry{
		Product:     product,
		ExpiresAt:   time.Now().Add(ttl),
		LoadLatency: latency,
	}, ttl)
	return product, nil
}

func (r *SingleflightRepo) refreshInBackground(key, sku string) {
	_, _, _ = r.flights.Do(context.Background(), "refresh:"+key, func() (Product, error) {
		return r.loadAndPopulate(key, sku)
	})
}

// shouldEarlyRefresh implements probabilistic early expiration (XFetch):
// refresh if now - delta * beta * ln(rand) >= expiry.
func (r *SingleflightRepo) shouldEarlyRefresh(entry Entry) bool {
	if entry.LoadLatency <= 0 {
		return false
	}
	u := rand.Float64()
	if u <= 0 {
		u = 1e-9
	}
	deltaSec := entry.LoadLatency.Seconds()
	threshold := -deltaSec * r.cfg.XFetchBeta * math.Log(u)
	return time.Until(entry.ExpiresAt).Seconds() <= threshold
}

func jittered(base time.Duration) time.Duration {
	factor := 0.85 + rand.Float64()*0.30
	return time.Duration(float64(base) * factor)
}
