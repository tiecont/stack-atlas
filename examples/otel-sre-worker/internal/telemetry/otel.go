package telemetry

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// SpanContext carries W3C Trace Context identifiers across process and goroutine boundaries.
type SpanContext struct {
	TraceID      string
	SpanID       string
	ParentSpanID string
	Sampled      bool
}

type spanKey struct{}

// FromContext retrieves the active SpanContext if present.
func FromContext(ctx context.Context) (SpanContext, bool) {
	sc, ok := ctx.Value(spanKey{}).(SpanContext)
	return sc, ok
}

// ParseTraceparent parses a W3C traceparent header (`00-<32hex>-<16hex>-<2hex>`).
func ParseTraceparent(header string) (SpanContext, bool) {
	parts := strings.Split(strings.TrimSpace(header), "-")
	if len(parts) != 4 || parts[0] != "00" || len(parts[1]) != 32 || len(parts[2]) != 16 || len(parts[3]) != 2 {
		return SpanContext{}, false
	}
	if _, err := hex.DecodeString(parts[1]); err != nil {
		return SpanContext{}, false
	}
	if _, err := hex.DecodeString(parts[2]); err != nil {
		return SpanContext{}, false
	}
	flags, err := hex.DecodeString(parts[3])
	if err != nil || len(flags) != 1 {
		return SpanContext{}, false
	}
	return SpanContext{
		TraceID:      strings.ToLower(parts[1]),
		ParentSpanID: strings.ToLower(parts[2]),
		Sampled:      (flags[0] & 0x01) == 1,
	}, true
}

func randomHex(numBytes int) string {
	buf := make([]byte, numBytes)
	_, _ = rand.Read(buf)
	return hex.EncodeToString(buf)
}

// SpanRecord models an OTLP-compatible completed span.
type SpanRecord struct {
	Service      string            `json:"service"`
	Name         string            `json:"name"`
	TraceID      string            `json:"trace_id"`
	SpanID       string            `json:"span_id"`
	ParentSpanID string            `json:"parent_span_id,omitempty"`
	StartUnixNS  int64             `json:"start_time_unix_nano"`
	EndUnixNS    int64             `json:"end_time_unix_nano"`
	Status       string            `json:"status"`
	ErrorMessage string            `json:"error,omitempty"`
	Attributes   map[string]string `json:"attributes,omitempty"`
}

// Span tracks an in-flight traced operation.
type Span struct {
	provider  *Provider
	record    SpanRecord
	startedAt time.Time
	mu        sync.Mutex
	ended     bool
}

func (s *Span) SetAttribute(key, value string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.record.Attributes == nil {
		s.record.Attributes = make(map[string]string)
	}
	s.record.Attributes[key] = value
}

func (s *Span) End(err error) {
	s.mu.Lock()
	if s.ended {
		s.mu.Unlock()
		return
	}
	s.ended = true
	s.record.EndUnixNS = time.Now().UnixNano()
	if err != nil {
		s.record.Status = "ERROR"
		s.record.ErrorMessage = err.Error()
	} else {
		s.record.Status = "OK"
	}
	rec := s.record
	s.mu.Unlock()

	s.provider.enqueueSpan(rec)
}

var histogramBounds = []float64{0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0}

// Provider manages batched OTLP span export, trace-correlated logging, and SLO metrics.
type Provider struct {
	serviceName  string
	otlpEndpoint string
	httpClient   *http.Client
	logger       *slog.Logger

	queue  chan SpanRecord
	done   chan struct{}
	closed atomic.Bool

	jobsOK        atomic.Int64
	jobsErr       atomic.Int64
	droppedSpans  atomic.Int64
	exportedSpans atomic.Int64

	histMu      sync.Mutex
	histCounts  []uint64
	histInf     uint64
	histSumSecs float64
}

func NewProvider(serviceName, otlpEndpoint string, logger *slog.Logger) *Provider {
	if serviceName == "" {
		serviceName = "otel-sre-worker"
	}
	if logger == nil {
		logger = slog.Default()
	}
	p := &Provider{
		serviceName:  serviceName,
		otlpEndpoint: strings.TrimRight(otlpEndpoint, "/"),
		httpClient:   &http.Client{Timeout: 3 * time.Second},
		logger:       logger,
		queue:        make(chan SpanRecord, 256),
		done:         make(chan struct{}),
		histCounts:   make([]uint64, len(histogramBounds)),
	}
	go p.exportLoop()
	return p
}

// StartSpan creates a child span inheriting W3C traceparent or parent context.
func (p *Provider) StartSpan(ctx context.Context, name string, incomingTraceparent string) (context.Context, *Span) {
	sc := SpanContext{Sampled: true}
	if existing, ok := FromContext(ctx); ok {
		sc.TraceID = existing.TraceID
		sc.ParentSpanID = existing.SpanID
		sc.Sampled = existing.Sampled
	} else if parsed, ok := ParseTraceparent(incomingTraceparent); ok {
		sc.TraceID = parsed.TraceID
		sc.ParentSpanID = parsed.ParentSpanID
		sc.Sampled = parsed.Sampled
	} else {
		sc.TraceID = randomHex(16)
	}
	sc.SpanID = randomHex(8)

	now := time.Now()
	span := &Span{
		provider:  p,
		startedAt: now,
		record: SpanRecord{
			Service:      p.serviceName,
			Name:         name,
			TraceID:      sc.TraceID,
			SpanID:       sc.SpanID,
			ParentSpanID: sc.ParentSpanID,
			StartUnixNS:  now.UnixNano(),
		},
	}
	return context.WithValue(ctx, spanKey{}, sc), span
}

