-module(spock_trace_erl_tests).

-include_lib("eunit/include/eunit.hrl").
-include("spock_trace_erl.hrl").

spec_path() ->
    {ok, Cwd} = file:get_cwd(),
    filename:absname(filename:join([Cwd, "..", "..", "..", "examples", "stock_ledger.spock"])).

reserve(#{free := F, held := H}) -> #{free => F - 1, held => H + 1}.
cancel(#{free := F, held := H}, false) -> #{free => F + 1, held => H - 1};
cancel(#{free := F, held := H}, true) -> #{free => F, held => H - 1}.

healthy_run_conforms_test() ->
    S0 = #{free => 2, held => 0},
    S1 = reserve(S0),
    S2 = cancel(S1, false),
    T0 = spock_trace_erl:new(S0),
    T1 = spock_trace_erl:step(T0, <<"reserve">>, S1, []),
    T2 = spock_trace_erl:step(T1, <<"cancel">>, S2, []),

    Report = ?assertConforms(T2, spec_path(), #{
        model => <<"conserved">>,
        require_all_actions => true,
        require_all_fields => true,
        max_stutters => 0
    }),
    ?assertEqual(3, maps:get(matched, Report)),
    ?assertEqual(3, maps:get(states, Report)).

dropped_credit_diverges_at_line_3_test() ->
    S0 = #{free => 2, held => 0},
    S1 = reserve(S0),
    S2 = cancel(S1, true),
    T0 = spock_trace_erl:new(S0),
    T1 = spock_trace_erl:step(T0, <<"reserve">>, S1, []),
    T2 = spock_trace_erl:step(T1, <<"cancel">>, S2, []),

    {ok, Report} = spock_trace_erl:check(T2, spec_path(), #{model => <<"conserved">>}),
    ?assertEqual(14, maps:get(exit_code, Report)),
    Outcome = maps:get(outcome, Report),
    ?assertEqual(<<"diverges">>, maps:get(<<"kind">>, Outcome)),
    ?assertEqual(3, maps:get(<<"line">>, Outcome)),
    ?assertEqual(2, maps:get(matched, Report)),
    ?assertError({spock_conformance_error, _, _},
        spock_trace_erl:assert_conforms(T2, spec_path(), #{model => <<"conserved">>})).

lost_unit_expect_does_not_mask_invariant_violation_test() ->
    S0 = #{free => 2, held => 0},
    S1 = reserve(S0),
    S2 = cancel(S1, true),
    T0 = spock_trace_erl:new(S0),
    T1 = spock_trace_erl:step(T0, <<"reserve">>, S1, []),
    T2 = spock_trace_erl:step(T1, <<"cancel">>, S2, []),

    {ok, Report} = spock_trace_erl:check(T2, spec_path(), #{model => <<"lost_unit">>}),
    ?assertEqual(12, maps:get(exit_code, Report)),
    Outcome = maps:get(outcome, Report),
    ?assertEqual(<<"invariant">>, maps:get(<<"kind">>, Outcome)),
    ?assertEqual(3, maps:get(<<"line">>, Outcome)).

coverage_gate_failure_test() ->
    S0 = #{free => 2, held => 0},
    S1 = reserve(S0),
    T0 = spock_trace_erl:new(S0),
    T1 = spock_trace_erl:step(T0, <<"reserve">>, S1, []),

    {ok, Report} = spock_trace_erl:check(T1, spec_path(), #{
        model => <<"conserved">>,
        require_all_actions => true
    }),
    ?assertEqual(16, maps:get(exit_code, Report)),
    ?assertEqual(<<"coverage">>, maps:get(<<"kind">>, maps:get(outcome, Report))).

missing_binary_returns_protocol_error_test() ->
    T = spock_trace_erl:new(#{free => 2, held => 0}),
    ?assertMatch(
        {error, {protocol_error, _}},
        spock_trace_erl:check(T, spec_path(), #{
            model => <<"conserved">>,
            spock_bin => "/nonexistent/spock-binary"
        })
    ).
