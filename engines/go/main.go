// J CAD v9.2 — Go Concurrent CAD Worker Gateway, Consistent-Hash Balancer & Circuit Breaker
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"log"
	"net/http"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
)

type NativeBuildRequest struct {
	Mode       string  `json:"mode"`
	Type       string  `json:"type"`
	Metal      string  `json:"metal"`
	InnerR     float64 `json:"innerR"`
	WallMm     float64 `json:"wallMm"`
	WidthMm    float64 `json:"widthMm"`
	StoneD     float64 `json:"stoneD"`
	Prongs     int     `json:"prongs"`
	Compress   bool    `json:"compress"`
	WeldMm     float64 `json:"weldMm"`
	ReliefFile string  `json:"reliefFile,omitempty"`
}

type circuitBreaker struct {
	mu       sync.Mutex
	failures int
	openTill time.Time
}

func (b *circuitBreaker) allow() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if time.Now().Before(b.openTill) {
		return errors.New("downstream circuit breaker open")
	}
	return nil
}

func (b *circuitBreaker) record(ok bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if ok {
		b.failures = 0
		return
	}
	b.failures++
	if b.failures >= 5 {
		b.openTill = time.Now().Add(30 * time.Second)
		b.failures = 0
	}
}

var (
	downstream breakerAlias = breakerAlias{}
	workers    = []string{"cpp-worker-0", "cpp-worker-1", "cpp-worker-2", "cpp-worker-3"}
)

type breakerAlias = circuitBreaker

func pickWorker(key string) string {
	h := fnv.New32a()
	_, _ = h.Write([]byte(key))
	return workers[h.Sum32()%uint32(len(workers))]
}

func invokeCppKernel(ctx context.Context, req NativeBuildRequest, outStl string) ([]byte, error) {
	binPath := filepath.Join("engines", "bin", "jcad_cpp_kernel")
	weld := req.WeldMm
	if weld <= 0 {
		weld = 0.005
	}
	args := []string{
		"--mode", req.Mode,
		"--type", req.Type,
		"--metal", req.Metal,
		"--inner-r", fmt.Sprintf("%.4f", req.InnerR),
		"--wall", fmt.Sprintf("%.4f", req.WallMm),
		"--width", fmt.Sprintf("%.4f", req.WidthMm),
		"--stone-d", fmt.Sprintf("%.4f", req.StoneD),
		"--prongs", fmt.Sprintf("%d", req.Prongs),
		"--weld-mm", fmt.Sprintf("%.4f", weld),
		"--out-stl", outStl,
	}
	if req.Compress {
		args = append(args, "--compress", "1")
	}
	if req.ReliefFile != "" {
		args = append(args, "--relief-file", req.ReliefFile)
	}
	cmd := exec.CommandContext(ctx, binPath, args...)
	return cmd.CombinedOutput()
}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/go/cad-worker", func(w http.ResponseWriter, r *http.Request) {
		if err := downstream.allow(); err != nil {
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		var req NativeBuildRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid payload", http.StatusBadRequest)
			return
		}
		worker := pickWorker(req.Type + ":" + req.Metal)
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		outStl := filepath.Join("/tmp", fmt.Sprintf("jcad_%d.stl", time.Now().UnixNano()))
		raw, err := invokeCppKernel(ctx, req, outStl)
		downstream.record(err == nil)
		if err != nil {
			http.Error(w, string(raw), http.StatusInternalServerError)
			return
		}
		w.Header().Set("X-JCAD-Worker", worker)
		w.Header().Set("Content-Type", "application/json")
		w.Write(raw)
	})

	log.Println("J CAD v9.2 Go Orchestrator listening on :8090")
	log.Fatal(http.ListenAndServe(":8090", mux))
}
