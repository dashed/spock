-ifndef(EUNIT_SPOCK_HRL).
-define(EUNIT_SPOCK_HRL, true).

%% Assert that Trace conforms to Spec with Opts inside an EUnit test.
-define(assertConforms(Trace, Spec, Opts),
    (fun() ->
        case eunit_spock:check((Trace), (Spec), (Opts)) of
            {ok, __SpockReport} ->
                case eunit_spock:matches(__SpockReport) of
                    true ->
                        __SpockReport;
                    false ->
                        erlang:error({assertConforms, [
                            {module, ?MODULE},
                            {line, ?LINE},
                            {summary, eunit_spock:summary(__SpockReport)},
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
