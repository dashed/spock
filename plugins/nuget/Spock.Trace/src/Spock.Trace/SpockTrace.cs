using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace Spock.Trace;

public sealed class SpockProtocolException : Exception
{
    public int? ExitCode { get; }
    public string Stderr { get; }

    public SpockProtocolException(string message, int? exitCode = null, string stderr = "")
        : base(message)
    {
        ExitCode = exitCode;
        Stderr = stderr;
    }
}

public sealed class SpockConformanceException : Exception
{
    public TraceReport? Report { get; }

    public SpockConformanceException(string message, TraceReport? report)
        : base(message)
    {
        Report = report;
    }
}

public sealed record CoverageSummary(
    IReadOnlyList<string> Actions,
    IReadOnlyList<string> LeafActions,
    IReadOnlyList<string> MissingActions,
    IReadOnlyList<string> ObservedFields,
    IReadOnlyList<string> SpecFields,
    IReadOnlyList<string> MissingFields,
    int Stutters);

public sealed record TraceOutcome(
    string Kind,
    int? Line,
    string? Name,
    IReadOnlyList<string> Errors,
    string? Message);

public sealed record TraceReport(
    int Version,
    string Spec,
    string? Model,
    string TracePath,
    TraceOutcome Outcome,
    int States,
    int Matched,
    int Most,
    long Generated,
    double Seconds,
    CoverageSummary? Coverage,
    int ExitCode)
{
    public bool Matches => Outcome.Kind == "matches" && ExitCode == 0;

    public string Summary()
    {
        var label = string.IsNullOrEmpty(Model) ? Spec : $"{Spec} (model {Model})";
        return Outcome.Kind switch
        {
            "matches" => $"trace conforms to {label} ({Matched}/{States} states)",
            "diverges" => $"trace diverges from {label} at line {Outcome.Line} ({Matched}/{States} states matched)",
            "invariant" => $"trace violates invariant \"{Outcome.Name}\" in {label} at line {Outcome.Line} ({Matched}/{States} states)",
            "step_property" => $"trace violates step property \"{Outcome.Name}\" in {label} at line {Outcome.Line} ({Matched}/{States} states)",
            "coverage" => $"trace failed coverage gates for {label}: {string.Join("; ", Outcome.Errors)}",
            "error" => $"spock trace error for {label}: {Outcome.Message}",
            _ => $"spock trace outcome \"{Outcome.Kind}\" (exit {ExitCode})",
        };
    }
}

public sealed record SpockTraceOptions
{
    public string? Model { get; init; }
    public string? Root { get; init; }
    public string? SpockBin { get; init; }
    public int? MaxStates { get; init; }
    public TimeSpan Timeout { get; init; } = TimeSpan.FromSeconds(30);
    public bool RequireAllActions { get; init; }
    public IReadOnlyList<string> RequireActions { get; init; } = Array.Empty<string>();
    public bool RequireAllFields { get; init; }
    public IReadOnlyList<string> RequireFields { get; init; } = Array.Empty<string>();
    public int? MaxStutters { get; init; }
    public CoverageTracker? Coverage { get; init; }
}

public static class SpockTrace
{
    private static readonly Dictionary<string, int> ExitForKind = new(StringComparer.Ordinal)
    {
        ["matches"] = 0,
        ["invariant"] = 12,
        ["step_property"] = 13,
        ["diverges"] = 14,
        ["coverage"] = 16,
        ["error"] = 150,
    };

    public static string FindBinary(string? explicitPath = null)
    {
        var candidate = !string.IsNullOrEmpty(explicitPath)
            ? explicitPath
            : Environment.GetEnvironmentVariable("SPOCK_BIN");

        if (!string.IsNullOrEmpty(candidate))
        {
            var full = Path.GetFullPath(candidate);
            if (!File.Exists(full))
            {
                throw new SpockProtocolException($"spock binary not found: {full}");
            }
            return full;
        }

        var exeName = OperatingSystem.IsWindows() ? "spock.exe" : "spock";
        var pathVar = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
        foreach (var dir in pathVar.Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            var full = Path.Combine(dir, exeName);
            if (File.Exists(full))
            {
                return full;
            }
        }
        throw new SpockProtocolException(
            "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)");
    }

