package main

import (
	"bufio"
	"flag"
	"fmt"
	"os"
	"strconv"
	"strings"
)

type consumerConfig struct {
	Group             string
	Strategy          string
	GroupInstanceID   string
	SessionTimeoutMS  int
	HeartbeatInterval int
	MaxPollIntervalMS int
	MaxPollRecords    int
	ProcessingLatency int
	AutoCommit        bool
}

func loadEnvConfig(path string) (consumerConfig, error) {
	file, err := os.Open(path)
	if err != nil {
		return consumerConfig{}, err
	}
	defer file.Close()

	kv := make(map[string]string)
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			kv[strings.TrimSpace(parts[0])] = strings.TrimSpace(parts[1])
		}
	}
	if err := scanner.Err(); err != nil {
		return consumerConfig{}, err
	}

	mustInt := func(k string) (int, error) {
		v, err := strconv.Atoi(kv[k])
		if err != nil {
			return 0, fmt.Errorf("invalid integer for %s=%q: %w", k, kv[k], err)
		}
		return v, nil
	}

	sessionTimeout, err := mustInt("SESSION_TIMEOUT_MS")
	if err != nil {
		return consumerConfig{}, err
	}
	heartbeat, err := mustInt("HEARTBEAT_INTERVAL_MS")
	if err != nil {
		return consumerConfig{}, err
	}
	maxPollInterval, err := mustInt("MAX_POLL_INTERVAL_MS")
	if err != nil {
		return consumerConfig{}, err
	}
	maxPollRecords, err := mustInt("MAX_POLL_RECORDS")
	if err != nil {
		return consumerConfig{}, err
	}
	procLatency, err := mustInt("PROCESSING_LATENCY_MS")
	if err != nil {
		return consumerConfig{}, err
	}

	return consumerConfig{
		Group:             kv["CONSUMER_GROUP"],
		Strategy:          kv["PARTITION_ASSIGNMENT_STRATEGY"],
		GroupInstanceID:   kv["GROUP_INSTANCE_ID"],
		SessionTimeoutMS:  sessionTimeout,
		HeartbeatInterval: heartbeat,
		MaxPollIntervalMS: maxPollInterval,
		MaxPollRecords:    maxPollRecords,
		ProcessingLatency: procLatency,
		AutoCommit:        strings.EqualFold(kv["AUTO_COMMIT"], "true"),
	}, nil
}

func main() {
	cfgPath := flag.String("config", "config/consumer-fixed.env", "path to consumer env config")
	batches := flag.Int("batches", 6, "number of poll batches to simulate")
	flag.Parse()

	cfg, err := loadEnvConfig(*cfgPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to load config: %v\n", err)
		os.Exit(1)
	}

	const totalMessages = 600
	remaining := totalMessages
	evictions := 0
	stopTheWorldRebalances := 0
	duplicates := 0
	committed := 0

	// Simulate rolling restart at batch 3
	for batch := 1; batch <= *batches && remaining > 0; batch++ {
		if batch == 3 && cfg.GroupInstanceID == "" {
			if cfg.Strategy != "cooperative-sticky" {
				stopTheWorldRebalances++
			}
		}

		take := cfg.MaxPollRecords
		if take > remaining {
			take = remaining
		}

		if cfg.ProcessingLatency > cfg.MaxPollIntervalMS {
			evictions++
			if cfg.Strategy != "cooperative-sticky" {
				stopTheWorldRebalances++
			}
			// Records processed before eviction are replayed by another member
			duplicates += take
			continue
		}

		if cfg.SessionTimeoutMS < 3*cfg.HeartbeatInterval {
			evictions++
			duplicates += take / 2
			continue
		}

		remaining -= take
		committed += take
	}

	autoCommitRisk := "safe-manual"
	if cfg.AutoCommit {
		autoCommitRisk = "unsafe-auto-commit"
	}

	fmt.Printf("group=%s strategy=%s static_member=%t evictions=%d stw_rebalances=%d duplicates=%d committed=%d lag=%d commit_mode=%s\n",
		cfg.Group, cfg.Strategy, cfg.GroupInstanceID != "", evictions, stopTheWorldRebalances, duplicates, committed, remaining, autoCommitRisk)
}
