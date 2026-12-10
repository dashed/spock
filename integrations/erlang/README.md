# spock_trace_erl (Erlang / OTP 27+)

Publishable Hex/rebar3 library bridging EUnit and [`spock trace`](https://github.com/leostera/spock). Zero runtime dependencies (uses OTP 27+ stdlib `json`).

## Install

Add `spock_trace_erl` to your `test` profile in `rebar.config`:

```erlang
{profiles, [
    {test, [
        {deps, [{spock_trace_erl, "0.15.0"}]}
    ]}
]}.
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `spock_bin`.

## Usage

```erlang
-include_lib("eunit/include/eunit.hrl").
-include_lib("spock_trace_erl/include/spock_trace_erl.hrl").

warehouse_conforms_test() ->
    T0 = spock_trace_erl:new(#{free => 2, held => 0}),
    T1 = spock_trace_erl:step(T0, <<"reserve">>, #{free => 1, held => 1}, []),
    T2 = spock_trace_erl:step(T1, <<"cancel">>, #{free => 2, held => 0}, []),

    ?assertConforms(T2, "specs/stock_ledger.spock", #{
        model => <<"conserved">>,
        require_all_actions => true,
        require_all_fields => true,
        max_stutters => 0
    }).
```
