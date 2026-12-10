-module(spock_trace_ffi).
-export([run/5]).

run(SpockBin, Args, Ndjson, TimeoutMs, ExpectedModel) ->
    case find_binary(SpockBin) of
        {error, Msg} ->
            {error, {protocol_error, Msg}};
        {ok, Bin} ->
            StrArgs = [unicode:characters_to_list(A) || A <- Args],
            case run_subprocess(Bin, StrArgs, Ndjson, TimeoutMs) of
                {error, Msg} ->
                    {error, {protocol_error, Msg}};
                {ok, Stdout, ExitCode} ->
                    parse_report(Stdout, ExitCode, ExpectedModel)
            end
    end.

find_binary(<<>>) ->
    case os:getenv("SPOCK_BIN") of
        false -> locate_on_path();
        "" -> locate_on_path();
        Path -> check_file(Path)
    end;
find_binary(Explicit) ->
    check_file(unicode:characters_to_list(Explicit)).

check_file(Path) ->
    Abs = filename:absname(Path),
    case filelib:is_regular(Abs) of
        true -> {ok, Abs};
        false -> {error, iolist_to_binary(["spock binary not found: ", Abs])}
    end.

locate_on_path() ->
    case os:find_executable("spock") of
        false ->
            {error, <<"spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)">>};
        Path ->
            {ok, Path}
    end.

run_subprocess(Bin, Args, Ndjson, TimeoutMs) ->
    TmpBase =
        case os:getenv("TMPDIR") of
            false -> "/tmp";
            "" -> "/tmp";
            Dir -> Dir
        end,
    Unique = integer_to_list(erlang:unique_integer([positive, monotonic])),
    TmpDir = filename:join(TmpBase, "spock_trace_gleam_" ++ Unique),
    ok = filelib:ensure_dir(filename:join(TmpDir, "x")),
    StdinFile = filename:join(TmpDir, "trace.ndjson"),
    StderrFile = filename:join(TmpDir, "stderr.log"),
    ok = file:write_file(StdinFile, Ndjson),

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
            {args, ["-c", Script, "spock_trace_gleam", StdinFile, StderrFile, Bin | Args]}
        ]),
        collect_port(Port, [], TimeoutMs)
    after
        _ = file:del_dir_r(TmpDir)
    end.

collect_port(Port, Acc, TimeoutMs) ->
    receive
        {Port, {data, Chunk}} ->
            collect_port(Port, [Chunk | Acc], TimeoutMs);
        {Port, {exit_status, Status}} ->
            {ok, iolist_to_binary(lists:reverse(Acc)), Status}
    after TimeoutMs ->
        try port_close(Port) catch _:_ -> ok end,
        {error, <<"spock trace timed out">>}
    end.

exit_for_kind(<<"matches">>) -> {ok, 0};
exit_for_kind(<<"invariant">>) -> {ok, 12};
exit_for_kind(<<"step_property">>) -> {ok, 13};
exit_for_kind(<<"diverges">>) -> {ok, 14};
exit_for_kind(<<"coverage">>) -> {ok, 16};
exit_for_kind(<<"error">>) -> {ok, 150};
exit_for_kind(_) -> error.

parse_report(Stdout, ExitCode, ExpectedModel) ->
    Trimmed = string:trim(Stdout),
    case Trimmed of
        <<>> ->
            {error, {protocol_error, <<"spock trace wrote no JSON report">>}};
        _ ->
            try json:decode(Trimmed) of
                #{<<"version">> := 1, <<"outcome">> := #{<<"kind">> := Kind} = Outcome} = Doc ->
                    case exit_for_kind(Kind) of
                        error ->
                            {error, {protocol_error, <<"unknown outcome kind">>}};
                        {ok, ExpectedExit} when ExitCode =/= ExpectedExit ->
                            {error, {protocol_error, <<"exit code disagrees with outcome kind">>}};
                        {ok, _} ->
                            ModelRaw = maps:get(<<"model">>, Doc, null),
                            ModelMismatch =
                                ExpectedModel =/= <<>> andalso Kind =/= <<"error">> andalso ModelRaw =/= ExpectedModel,
                            case ModelMismatch of
                                true ->
                                    {error, {protocol_error, <<"report model disagrees with requested model">>}};
                                false ->
                                    ModelOpt =
                                        case ModelRaw of
                                            M when is_binary(M) -> {some, M};
                                            _ -> none
                                        end,
                                    GleamOutcome = map_outcome(Kind, Outcome),
                                    {ok, {report,
                                        maps:get(<<"spec">>, Doc, <<>>),
                                        ModelOpt,
                                        GleamOutcome,
                                        maps:get(<<"states">>, Doc, 0),
                                        maps:get(<<"matched">>, Doc, 0),
                                        ExitCode}}
                            end
                    end;
                _ ->
                    {error, {protocol_error, <<"invalid spock trace report shape">>}}
            catch
                _:_ ->
                    {error, {protocol_error, <<"spock trace stdout is not valid JSON">>}}
            end
    end.

map_outcome(<<"matches">>, _) -> matches;
map_outcome(<<"diverges">>, O) -> {diverges, maps:get(<<"line">>, O, 0)};
map_outcome(<<"invariant">>, O) -> {invariant, maps:get(<<"name">>, O, <<>>), maps:get(<<"line">>, O, 0)};
map_outcome(<<"step_property">>, O) -> {step_property, maps:get(<<"name">>, O, <<>>), maps:get(<<"line">>, O, 0)};
map_outcome(<<"coverage">>, O) -> {coverage, maps:get(<<"errors">>, O, [])};
map_outcome(<<"error">>, O) -> {checker_error, maps:get(<<"message">>, O, <<>>)}.
