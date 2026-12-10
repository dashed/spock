# spocktrace (Go)

Go module bridging `go test` and [`spock trace`](https://github.com/leostera/spock).

## Install

```sh
go get github.com/leostera/spock/plugins/go/spock-trace@v0.15.0
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `Options.SpockBin`.

## Usage

```go
package mypkg_test

import (
	"testing"

	spocktrace "github.com/leostera/spock/plugins/go/spock-trace"
)

func TestWarehouseConforms(t *testing.T) {
	tr := spocktrace.NewTrace()
	_ = tr.Init(map[string]any{"free": 2, "held": 0})
	_ = tr.Step("reserve", map[string]any{"free": 1, "held": 1})
	_ = tr.Step("cancel", map[string]any{"free": 2, "held": 0})

	spocktrace.AssertConforms(t, tr, "specs/stock_ledger.spock", spocktrace.Options{
		Model:             "conserved",
		RequireAllActions: true,
		RequireAllFields:  true,
		MaxStutters:       spocktrace.IntPtr(0),
	})
}
```