    public static TraceReport Check(Trace trace, string spec, SpockTraceOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(trace);
        return CheckNdjson(trace.ToNdjson(), spec, options);
    }

    public static TraceReport CheckNdjson(string ndjson, string spec, SpockTraceOptions? options = null)
    {
        if (string.IsNullOrWhiteSpace(ndjson))
        {
            throw new SpockProtocolException("cannot check an empty trace");
        }
        var opts = options ?? new SpockTraceOptions();
        var bin = FindBinary(opts.SpockBin);
        var specPath = Path.GetFullPath(spec);

        var psi = new ProcessStartInfo
        {
            FileName = bin,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
            StandardInputEncoding = new UTF8Encoding(false),
            StandardOutputEncoding = new UTF8Encoding(false),
            StandardErrorEncoding = new UTF8Encoding(false),
        };
        psi.Environment["NO_COLOR"] = "1";

        psi.ArgumentList.Add("trace");
        psi.ArgumentList.Add(specPath);
        psi.ArgumentList.Add("-");
        if (!string.IsNullOrEmpty(opts.Model))
        {
            psi.ArgumentList.Add("--model");
            psi.ArgumentList.Add(opts.Model);
        }
        if (!string.IsNullOrEmpty(opts.Root))
        {
            psi.ArgumentList.Add("--root");
            psi.ArgumentList.Add(Path.GetFullPath(opts.Root));
        }
        if (opts.MaxStates is int maxStates)
        {
            psi.ArgumentList.Add("--max-states");
            psi.ArgumentList.Add(maxStates.ToString());
        }
        if (opts.RequireAllActions) psi.ArgumentList.Add("--require-all-actions");
        if (opts.RequireActions.Count > 0)
        {
            psi.ArgumentList.Add("--require-actions");
            psi.ArgumentList.Add(string.Join(",", opts.RequireActions));
        }
        if (opts.RequireAllFields) psi.ArgumentList.Add("--require-all-fields");
        if (opts.RequireFields.Count > 0)
        {
            psi.ArgumentList.Add("--require-fields");
            psi.ArgumentList.Add(string.Join(",", opts.RequireFields));
        }
        if (opts.MaxStutters is int maxStutters)
        {
            psi.ArgumentList.Add("--max-stutters");
            psi.ArgumentList.Add(maxStutters.ToString());
        }
        psi.ArgumentList.Add("--json");

        using var process = new Process { StartInfo = psi };
        try
        {
            if (!process.Start())
            {
                throw new SpockProtocolException("failed to start spock process");
            }
        }
        catch (Exception ex) when (ex is not SpockProtocolException)
        {
            throw new SpockProtocolException($"failed to start spock process: {ex.Message}");
        }

        var stdoutTask = process.StandardOutput.ReadToEndAsync();
        var stderrTask = process.StandardError.ReadToEndAsync();

        try
        {
            process.StandardInput.Write(ndjson);
        }
        catch (IOException)
        {
            // Child exited early on a spec or parse error; preserve its JSON report.
        }
        finally
        {
            process.StandardInput.Close();
        }

        var timeoutMs = (int)Math.Max(1, opts.Timeout.TotalMilliseconds);
        if (!process.WaitForExit(timeoutMs))
        {
            try { process.Kill(entireProcessTree: true); } catch { }
            throw new SpockProtocolException($"spock trace timed out after {opts.Timeout.TotalSeconds:0.#}s");
        }

        var stdout = stdoutTask.GetAwaiter().GetResult();
        var stderr = stderrTask.GetAwaiter().GetResult();
        var report = ParseReport(stdout, stderr, process.ExitCode, opts.Model);
        if (report.Matches && opts.Coverage is not null)
        {
            opts.Coverage.Record(report);
        }
        return report;
    }

    public static TraceReport AssertConforms(Trace trace, string spec, SpockTraceOptions? options = null)
    {
        var report = Check(trace, spec, options);
        if (!report.Matches)
        {
            throw new SpockConformanceException(report.Summary(), report);
        }
        return report;
    }

