# Spock.Trace (.NET / NuGet)

Publishable NuGet library bridging xUnit / NUnit / MSTest and [`spock trace`](https://github.com/leostera/spock). Zero runtime dependencies beyond `System.Text.Json`.

## Install

```sh
dotnet add package Spock.Trace --version 0.15.0
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `SpockTraceOptions.SpockBin`.

## Usage

```csharp
using Spock.Trace;
using Xunit;

public class WarehouseTests
{
    [Fact]
    public void WarehouseConforms()
    {
        var trace = new Trace(new { free = 2, held = 0 });
        trace.Step("reserve", new { free = 1, held = 1 }, Array.Empty<object?>());
        trace.Step("cancel", new { free = 2, held = 0 }, Array.Empty<object?>());

        SpockTrace.AssertConforms(trace, "specs/stock_ledger.spock", new SpockTraceOptions
        {
            Model = "conserved",
            RequireAllActions = true,
            RequireAllFields = true,
            MaxStutters = 0,
        });
    }
}
```
