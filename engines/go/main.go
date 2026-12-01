// J CAD v7.0 — Go Concurrent CAD Worker Gateway & SSE Refinement Orchestrator
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os/exec"
	"path/filepath"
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
	ReliefFile string  `json:"reliefFile,omitempty"`
}

func invokeCppKernel(ctx context.Context, req NativeBuildRequest, outStl string) ([]byte, error) {
	binPath := filepath.Join("engines", "bin", "jcad_cpp_kernel")
	args := []string{
		"--mode", req.Mode,
		"--type", req.Type,
		"--metal", req.Metal,
		"--inner-r", fmt.Sprintf("%.4f", req.InnerR),
		"--wall", fmt.Sprintf("%.4f", req.WallMm),
		"--width", fmt.Sprintf("%.4f", req.WidthMm),
		"--stone-d", fmt.Sprintf("%.4f", req.StoneD),
		"--prongs", fmt.Sprintf("%d", req.Prongs),
		"--out-stl", outStl,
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
		var req NativeBuildRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid payload", http.StatusBadRequest)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		outStl := filepath.Join("/tmp", fmt.Sprintf("jcad_%d.stl", time.Now().UnixNano()))
		raw, err := invokeCppKernel(ctx, req, outStl)
		if err != nil {
			http.Error(w, string(raw), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(raw)
	})

	log.Println("J CAD Go Orchestrator listening on :8090")
	log.Fatal(http.ListenAndServe(":8090", mux))
}
