%%%-------------------------------------------------------------------
%%% @doc Trace recorder and `spock trace --json` client for Erlang/OTP 27+.
%%% Zero external runtime dependencies (uses stdlib `json`).
%%% @end
%%%-------------------------------------------------------------------
-module(spock_trace_erl).

-export([
    new/0,
    new/1,
    init/2,
    step/3,
    step/4,
    observe/2,
    length/1,
    to_ndjson/1,
    find_binary/0,
    find_binary/1,
    check/2,
    check/3,
    assert_conforms/2,
    assert_conforms/3,
    matches/1,
    summary/1
]).

-export_type([trace/0, options/0, report/0]).

-opaque trace() :: {spock_trace, [binary()]}.

-type options() :: #{
    model => binary() | string(),
    root => binary() | string(),
    spock_bin => binary() | string(),
    max_states => pos_integer(),
    timeout => pos_integer(),
    require_all_actions => boolean(),
    require_actions => [binary() | string()],
    require_all_fields => boolean(),
    require_fields => [binary() | string()],
    max_stutters => non_neg_integer()
}.

-type report() :: #{
    version := 1,
    spec := binary(),
    model := binary() | null,
    trace := binary(),
    outcome := map(),
    states := non_neg_integer(),
    matched := non_neg_integer(),
    most := non_neg_integer(),
    generated := non_neg_integer(),
    seconds := number(),
    behavior := [map()],
    coverage => map() | null,
    exit_code := integer()
}.

-define(DEFAULT_TIMEOUT_MS, 30000).
-define(MAX_STDOUT_BYTES, 4194304).

%%====================================================================
%% Trace Builder API
%%====================================================================

-spec new() -> trace().
new() ->
    {spock_trace, []}.

-spec new(map()) -> trace().
new(InitialState) when is_map(InitialState) ->
    init(new(), InitialState).

