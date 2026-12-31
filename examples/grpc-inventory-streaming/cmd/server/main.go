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
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/tiecont/stack-atlas/examples/grpc-inventory-streaming/internal/interceptor"
)

type reserveRequest struct {
	SKU             string `json:"sku"`
	Quantity        int32  `json:"quantity"`
	IdempotencyKey  string `json:"idempotency_key"`
	ExpectedVersion int64  `json:"expected_version"`
}

type reserveResponse struct {
	ReservationID  string `json:"reservation_id"`
	SKU            string `json:"sku"`
	RemainingStock int32  `json:"remaining_stock"`
	Version        int64  `json:"version"`
	Replayed       bool   `json:"replayed"`
}

type stockEvent struct {
	SKU            string `json:"sku"`
	AvailableStock int32  `json:"available_stock"`
	Version        int64  `json:"version"`
	UnixTimeMS     int64  `json:"unix_time_ms"`
}

type skuState struct {
	stock   int32
	version int64
}

type subscriber struct {
	filter map[string]struct{}
	ch     chan stockEvent
}

type inventoryBroker struct {
	mu           sync.Mutex
	items        map[string]*skuState
	reservations map[string]reserveResponse
	subscribers  map[*subscriber]struct{}
}

func newInventoryBroker() *inventoryBroker {
	return &inventoryBroker{
		items: map[string]*skuState{
			"SKU-ATLAS-100": {stock: 50, version: 1},
			"SKU-ATLAS-200": {stock: 20, version: 1},
		},
		reservations: make(map[string]reserveResponse),
		subscribers:  make(map[*subscriber]struct{}),
	}
}

func (b *inventoryBroker) Reserve(req reserveRequest) (reserveResponse, int, error) {
	if req.SKU == "" || req.Quantity <= 0 || req.IdempotencyKey == "" {
		return reserveResponse{}, interceptor.CodeInvalidArgument, errors.New("sku, quantity > 0, and idempotency_key are required")
	}

	b.mu.Lock()
	defer b.mu.Unlock()

	if prev, ok := b.reservations[req.IdempotencyKey]; ok {
		prev.Replayed = true
		return prev, interceptor.CodeOK, nil
	}

	state, ok := b.items[req.SKU]
	if !ok {
		return reserveResponse{}, interceptor.CodeNotFound, fmt.Errorf("unknown sku %q", req.SKU)
	}
	if req.ExpectedVersion > 0 && state.version != req.ExpectedVersion {
		return reserveResponse{}, interceptor.CodeFailedPrecondition,
			fmt.Errorf("version mismatch for %s: expected %d, actual %d", req.SKU, req.ExpectedVersion, state.version)
	}
	if state.stock < req.Quantity {
		return reserveResponse{}, interceptor.CodeFailedPrecondition,
			fmt.Errorf("insufficient stock for %s: available %d, requested %d", req.SKU, state.stock, req.Quantity)
	}

	state.stock -= req.Quantity
	state.version++

	resp := reserveResponse{
		ReservationID:  fmt.Sprintf("rsv-%s-%d", req.SKU, state.version),
		SKU:            req.SKU,
		RemainingStock: state.stock,
		Version:        state.version,
		Replayed:       false,
	}
	b.reservations[req.IdempotencyKey] = resp

	evt := stockEvent{
		SKU:            req.SKU,
		AvailableStock: state.stock,
		Version:        state.version,
		UnixTimeMS:     time.Now().UnixMilli(),
	}
	b.broadcastLocked(evt)
	return resp, interceptor.CodeOK, nil
}

// broadcastLocked sends non-blockingly and evicts slow subscribers to protect writer latency.
func (b *inventoryBroker) broadcastLocked(evt stockEvent) {
	for sub := range b.subscribers {
		if len(sub.filter) > 0 {
			if _, wanted := sub.filter[evt.SKU]; !wanted {
				continue
			}
		}
		select {
		case sub.ch <- evt:
		default:
			close(sub.ch)
			delete(b.subscribers, sub)
		}
	}
}

