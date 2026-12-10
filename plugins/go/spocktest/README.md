# spocktest (Go)

Go module bridging `go test` (`testing.TB`) and [`spock trace`](https://github.com/leostera/spock).

## Install

```sh
go get github.com/leostera/spock/plugins/go/spocktest@v0.15.0
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `Options.SpockBin`.

## Usage

```go
package mypkg_test

import (
	"testing"

	"github.com/leostera/spock/plugins/go/spocktest"
)

func TestWarehouseConforms(t *testing.T) {
	tr := spocktest.NewTrace()
	_ = tr.Init(map[string]any{"free": 2, "held": 0})
	_ = tr.Step("reserve", map[string]any{"free": 1, "held": 1})
	_ = tr.Step("cancel", map[string]any{"free": 2, "held": 0})

	spocktest.AssertConforms(t, tr, "specs/stock_ledger.spock", spocktest.Options{
		Model:             "conserved",
		RequireAllActions: true,
		RequireAllFields:  true,
		MaxStutters:       spocktest.IntPtr(0),
	})
}
```