    private static TraceReport ParseReport(string stdout, string stderr, int exitCode, string? expectedModel)
    {
        var trimmed = stdout.Trim();
        var errText = stderr.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            var suffix = string.IsNullOrEmpty(errText) ? "" : $": {errText}";
            throw new SpockProtocolException(
                $"spock trace exited with status {exitCode} and wrote no JSON report{suffix}",
                exitCode,
                errText);
        }

        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(trimmed);
        }
        catch (JsonException ex)
        {
            throw new SpockProtocolException($"spock trace stdout is not valid JSON: {ex.Message}", exitCode, errText);
        }

        using (doc)
        {
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object ||
                !root.TryGetProperty("version", out var verEl) || verEl.GetInt32() != 1 ||
                !root.TryGetProperty("outcome", out var outEl) || outEl.ValueKind != JsonValueKind.Object ||
                !outEl.TryGetProperty("kind", out var kindEl) || kindEl.ValueKind != JsonValueKind.String)
            {
                throw new SpockProtocolException("spock trace report missing version 1 or outcome.kind", exitCode, errText);
            }

            var kind = kindEl.GetString()!;
            if (!ExitForKind.TryGetValue(kind, out var expectedExit))
            {
                throw new SpockProtocolException($"unknown outcome kind \"{kind}\"", exitCode, errText);
            }
            if (exitCode != expectedExit)
            {
                throw new SpockProtocolException(
                    $"exit {exitCode} disagrees with outcome \"{kind}\" (expected {expectedExit})",
                    exitCode,
                    errText);
            }

            var model = root.TryGetProperty("model", out var modelEl) && modelEl.ValueKind == JsonValueKind.String
                ? modelEl.GetString()
                : null;
            if (!string.IsNullOrEmpty(expectedModel) && kind != "error" && model != expectedModel)
            {
                throw new SpockProtocolException(
                    $"report model \"{model}\" disagrees with requested \"{expectedModel}\"",
                    exitCode,
                    errText);
            }

            int? line = outEl.TryGetProperty("line", out var lineEl) && lineEl.ValueKind == JsonValueKind.Number
                ? lineEl.GetInt32()
                : null;
            string? name = outEl.TryGetProperty("name", out var nameEl) && nameEl.ValueKind == JsonValueKind.String
                ? nameEl.GetString()
                : null;
            string? message = outEl.TryGetProperty("message", out var msgEl) && msgEl.ValueKind == JsonValueKind.String
                ? msgEl.GetString()
                : null;
            var errors = ReadStringArray(outEl, "errors");

            CoverageSummary? coverage = null;
            if (root.TryGetProperty("coverage", out var covEl) && covEl.ValueKind == JsonValueKind.Object)
            {
                coverage = new CoverageSummary(
                    ReadStringArray(covEl, "actions"),
                    ReadStringArray(covEl, "leaf_actions"),
                    ReadStringArray(covEl, "missing_actions"),
                    ReadStringArray(covEl, "observed_fields"),
                    ReadStringArray(covEl, "spec_fields"),
                    ReadStringArray(covEl, "missing_fields"),
                    covEl.TryGetProperty("stutters", out var stEl) ? stEl.GetInt32() : 0);
            }

            return new TraceReport(
                1,
                root.TryGetProperty("spec", out var specEl) ? specEl.GetString() ?? "" : "",
                model,
                root.TryGetProperty("trace", out var trEl) ? trEl.GetString() ?? "" : "",
                new TraceOutcome(kind, line, name, errors, message),
                root.TryGetProperty("states", out var statesEl) ? statesEl.GetInt32() : 0,
                root.TryGetProperty("matched", out var matchedEl) ? matchedEl.GetInt32() : 0,
                root.TryGetProperty("most", out var mostEl) ? mostEl.GetInt32() : 0,
                root.TryGetProperty("generated", out var genEl) ? genEl.GetInt64() : 0,
                root.TryGetProperty("seconds", out var secEl) ? secEl.GetDouble() : 0.0,
                coverage,
                exitCode);
        }
    }

    private static IReadOnlyList<string> ReadStringArray(JsonElement obj, string prop)
    {
        if (!obj.TryGetProperty(prop, out var arr) || arr.ValueKind != JsonValueKind.Array)
        {
            return Array.Empty<string>();
        }
        var list = new List<string>();
        foreach (var item in arr.EnumerateArray())
        {
            if (item.ValueKind == JsonValueKind.String)
            {
                list.Add(item.GetString()!);
            }
        }
        return list;
    }
}
