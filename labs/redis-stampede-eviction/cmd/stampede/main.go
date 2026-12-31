package main

import (
	"context"
	"flag"
	"fmt"
	"math/rand/v2"
	"os"
	"sync"
	"sync/atomic"
	"time"
)

type cacheEntry struct {
	value     string
	expiresAt time.Time
}

type localCache struct {
	mu      sync.RWMutex
	entries map[string]cacheEntry
}

func newLocalCache() *localCache {
	return &localCache{entries: make(map[string]cacheEntry)}
}

func (c *localCache) Get(key string) (string, bool) {
	c.mu.RLock()
	entry, ok := c.entries[key]
	c.mu.RUnlock()
	if !ok || time.Now().After(entry.expiresAt) {
		return "", false
	}
	return entry.value, true
}

func (c *localCache) Set(key, value string, ttl time.Duration) {
	c.mu.Lock()
	c.entries[key] = cacheEntry{
		value:     value,
		expiresAt: time.Now().Add(ttl),
	}
	c.mu.Unlock()
}

type inflightCall struct {
	wg  sync.WaitGroup
	val string
	err error
}

type singleflight struct {
	mu    sync.Mutex
	calls map[string]*inflightCall
}

func newSingleflight() *singleflight {
	return &singleflight{calls: make(map[string]*inflightCall)}
}

func (sf *singleflight) Do(key string, fn func() (string, error)) (val string, shared bool, err error) {
	sf.mu.Lock()
	if existing, ok := sf.calls[key]; ok {
		sf.mu.Unlock()
		existing.wg.Wait()
		return existing.val, true, existing.err
	}
	call := &inflightCall{}
	call.wg.Add(1)
	sf.calls[key] = call
	sf.mu.Unlock()

	call.val, call.err = fn()
	call.wg.Done()

	sf.mu.Lock()
	delete(sf.calls, key)
	sf.mu.Unlock()

	return call.val, false, call.err
}

// jitterTTL spreads expiration across [0.85 * base, 1.15 * base] to break synchronized cliffs.
func jitterTTL(base time.Duration) time.Duration {
	factor := 0.85 + rand.Float64()*0.30
	return time.Duration(float64(base) * factor)
}

func main() {
	mode := flag.String("mode", "fixed", "simulation mode: broken or fixed")
	callers := flag.Int("callers", 100, "number of concurrent callers hitting an expired hot key")
	dbLatency := flag.Duration("db-latency", 25*time.Millisecond, "simulated primary database query latency")
	baseTTL := flag.Duration("ttl", 30*time.Second, "base cache TTL")
	flag.Parse()

	if *mode != "broken" && *mode != "fixed" {
		fmt.Fprintf(os.Stderr, "invalid -mode=%q (expected broken or fixed)\n", *mode)
		os.Exit(2)
	}

	cache := newLocalCache()
	sf := newSingleflight()
	var dbHits atomic.Int64
	var coalesced atomic.Int64

	queryPrimary := func(ctx context.Context, key string) (string, error) {
		dbHits.Add(1)
		select {
		case <-time.After(*dbLatency):
			return fmt.Sprintf("product-payload:%s", key), nil
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}

	const hotKey = "sku:atlas-pro-annual"
	start := time.Now()
	var wg sync.WaitGroup
	ctx := context.Background()

	for range *callers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, ok := cache.Get(hotKey); ok {
				return
			}
			if *mode == "broken" {
				val, err := queryPrimary(ctx, hotKey)
				if err == nil {
					cache.Set(hotKey, val, *baseTTL)
				}
				return
			}

			val, shared, err := sf.Do(hotKey, func() (string, error) {
				if cached, ok := cache.Get(hotKey); ok {
					return cached, nil
				}
				v, qErr := queryPrimary(ctx, hotKey)
				if qErr != nil {
					return "", qErr
				}
				cache.Set(hotKey, v, jitterTTL(*baseTTL))
				return v, nil
			})
			if err != nil || val == "" {
				fmt.Fprintf(os.Stderr, "unexpected load error: %v\n", err)
				os.Exit(1)
			}
			if shared {
				coalesced.Add(1)
			}
		}()
	}

	wg.Wait()
	elapsed := time.Since(start)
	fmt.Printf("mode=%s callers=%d db_hits=%d coalesced=%d elapsed=%s\n",
		*mode, *callers, dbHits.Load(), coalesced.Load(), elapsed.Round(time.Millisecond))
}