func (b *inventoryBroker) Subscribe(skus []string) (*subscriber, []stockEvent) {
	filter := make(map[string]struct{}, len(skus))
	for _, s := range skus {
		if trimmed := strings.TrimSpace(s); trimmed != "" {
			filter[trimmed] = struct{}{}
		}
	}

	sub := &subscriber{
		filter: filter,
		ch:     make(chan stockEvent, 16),
	}

	b.mu.Lock()
	defer b.mu.Unlock()
	b.subscribers[sub] = struct{}{}

	var snapshot []stockEvent
	nowMS := time.Now().UnixMilli()
	for sku, state := range b.items {
		if len(filter) > 0 {
			if _, wanted := filter[sku]; !wanted {
				continue
			}
		}
		snapshot = append(snapshot, stockEvent{
			SKU:            sku,
			AvailableStock: state.stock,
			Version:        state.version,
			UnixTimeMS:     nowMS,
		})
	}
	return sub, snapshot
}

func (b *inventoryBroker) Unsubscribe(sub *subscriber) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if _, ok := b.subscribers[sub]; ok {
		delete(b.subscribers, sub)
		close(sub.ch)
	}
}

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	broker := newInventoryBroker()
	policy := interceptor.DefaultPolicy()

	rootCtx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	reserveHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			interceptor.WriteStatusError(w, interceptor.CodeInvalidArgument, http.StatusMethodNotAllowed, "POST required")
			return
		}
		if err := r.Context().Err(); err != nil {
			interceptor.WriteStatusError(w, interceptor.CodeDeadlineExceeded, http.StatusGatewayTimeout, err.Error())
			return
		}

		var req reserveRequest
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&req); err != nil {
			interceptor.WriteStatusError(w, interceptor.CodeInvalidArgument, http.StatusBadRequest, "invalid JSON payload")
			return
		}

		resp, grpcCode, err := broker.Reserve(req)
		if err != nil {
			httpCode := http.StatusBadRequest
			if grpcCode == interceptor.CodeNotFound {
				httpCode = http.StatusNotFound
			} else if grpcCode == interceptor.CodeFailedPrecondition {
				httpCode = http.StatusConflict
			}
			interceptor.WriteStatusError(w, grpcCode, httpCode, err.Error())
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(resp)
	})

	watchHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		flusher, ok := w.(http.Flusher)
		if !ok {
			interceptor.WriteStatusError(w, interceptor.CodeInternal, http.StatusInternalServerError, "streaming unsupported")
			return
		}

		var skus []string
		if raw := r.URL.Query().Get("skus"); raw != "" {
			skus = strings.Split(raw, ",")
		}
		sub, snapshot := broker.Subscribe(skus)
		defer broker.Unsubscribe(sub)

		w.Header().Set("Content-Type", "application/x-ndjson")
		w.WriteHeader(http.StatusOK)
		enc := json.NewEncoder(w)
		for _, evt := range snapshot {
			_ = enc.Encode(evt)
		}
		flusher.Flush()

		for {
			select {
			case <-r.Context().Done():
				return
			case <-rootCtx.Done():
				return
			case evt, open := <-sub.ch:
				if !open {
					return
				}
				if err := enc.Encode(evt); err != nil {
					return
				}
				flusher.Flush()
			}
		}
	})

	mux := http.NewServeMux()
	mux.Handle("/atlas.inventory.v1.InventoryService/ReserveStock",
		interceptor.WithDeadline(policy, false, logger, reserveHandler))
	mux.Handle("/atlas.inventory.v1.InventoryService/WatchStockLevels",
		interceptor.WithDeadline(policy, true, logger, watchHandler))
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("ok\n"))
	})

	addr := os.Getenv("INVENTORY_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18102"
	}

	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		<-rootCtx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdownCtx)
	}()

	logger.Info("starting inventory streaming RPC server", "addr", addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		logger.Error("server exited with error", "error", err)
		os.Exit(1)
	}
}