-spec init(trace(), map()) -> trace().
init({spock_trace, []}, State) when is_map(State) ->
    {spock_trace, [encode_line(#{<<"state">> => State})]};
init({spock_trace, _}, _) ->
    error({badarg, "init/2 must be called before any step or observe"}).

-spec step(trace(), binary() | string(), map()) -> trace().
step(Trace, Action, State) ->
    step(Trace, Action, State, undefined).

-spec step(trace(), binary() | string(), map(), [term()] | undefined) -> trace().
step({spock_trace, Lines}, Action, State, Args) when is_map(State) ->
    ActionBin = to_bin(Action),
    case ActionBin of
        <<>> -> error({badarg, "action name must not be empty"});
        _ -> ok
    end,
    Rec =
        case Args of
            undefined ->
                #{<<"action">> => ActionBin, <<"state">> => State};
            List when is_list(List) ->
                #{<<"action">> => ActionBin, <<"args">> => List, <<"state">> => State};
            _ ->
                error({badarg, "args must be a list or undefined"})
        end,
    {spock_trace, [encode_line(Rec) | Lines]}.

-spec observe(trace(), map()) -> trace().
observe({spock_trace, Lines}, State) when is_map(State) ->
    {spock_trace, [encode_line(#{<<"state">> => State}) | Lines]}.

-spec length(trace()) -> non_neg_integer().
length({spock_trace, Lines}) ->
    erlang:length(Lines).

-spec to_ndjson(trace()) -> binary().
to_ndjson({spock_trace, []}) ->
    <<>>;
to_ndjson({spock_trace, Lines}) ->
    Ordered = lists:reverse(Lines),
    iolist_to_binary([[L, $\n] || L <- Ordered]).

%%====================================================================
%% Runner & Report API
%%====================================================================

-spec find_binary() -> {ok, string()} | {error, {protocol_error, string()}}.
find_binary() ->
    find_binary(undefined).

-spec find_binary(string() | binary() | undefined) ->
    {ok, string()} | {error, {protocol_error, string()}}.
find_binary(Explicit) ->
    Candidate =
        case Explicit of
            undefined -> os:getenv("SPOCK_BIN");
            "" -> os:getenv("SPOCK_BIN");
            <<>> -> os:getenv("SPOCK_BIN");
            Val -> to_str(Val)
        end,
    case Candidate of
        false ->
            locate_on_path();
        "" ->
            locate_on_path();
        Path ->
            Abs = filename:absname(Path),
            case filelib:is_regular(Abs) of
                true -> {ok, Abs};
                false -> {error, {protocol_error, "spock binary not found: " ++ Abs}}
            end
    end.

-spec check(trace() | binary(), string() | binary()) ->
    {ok, report()} | {error, {protocol_error, term()}}.
check(Trace, Spec) ->
    check(Trace, Spec, #{}).

-spec check(trace() | binary(), string() | binary(), options()) ->
    {ok, report()} | {error, {protocol_error, term()}}.
check(Trace, Spec, Opts) when is_map(Opts) ->
    Ndjson =
        case Trace of
            {spock_trace, _} -> to_ndjson(Trace);
            Bin when is_binary(Bin) -> Bin
        end,
    case string:trim(Ndjson) of
        <<>> ->
            {error, {protocol_error, "cannot check an empty trace"}};
        _ ->
            case find_binary(maps:get(spock_bin, Opts, undefined)) of
                {error, Err} ->
                    {error, Err};
                {ok, SpockBin} ->
                    SpecAbs = filename:absname(to_str(Spec)),
                    case run_subprocess(SpockBin, SpecAbs, Ndjson, Opts) of
                        {error, Err} ->
                            {error, Err};
                        {ok, Stdout, Stderr, ExitCode} ->
                            ExpectedModel =
                                case maps:get(model, Opts, undefined) of
                                    undefined -> undefined;
                                    M -> to_bin(M)
                                end,
                            parse_report(Stdout, Stderr, ExitCode, ExpectedModel)
                    end
            end
    end.

-spec assert_conforms(trace() | binary(), string() | binary()) -> report().
assert_conforms(Trace, Spec) ->
    assert_conforms(Trace, Spec, #{}).

-spec assert_conforms(trace() | binary(), string() | binary(), options()) -> report().
assert_conforms(Trace, Spec, Opts) ->
    case check(Trace, Spec, Opts) of
        {ok, Report} ->
            case matches(Report) of
                true -> Report;
                false -> error({spock_conformance_error, summary(Report), Report})
            end;
        {error, Err} ->
            error(Err)
    end.

-spec matches(report()) -> boolean().
matches(#{outcome := #{<<"kind">> := <<"matches">>}, exit_code := 0}) ->
    true;
matches(_) ->
    false.

-spec summary(report()) -> binary().
summary(#{spec := Spec, model := Model, outcome := Outcome, matched := Matched, states := States} = Report) ->
    Label =
        case Model of
            M when is_binary(M), byte_size(M) > 0 ->
                iolist_to_binary([Spec, <<" (model ">>, M, <<")">>]);
            _ ->
                Spec
        end,
    Kind = maps:get(<<"kind">>, Outcome, <<"unknown">>),
    Line = maps:get(<<"line">>, Outcome, 0),
    case Kind of
        <<"matches">> ->
            iolist_to_binary(io_lib:format("trace conforms to ~s (~p/~p states)", [Label, Matched, States]));
        <<"diverges">> ->
            iolist_to_binary(io_lib:format("trace diverges from ~s at line ~p (~p/~p states matched)", [Label, Line, Matched, States]));
        <<"invariant">> ->
            Name = maps:get(<<"name">>, Outcome, <<>>),
            iolist_to_binary(io_lib:format("trace violates invariant ~p in ~s at line ~p (~p/~p states)", [Name, Label, Line, Matched, States]));
        <<"step_property">> ->
            Name = maps:get(<<"name">>, Outcome, <<>>),
            iolist_to_binary(io_lib:format("trace violates step property ~p in ~s at line ~p (~p/~p states)", [Name, Label, Line, Matched, States]));
        <<"coverage">> ->
            Errs = lists:join(<<"; ">>, maps:get(<<"errors">>, Outcome, [])),
            iolist_to_binary([<<"trace failed coverage gates for ">>, Label, <<": ">>, Errs]);
        <<"error">> ->
            Msg = maps:get(<<"message">>, Outcome, <<>>),
            iolist_to_binary([<<"spock trace error for ">>, Label, <<": ">>, Msg]);
        _ ->
            Exit = maps:get(exit_code, Report, -1),
            iolist_to_binary(io_lib:format("spock trace outcome ~p (exit ~p)", [Kind, Exit]))
    end.

%%====================================================================
%% Internal Helpers
%%====================================================================

encode_line(Map) ->
    iolist_to_binary(json:encode(Map)).

to_bin(B) when is_binary(B) -> B;
to_bin(S) when is_list(S) -> unicode:characters_to_binary(S).

to_str(S) when is_list(S) -> S;
to_str(B) when is_binary(B) -> unicode:characters_to_list(B).

locate_on_path() ->
    case os:find_executable("spock") of
        false ->
            {error, {protocol_error,
                "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)"}};
        Path ->
            {ok, Path}
    end.

build_args(SpecAbs, Opts) ->
    Base = ["trace", SpecAbs, "-"],
    A1 = maybe_opt(Base, "--model", maps:get(model, Opts, undefined)),
    A2 =
        case maps:get(root, Opts, undefined) of
            undefined -> A1;
            Root -> A1 ++ ["--root", filename:absname(to_str(Root))]
        end,
    A3 = maybe_int_opt(A2, "--max-states", maps:get(max_states, Opts, undefined)),
    A4 = maybe_flag(A3, "--require-all-actions", maps:get(require_all_actions, Opts, false)),
    A5 = maybe_csv_opt(A4, "--require-actions", maps:get(require_actions, Opts, [])),
    A6 = maybe_flag(A5, "--require-all-fields", maps:get(require_all_fields, Opts, false)),
    A7 = maybe_csv_opt(A6, "--require-fields", maps:get(require_fields, Opts, [])),
    A8 = maybe_int_opt(A7, "--max-stutters", maps:get(max_stutters, Opts, undefined)),
    A8 ++ ["--json"].

maybe_opt(Args, _Flag, undefined) -> Args;
maybe_opt(Args, Flag, Val) -> Args ++ [Flag, to_str(Val)].

maybe_int_opt(Args, _Flag, undefined) -> Args;
maybe_int_opt(Args, Flag, Val) -> Args ++ [Flag, integer_to_list(Val)].

maybe_flag(Args, Flag, true) -> Args ++ [Flag];
maybe_flag(Args, _Flag, _) -> Args.

maybe_csv_opt(Args, _Flag, []) -> Args;
maybe_csv_opt(Args, Flag, List) ->
    Joined = string:join([to_str(X) || X <- List], ","),
    Args ++ [Flag, Joined].

run_subprocess(Bin, SpecAbs, Ndjson, Opts) ->
    Timeout = maps:get(timeout, Opts, ?DEFAULT_TIMEOUT_MS),
    TmpBase =
        case os:getenv("TMPDIR") of
            false -> "/tmp";
            "" -> "/tmp";
            Dir -> Dir
        end,
    Unique = integer_to_list(erlang:unique_integer([positive, monotonic])),
    TmpDir = filename:join(TmpBase, "spock_trace_erl_" ++ Unique),
    ok = filelib:ensure_dir(filename:join(TmpDir, "x")),
    StdinFile = filename:join(TmpDir, "trace.ndjson"),
    StderrFile = filename:join(TmpDir, "stderr.log"),
    ok = file:write_file(StdinFile, Ndjson),

    Args = build_args(SpecAbs, Opts),
    Sh =
        case os:find_executable("sh") of
            false -> "/bin/sh";
            Found -> Found
        end,
    Script = "stdin=\"$1\"; stderr=\"$2\"; bin=\"$3\"; shift 3; exec \"$bin\" \"$@\" <\"$stdin\" 2>\"$stderr\"",
    try
        Port = open_port({spawn_executable, Sh}, [
            binary,
            exit_status,
            hide,
            {env, [{"NO_COLOR", "1"}]},
            {args, ["-c", Script, "spock_trace_erl", StdinFile, StderrFile, Bin | Args]}
        ]),
        case collect_port(Port, [], 0, Timeout) of
            {ok, Stdout, ExitCode} ->
                Stderr =
                    case file:read_file(StderrFile) of
                        {ok, ErrBin} -> ErrBin;
                        _ -> <<>>
                    end,
                {ok, Stdout, Stderr, ExitCode};
            {error, Reason} ->
                {error, {protocol_error, Reason}}
        end
    after
        _ = file:del_dir_r(TmpDir)
    end.

collect_port(Port, Acc, Size, Timeout) ->
    receive
        {Port, {data, Chunk}} ->
            NewSize = Size + byte_size(Chunk),
            case NewSize > ?MAX_STDOUT_BYTES of
                true ->
                    safe_close(Port),
                    {error, "spock trace stdout exceeded limit"};
                false ->
                    collect_port(Port, [Chunk | Acc], NewSize, Timeout)
            end;
        {Port, {exit_status, Status}} ->
            {ok, iolist_to_binary(lists:reverse(Acc)), Status}
    after Timeout ->
        safe_close(Port),
        {error, io_lib:format("spock trace timed out after ~pms", [Timeout])}
    end.

safe_close(Port) ->
    try
        port_close(Port)
    catch
        _:_ -> ok
    end.

exit_for_kind(<<"matches">>) -> {ok, 0};
exit_for_kind(<<"invariant">>) -> {ok, 12};
exit_for_kind(<<"step_property">>) -> {ok, 13};
exit_for_kind(<<"diverges">>) -> {ok, 14};
exit_for_kind(<<"coverage">>) -> {ok, 16};
exit_for_kind(<<"error">>) -> {ok, 150};
exit_for_kind(_) -> error.

parse_report(Stdout, Stderr, ExitCode, ExpectedModel) ->
    Trimmed = string:trim(Stdout),
    case Trimmed of
        <<>> ->
            {error, {protocol_error, {no_json_report, ExitCode, string:trim(Stderr)}}};
        _ ->
            try json:decode(Trimmed) of
                #{<<"version">> := 1, <<"outcome">> := #{<<"kind">> := Kind} = Outcome} = Doc
                  when is_binary(Kind) ->
                    case exit_for_kind(Kind) of
                        error ->
                            {error, {protocol_error, {unknown_outcome, Kind}}};
                        {ok, ExpectedExit} when ExitCode =/= ExpectedExit ->
                            {error, {protocol_error, {exit_mismatch, ExitCode, Kind, ExpectedExit}}};
                        {ok, _} ->
                            Model = maps:get(<<"model">>, Doc, null),
                            case ExpectedModel =/= undefined andalso Kind =/= <<"error">> andalso Model =/= ExpectedModel of
                                true ->
                                    {error, {protocol_error, {model_mismatch, Model, ExpectedModel}}};
                                false ->
                                    {ok, #{
                                        version => 1,
                                        spec => maps:get(<<"spec">>, Doc, <<>>),
                                        model => Model,
                                        trace => maps:get(<<"trace">>, Doc, <<>>),
                                        outcome => Outcome,
                                        states => maps:get(<<"states">>, Doc, 0),
                                        matched => maps:get(<<"matched">>, Doc, 0),
                                        most => maps:get(<<"most">>, Doc, 0),
                                        generated => maps:get(<<"generated">>, Doc, 0),
                                        seconds => maps:get(<<"seconds">>, Doc, 0.0),
                                        behavior => maps:get(<<"behavior">>, Doc, []),
                                        coverage => maps:get(<<"coverage">>, Doc, null),
                                        exit_code => ExitCode
                                    }}
                            end
                    end;
                _ ->
                    {error, {protocol_error, {invalid_report_shape, ExitCode}}}
            catch
                error:Reason ->
                    {error, {protocol_error, {invalid_json, Reason, ExitCode}}}
            end
    end.