// LoggerWithTrace returns a child slog.Logger enriched with trace_id and span_id.
func (p *Provider) LoggerWithTrace(ctx context.Context) *slog.Logger {
	if sc, ok := FromContext(ctx); ok {
		return p.logger.With("trace_id", sc.TraceID, "span_id", sc.SpanID, "service", p.serviceName)
	}
	return p.logger.With("service", p.serviceName)
}

// ObserveJob records RED/SLO outcome counters and duration histogram buckets.
func (p *Provider) ObserveJob(duration time.Duration, err error) {
	if err != nil {
		p.jobsErr.Add(1)
	} else {
		p.jobsOK.Add(1)
	}
	secs := duration.Seconds()
	p.histMu.Lock()
	for i, bound := range histogramBounds {
		if secs <= bound {
			p.histCounts[i]++
		}
	}
	p.histInf++
	p.histSumSecs += secs
	p.histMu.Unlock()
}

// MetricsHandler renders Prometheus OpenMetrics text format for scraping.
func (p *Provider) MetricsHandler(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	var b strings.Builder

	fmt.Fprintf(&b, "# HELP sre_worker_jobs_total Total background jobs processed by status.\n")
	fmt.Fprintf(&b, "# TYPE sre_worker_jobs_total counter\n")
	fmt.Fprintf(&b, "sre_worker_jobs_total{service=%q,status=\"ok\"} %d\n", p.serviceName, p.jobsOK.Load())
	fmt.Fprintf(&b, "sre_worker_jobs_total{service=%q,status=\"error\"} %d\n", p.serviceName, p.jobsErr.Load())

	fmt.Fprintf(&b, "# HELP sre_worker_exported_spans_total Total telemetry spans exported.\n")
	fmt.Fprintf(&b, "# TYPE sre_worker_exported_spans_total counter\n")
	fmt.Fprintf(&b, "sre_worker_exported_spans_total{service=%q} %d\n", p.serviceName, p.exportedSpans.Load())

	fmt.Fprintf(&b, "# HELP sre_worker_dropped_spans_total Spans dropped due to full export queue.\n")
	fmt.Fprintf(&b, "# TYPE sre_worker_dropped_spans_total counter\n")
	fmt.Fprintf(&b, "sre_worker_dropped_spans_total{service=%q} %d\n", p.serviceName, p.droppedSpans.Load())

	fmt.Fprintf(&b, "# HELP sre_worker_job_duration_seconds Job execution latency distribution.\n")
	fmt.Fprintf(&b, "# TYPE sre_worker_job_duration_seconds histogram\n")
	p.histMu.Lock()
	for i, bound := range histogramBounds {
		fmt.Fprintf(&b, "sre_worker_job_duration_seconds_bucket{service=%q,le=\"%g\"} %d\n",
			p.serviceName, bound, p.histCounts[i])
	}
	fmt.Fprintf(&b, "sre_worker_job_duration_seconds_bucket{service=%q,le=\"+Inf\"} %d\n", p.serviceName, p.histInf)
	fmt.Fprintf(&b, "sre_worker_job_duration_seconds_sum{service=%q} %.6f\n", p.serviceName, p.histSumSecs)
	fmt.Fprintf(&b, "sre_worker_job_duration_seconds_count{service=%q} %d\n", p.serviceName, p.histInf)
	p.histMu.Unlock()

	_, _ = io.WriteString(w, b.String())
}

// Shutdown flushes buffered spans within ctx before stopping the exporter goroutine.
func (p *Provider) Shutdown(ctx context.Context) error {
	if p.closed.CompareAndSwap(false, true) {
		close(p.queue)
	}
	select {
	case <-p.done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (p *Provider) enqueueSpan(rec SpanRecord) {
	if p.closed.Load() {
		p.droppedSpans.Add(1)
		return
	}
	select {
	case p.queue <- rec:
	default:
		p.droppedSpans.Add(1)
	}
}

func (p *Provider) exportLoop() {
	defer close(p.done)
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()

	batch := make([]SpanRecord, 0, 32)
	flush := func() {
		if len(batch) == 0 {
			return
		}
		p.flushBatch(batch)
		batch = batch[:0]
	}

	for {
		select {
		case rec, ok := <-p.queue:
			if !ok {
				flush()
				return
			}
			batch = append(batch, rec)
			if len(batch) >= 32 {
				flush()
			}
		case <-ticker.C:
			flush()
		}
	}
}

func (p *Provider) flushBatch(batch []SpanRecord) {
	if p.otlpEndpoint == "" {
		p.exportedSpans.Add(int64(len(batch)))
		return
	}

	payload, err := json.Marshal(map[string]any{
		"resource": map[string]string{"service.name": p.serviceName},
		"spans":    batch,
	})
	if err != nil {
		return
	}

	reqCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, p.otlpEndpoint+"/v1/traces", bytes.NewReader(payload))
	if err != nil {
		return
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := p.httpClient.Do(req)
	if err != nil {
		p.logger.Warn("otlp span batch export failed", "endpoint", p.otlpEndpoint, "batch_size", len(batch), "error", err)
		return
	}
	_ = resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		p.exportedSpans.Add(int64(len(batch)))
	}
}
