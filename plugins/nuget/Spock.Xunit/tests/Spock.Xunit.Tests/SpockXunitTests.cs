using Spock.Xunit;
using Xunit;

namespace Spock.Xunit.Tests;

public sealed class SpockXunitTests
{
    private static readonly string SpecPath = Path.GetFullPath(
        Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "..", "..", "..", "examples", "stock_ledger.spock"));

    private sealed class Warehouse(int initialFree, bool dropCredit = false)
    {
        public int Free { get; private set; } = initialFree;
        public int Held { get; private set; }

        public object Snapshot() => new { free = Free, held = Held };

        public void Reserve()
        {
            Free--;
            Held++;
        }

        public void Cancel()
        {
            Held--;
            if (!dropCredit) Free++;
        }
    }

    [Fact]
    public void HealthyRunConforms()
    {
        var w = new Warehouse(2);
        var trace = new Trace(w.Snapshot());
        w.Reserve();
        trace.Step("reserve", w.Snapshot(), Array.Empty<object?>());
        w.Cancel();
        trace.Step("cancel", w.Snapshot(), Array.Empty<object?>());

        var tracker = new CoverageTracker();
        var report = SpockTrace.AssertConforms(trace, SpecPath, new SpockTraceOptions
        {
            Model = "conserved",
            RequireAllActions = true,
            RequireAllFields = true,
            MaxStutters = 0,
            Coverage = tracker,
        });

        Assert.True(report.Matches);
        Assert.Equal(3, report.Matched);
        Assert.Equal(3, report.States);
        tracker.AssertCoverage(new CoverageRequirement
        {
            RequireAllActions = true,
            RequireAllFields = true,
            MaxStutters = 0,
        });
    }

    [Fact]
    public void DroppedCreditDivergesAtLine3()
    {
        var w = new Warehouse(2, dropCredit: true);
        var trace = new Trace(w.Snapshot());
        w.Reserve();
        trace.Step("reserve", w.Snapshot(), Array.Empty<object?>());
        w.Cancel();
        trace.Step("cancel", w.Snapshot(), Array.Empty<object?>());

        var report = SpockTrace.Check(trace, SpecPath, new SpockTraceOptions { Model = "conserved" });
        Assert.Equal(14, report.ExitCode);
        Assert.Equal("diverges", report.Outcome.Kind);
        Assert.Equal(3, report.Outcome.Line);
        Assert.Equal(2, report.Matched);

        Assert.Throws<SpockConformanceException>(() =>
            SpockTrace.AssertConforms(trace, SpecPath, new SpockTraceOptions { Model = "conserved" }));
    }

    [Fact]
    public void LostUnitExpectDoesNotMaskInvariantViolation()
    {
        var w = new Warehouse(2, dropCredit: true);
        var trace = new Trace(w.Snapshot());
        w.Reserve();
        trace.Step("reserve", w.Snapshot(), Array.Empty<object?>());
        w.Cancel();
        trace.Step("cancel", w.Snapshot(), Array.Empty<object?>());

        var report = SpockTrace.Check(trace, SpecPath, new SpockTraceOptions { Model = "lost_unit" });
        Assert.Equal(12, report.ExitCode);
        Assert.Equal("invariant", report.Outcome.Kind);
        Assert.Equal(3, report.Outcome.Line);
    }

    [Fact]
    public void CoverageGateFailureProducesExit16()
    {
        var w = new Warehouse(2);
        var trace = new Trace(w.Snapshot());
        w.Reserve();
        trace.Step("reserve", w.Snapshot(), Array.Empty<object?>());

        var report = SpockTrace.Check(trace, SpecPath, new SpockTraceOptions
        {
            Model = "conserved",
            RequireAllActions = true,
        });
        Assert.Equal(16, report.ExitCode);
        Assert.Equal("coverage", report.Outcome.Kind);
    }

    [Fact]
    public void MissingBinaryThrowsProtocolException()
    {
        var trace = new Trace(new { free = 2, held = 0 });
        Assert.Throws<SpockProtocolException>(() =>
            SpockTrace.Check(trace, SpecPath, new SpockTraceOptions
            {
                Model = "conserved",
                SpockBin = "/nonexistent/spock-binary",
            }));
    }
}
