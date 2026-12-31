package interceptor

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"
)

// Canonical gRPC status codes surfaced in grpc-status response headers.
const (
	CodeOK                 = 0
	CodeCancelled          = 1
	CodeInvalidArgument    = 3
	CodeDeadlineExceeded   = 4
	CodeNotFound           = 5
	CodeFailedPrecondition = 9
	CodeResourceExhausted  = 8
	CodeInternal           = 13
	CodeUnavailable        = 14
)

type ctxKey string

const (
	requestIDKey   ctxKey = "x-request-id"
	traceParentKey ctxKey = "traceparent"
)

// Policy configures bounded server-side deadline clamping for unary and streaming RPCs.
type Policy struct {
	DefaultUnaryTimeout time.Duration
	MaxUnaryTimeout     time.Duration
	MaxStreamDuration   time.Duration
	MinAllowedTimeout   time.Duration
}

func DefaultPolicy() Policy {
	return Policy{
		DefaultUnaryTimeout: 2 * time.Second,
		MaxUnaryTimeout:     10 * time.Second,
		MaxStreamDuration:   5 * time.Minute,
		MinAllowedTimeout:   10 * time.Millisecond,
	}
}

// ParseGRPCTimeout parses the gRPC HTTP/2 `grpc-timeout` header syntax (`<uint><unit>`),
// where unit is H (hours), M (minutes), S (seconds), m (ms), u (us), or n (ns).
func ParseGRPCTimeout(header string) (time.Duration, error) {
	if len(header) < 2 {
		return 0, fmt.Errorf("malformed grpc-timeout %q", header)
	}
	unit := header[len(header)-1]
	rawNum := header[:len(header)-1]
	value, err := strconv.ParseInt(rawNum, 10, 64)
	if err != nil || value <= 0 {
		return 0, fmt.Errorf("invalid grpc-timeout value %q", header)
	}

	switch unit {
	case 'H':
		return time.Duration(value) * time.Hour, nil
	case 'M':
		return time.Duration(value) * time.Minute, nil
	case 'S':
		return time.Duration(value) * time.Second, nil
	case 'm':
		return time.Duration(value) * time.Millisecond, nil
	case 'u':
		return time.Duration(value) * time.Microsecond, nil
	case 'n':
		return time.Duration(value) * time.Nanosecond, nil
	default:
		return 0, fmt.Errorf("unsupported grpc-timeout unit %q", string(unit))
	}
}

// RequestID extracts the propagated x-request-id from context.
func RequestID(ctx context.Context) string {
	if v, ok := ctx.Value(requestIDKey).(string); ok {
		return v
	}
	return ""
}

// WithDeadline wraps an RPC handler with gRPC timeout enforcement, correlation IDs,
// and structured latency logging.
func WithDeadline(policy Policy, isStream bool, logger *slog.Logger, next http.Handler) http.Handler {
	if logger == nil {
		logger = slog.Default()
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		timeout := policy.DefaultUnaryTimeout
		maxAllowed := policy.MaxUnaryTimeout
		if isStream {
			timeout = policy.MaxStreamDuration
			maxAllowed = policy.MaxStreamDuration
		}

		if rawTimeout := r.Header.Get("grpc-timeout"); rawTimeout != "" {
			parsed, err := ParseGRPCTimeout(rawTimeout)
			if err != nil {
				WriteStatusError(w, CodeInvalidArgument, http.StatusBadRequest, err.Error())
				return
			}
			timeout = parsed
		}
		if timeout < policy.MinAllowedTimeout {
			timeout = policy.MinAllowedTimeout
		}
		if timeout > maxAllowed {
			timeout = maxAllowed
		}

		ctx, cancel := context.WithTimeout(r.Context(), timeout)
		defer cancel()

		reqID := r.Header.Get("x-request-id")
		if reqID == "" {
			reqID = fmt.Sprintf("rpc-%d", time.Now().UnixNano())
		}
		ctx = context.WithValue(ctx, requestIDKey, reqID)
		if tp := r.Header.Get("traceparent"); tp != "" {
			ctx = context.WithValue(ctx, traceParentKey, tp)
		}

		w.Header().Set("x-request-id", reqID)
		w.Header().Set("grpc-status", strconv.Itoa(CodeOK))

		start := time.Now()
		next.ServeHTTP(w, r.WithContext(ctx))

		status := CodeOK
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			status = CodeDeadlineExceeded
		} else if errors.Is(ctx.Err(), context.Canceled) {
			status = CodeCancelled
		}

		logger.Info("rpc completed",
			"method", r.URL.Path,
			"stream", isStream,
			"request_id", reqID,
			"grpc_status", status,
			"deadline_ms", timeout.Milliseconds(),
			"duration_ms", time.Since(start).Milliseconds(),
		)
	})
}

// WriteStatusError writes a canonical gRPC status header alongside an HTTP JSON error body.
func WriteStatusError(w http.ResponseWriter, grpcCode int, httpStatus int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("grpc-status", strconv.Itoa(grpcCode))
	w.Header().Set("grpc-message", msg)
	w.WriteHeader(httpStatus)
	_, _ = fmt.Fprintf(w, `{"grpc_status":%d,"message":%q}`+"\n", grpcCode, msg)
}
