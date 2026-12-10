package spocktrace_test

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	spocktrace "github.com/leostera/spock/plugins/go/spock-trace"
)

func stockLedgerSpec(t *testing.T) string {
	t.Helper()
	spec, err := filepath.Abs(filepath.Join("..", "..", "..", "examples", "stock_ledger.spock"))
	if err != nil {
		t.Fatal(err)
	}
	return spec
}

type warehouseState struct {
	Free int `json:"free"`
	Held int `json:"held"`
}

type warehouse struct {
	free       int
	held       int
	dropCredit bool
}

func (w *warehouse) snapshot() warehouseState { return warehouseState{Free: w.free, Held: w.held} }
func (w *warehouse) reserve()                 { w.free--; w.held++ }
func (w *warehouse) cancel() {
	w.held--
	if !w.dropCredit {
		w.free++
	}
}

func TestHealthyRunConforms(t *testing.T) {
	t.Parallel()
	w := &warehouse{free: 2}
	tr := spocktrace.NewTrace()
	if err := tr.Init(w.snapshot()); err != nil {
		t.Fatal(err)
	}
	w.reserve()
	if err := tr.Step("reserve", w.snapshot()); err != nil {
		t.Fatal(err)
	}
	w.cancel()
	if err := tr.Step("cancel", w.snapshot()); err != nil {
		t.Fatal(err)
	}

	cov := spocktrace.NewCoverageTracker()
	report := spocktrace.AssertConforms(t, tr, stockLedgerSpec(t), spocktrace.Options{
		Model:             "conserved",
		RequireAllActions: true,
		RequireAllFields:  true,
		MaxStutters:       spocktrace.IntPtr(0),
		Coverage:          cov,
	})
	if report.Matched != 3 || report.States != 3 {
		t.Fatalf("expected 3/3 states, got %d/%d", report.Matched, report.States)
	}
	cov.AssertCoverage(t, spocktrace.CoverageRequirement{
		RequireAllActions: true,
		RequireAllFields:  true,
		MaxStutters:       spocktrace.IntPtr(0),
	})
}

func TestDroppedCreditDivergesAtLine3(t *testing.T) {
	t.Parallel()
	w := &warehouse{free: 2, dropCredit: true}
	tr := spocktrace.NewTrace()
	_ = tr.Init(w.snapshot())
	w.reserve()
	_ = tr.Step("reserve", w.snapshot())
	w.cancel()
	_ = tr.Step("cancel", w.snapshot())

	report, err := spocktrace.Check(context.Background(), tr, stockLedgerSpec(t), spocktrace.Options{
		Model: "conserved",
	})
	if err != nil {
		t.Fatalf("unexpected protocol error: %v", err)
	}
	if report.ExitCode != spocktrace.ExitDiverges || report.Outcome.Kind != "diverges" {
		t.Fatalf("expected exit 14/diverges, got %d/%s", report.ExitCode, report.Outcome.Kind)
	}
	if report.Outcome.Line == nil || *report.Outcome.Line != 3 {
		t.Fatalf("expected divergence at line 3, got %v", report.Outcome.Line)
	}
}

func TestLostUnitExpectDoesNotMaskInvariantViolation(t *testing.T) {
	t.Parallel()
	w := &warehouse{free: 2, dropCredit: true}
	tr := spocktrace.NewTrace()
	_ = tr.Init(w.snapshot())
	w.reserve()
	_ = tr.Step("reserve", w.snapshot())
	w.cancel()
	_ = tr.Step("cancel", w.snapshot())

	report, err := spocktrace.Check(context.Background(), tr, stockLedgerSpec(t), spocktrace.Options{
		Model: "lost_unit",
	})
	if err != nil {
		t.Fatalf("unexpected protocol error: %v", err)
	}
	if report.ExitCode != spocktrace.ExitInvariant || report.Outcome.Kind != "invariant" {
		t.Fatalf("expected exit 12/invariant, got %d/%s", report.ExitCode, report.Outcome.Kind)
	}
}

func TestCoverageGateFailure(t *testing.T) {
	t.Parallel()
	w := &warehouse{free: 2}
	tr := spocktrace.NewTrace()
	_ = tr.Init(w.snapshot())
	w.reserve()
	_ = tr.Step("reserve", w.snapshot())

	report, err := spocktrace.Check(context.Background(), tr, stockLedgerSpec(t), spocktrace.Options{
		Model:             "conserved",
		RequireAllActions: true,
	})
	if err != nil {
		t.Fatalf("unexpected protocol error: %v", err)
	}
	if report.ExitCode != spocktrace.ExitCoverage || report.Outcome.Kind != "coverage" {
		t.Fatalf("expected exit 16/coverage, got %d/%s", report.ExitCode, report.Outcome.Kind)
	}
}

func TestSnapshotImmunityAndMissingBinary(t *testing.T) {
	t.Parallel()
	state := map[string]int{"free": 2, "held": 0}
	tr := spocktrace.NewTrace()
	if err := tr.Init(state); err != nil {
		t.Fatal(err)
	}
	state["free"] = 999
	raw, err := tr.NDJSON()
	if err != nil {
		t.Fatal(err)
	}
	if string(raw) != "{\"state\":{\"free\":2,\"held\":0}}\n" {
		t.Fatalf("state mutation leaked into trace: %s", string(raw))
	}

	_, err = spocktrace.Check(context.Background(), tr, stockLedgerSpec(t), spocktrace.Options{
		Model:    "conserved",
		SpockBin: "/nonexistent/spock-binary",
	})
	var protoErr *spocktrace.ProtocolError
	if !errors.As(err, &protoErr) {
		t.Fatalf("expected ProtocolError for missing binary, got %T: %v", err, err)
	}
}
