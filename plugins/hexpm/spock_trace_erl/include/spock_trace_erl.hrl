-ifndef(SPOCK_TRACE_ERL_HRL).
-define(SPOCK_TRACE_ERL_HRL, true).

%% Assert that Trace conforms to Spec with Opts inside an EUnit test.
-define(assertConforms(Trace, Spec, Opts),
    (fun() ->
        case spock_trace_erl:check((Trace), (Spec), (Opts)) of
            {ok, __SpockReport} ->
                case spock_trace_erl:matches(__SpockReport) of
                    true ->
                        __SpockReport;
                    false ->
                        erlang:error({assertConforms, [
                            {module, ?MODULE},
                            {line, ?LINE},
                            {summary, spock_trace_erl:summary(__SpockReport)},
                            {report, __SpockReport}
                        ]})
                end;
            {error, __SpockErr} ->
                erlang:error({assertConforms, [
                    {module, ?MODULE},
                    {line, ?LINE},
                    {protocol_error, __SpockErr}
                ]})
        end
    end)()
).

-define(assertConforms(Trace, Spec), ?assertConforms(Trace, Spec, #{})).

-endif.
