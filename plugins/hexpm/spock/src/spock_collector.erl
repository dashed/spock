%%%-------------------------------------------------------------------
%%% @doc Process-scoped trace collector with `:telemetry` integration
%%% and `$callers` / `:parent` async test isolation.
%%% @end
%%%-------------------------------------------------------------------
-module(spock_collector).

-export([
    start/1,
    finish/1,
    emit/2,
    emit/3,
    emit/4,
    handle_telemetry/4,
    find_collector/1
]).

-define(TABLE, spock_collectors).
-define(MAX_ANCESTOR_HOPS, 16).

-type handle() :: #{
    owner := pid(),
    collector := pid(),
    handler_id := term() | undefined
}.

%% Start a process-scoped collector for the current test process.
%% Spawned unlinked (with a monitor on `Owner`) so callbacks like ExUnit's
%% `on_exit` can still read the collected trace after `Owner` terminates.
-spec start(map()) -> handle().
start(Opts) when is_map(Opts) ->
    ensure_table(),
    Owner = self(),
    Collector = spawn(fun() ->
        OwnerMon = monitor(process, Owner),
        loop([], OwnerMon, false)
    end),
    put('$spock_collector', Collector),
    ets:insert(?TABLE, {Owner, Collector}),
    HandlerId = maybe_attach_telemetry(Collector, Opts),
    #{
        owner => Owner,
        collector => Collector,
        handler_id => HandlerId
    }.

%% Detach telemetry, unregister the collector, and return collected lines
%% in chronological order. If the owning test crashed and terminated the
%% collector process, returns `aborted` immediately.
-spec finish(handle()) -> [binary()] | aborted.
finish(#{owner := Owner, collector := Collector, handler_id := HandlerId}) ->
    maybe_detach_telemetry(HandlerId),
    erase('$spock_collector'),
    try ets:delete(?TABLE, Owner) catch _:_ -> ok end,
    MRef = monitor(process, Collector),
    Ref = make_ref(),
    Collector ! {finish, self(), Ref},
    receive
        {spock_lines, Ref, Lines} ->
            demonitor(MRef, [flush]),
            Lines;
        {'DOWN', MRef, process, Collector, _Reason} ->
            aborted
    after 5000 ->
        demonitor(MRef, [flush]),
        exit(Collector, kill),
        []
    end.

%% Emit a trace observation from production or test code.
%% When the `:telemetry` application is running, emits via `telemetry:execute/3`
%% (so both normal telemetry consumers and Spock's scoped collector see it).
%% Otherwise delivers directly to any active scoped collector (no-op in prod).
-spec emit(init | observe, map()) -> ok.
emit(Kind, State) when (Kind =:= init orelse Kind =:= observe) andalso is_map(State) ->
    case telemetry_running() of
        true ->
            telemetry:execute([spock, Kind], #{}, State),
            ok;
        false ->
            deliver_local(Kind, undefined, undefined, State)
    end.

-spec emit(step, binary() | string() | atom(), map()) -> ok.
emit(step, Action, State) when is_map(State) ->
    emit(step, Action, undefined, State).

-spec emit(step, binary() | string() | atom(), [term()] | undefined, map()) -> ok.
emit(step, Action, Args, State) when is_map(State) ->
    ActionBin = to_bin(Action),
    case telemetry_running() of
        true ->
            Meta0 = #{action => ActionBin, state => State},
            Meta =
                case Args of
                    undefined -> Meta0;
                    List when is_list(List) -> Meta0#{args => List}
                end,
            telemetry:execute([spock, step], #{}, Meta),
            ok;
        false ->
            deliver_local(step, ActionBin, Args, State)
    end.

%% Telemetry handler callback. Runs synchronously in the emitting process,
%% so `self()` and `$callers` / `parent` identify the owning async test.
-spec handle_telemetry([atom()], map(), map(), map()) -> ok.
handle_telemetry(Event, Measurements, Metadata, #{collector := Collector} = Config) ->
    case find_collector(self()) of
        {ok, Collector} ->
            case map_event(Event, Measurements, Metadata, Config) of
                ignore ->
                    ok;
                {init, State} when is_map(State) ->
                    push(Collector, encode_state(State));
                {observe, State} when is_map(State) ->
                    push(Collector, encode_state(State));
                {step, Action, State} when is_map(State) ->
                    push(Collector, encode_step(to_bin(Action), undefined, State));
                {step, Action, Args, State} when is_map(State) ->
                    push(Collector, encode_step(to_bin(Action), Args, State))
            end;
        _ ->
            ok
    end.

%% Resolve the owning test's collector PID for `Pid` by checking:
%% 1. `Pid`'s own process dictionary (`$spock_collector`) or ETS entry
%% 2. OTP `$callers` chain (Task, GenServer.start_link, start_supervised!, etc.)
%% 3. OTP 25+ `process_info(P, parent)` ancestor chain
-spec find_collector(pid()) -> {ok, pid()} | none.
find_collector(Pid) when Pid =:= self() ->
    case get('$spock_collector') of
        Collector when is_pid(Collector) ->
            {ok, Collector};
        _ ->
            find_in_ancestors(Pid)
    end;
find_collector(Pid) ->
    find_in_ancestors(Pid).

%%====================================================================
%% Internal Helpers
%%====================================================================

ensure_table() ->
    case ets:whereis(?TABLE) of
        undefined ->
            try
                ets:new(?TABLE, [named_table, public, set, {read_concurrency, true}])
            catch
                error:badarg -> ok
            end;
        _ ->
            ok
    end.

loop(Acc, OwnerMon, OwnerDown) ->
    Timeout =
        case OwnerDown of
            true -> 60000;
            false -> infinity
        end,
    receive
        {push, Line} ->
            loop([Line | Acc], OwnerMon, OwnerDown);
        {finish, From, Ref} ->
            demonitor(OwnerMon, [flush]),
            From ! {spock_lines, Ref, lists:reverse(Acc)},
            ok;
        {'DOWN', OwnerMon, process, _Owner, _Reason} ->
            loop(Acc, OwnerMon, true)
    after Timeout ->
        ok
    end.

push(Collector, Line) ->
    Collector ! {push, Line},
    ok.

deliver_local(Kind, Action, Args, State) ->
    case find_collector(self()) of
        {ok, Collector} ->
            Line =
                case Kind of
                    init -> encode_state(State);
                    observe -> encode_state(State);
                    step -> encode_step(Action, Args, State)
                end,
            push(Collector, Line);
        none ->
            ok
    end.

find_in_ancestors(Pid) ->
    case ets:whereis(?TABLE) of
        undefined ->
            none;
        _ ->
            case lookup_pid(Pid) of
                {ok, C} ->
                    {ok, C};
                none ->
                    Callers = get_callers(Pid),
                    case lookup_list(Callers) of
                        {ok, C} -> {ok, C};
                        none -> walk_parents(Pid, ?MAX_ANCESTOR_HOPS)
                    end
            end
    end.

lookup_pid(Pid) ->
    case ets:lookup(?TABLE, Pid) of
        [{_, Collector}] -> {ok, Collector};
        [] -> none
    end.

lookup_list([]) ->
    none;
lookup_list([P | Rest]) ->
    case lookup_pid(P) of
        {ok, C} -> {ok, C};
        none -> lookup_list(Rest)
    end.

get_callers(Pid) when Pid =:= self() ->
    case get('$callers') of
        List when is_list(List) -> List;
        _ -> []
    end;
get_callers(Pid) ->
    case erlang:process_info(Pid, dictionary) of
        {dictionary, Dict} ->
            case lists:keyfind('$callers', 1, Dict) of
                {'$callers', List} when is_list(List) -> List;
                _ -> []
            end;
        _ ->
            []
    end.

walk_parents(_Pid, 0) ->
    none;
walk_parents(Pid, Hops) ->
    case erlang:process_info(Pid, parent) of
        {parent, Parent} when is_pid(Parent) ->
            case lookup_pid(Parent) of
                {ok, C} ->
                    {ok, C};
                none ->
                    case lookup_list(get_callers(Parent)) of
                        {ok, C} -> {ok, C};
                        none -> walk_parents(Parent, Hops - 1)
                    end
            end;
        _ ->
            none
    end.

telemetry_running() ->
    (whereis(telemetry_handler_table) =/= undefined orelse
        ets:whereis(telemetry_handler_table) =/= undefined) andalso
        code:ensure_loaded(telemetry) =:= {module, telemetry}.

maybe_attach_telemetry(Collector, Opts) ->
    case telemetry_running() of
        false ->
            undefined;
        true ->
            Events = resolve_events(Opts),
            HandlerId = {spock_collector, Collector, make_ref()},
            Config = #{
                collector => Collector,
                mapper => maps:get(map, Opts, undefined)
            },
            ok = telemetry:attach_many(HandlerId, Events, fun ?MODULE:handle_telemetry/4, Config),
            HandlerId
    end.

maybe_detach_telemetry(undefined) ->
    ok;
maybe_detach_telemetry(HandlerId) ->
    case telemetry_running() of
        true ->
            _ = telemetry:detach(HandlerId),
            ok;
        false ->
            ok
    end.

resolve_events(Opts) ->
    Builtins = [[spock, init], [spock, step], [spock, observe]],
    Extra =
        case maps:get(telemetry, Opts, undefined) of
            Events when is_list(Events), Events =/= [] ->
                case hd(Events) of
                    First when is_list(First) -> Events;
                    Atom when is_atom(Atom) -> [[Atom, init], [Atom, step], [Atom, observe]]
                end;
            Prefix when is_atom(Prefix), Prefix =/= undefined ->
                [[Prefix, init], [Prefix, step], [Prefix, observe]];
            _ ->
                Prefix = maps:get(telemetry_prefix, Opts, [spock]),
                PrefixList =
                    case Prefix of
                        A when is_atom(A) -> [A];
                        L when is_list(L) -> L
                    end,
                [PrefixList ++ [init], PrefixList ++ [step], PrefixList ++ [observe]]
        end,
    lists:usort(Builtins ++ Extra).

map_event([spock, Kind], _Measurements, Metadata, _Config)
  when Kind =:= init; Kind =:= step; Kind =:= observe ->
    default_map_event([spock, Kind], Metadata);
map_event(Event, Measurements, Metadata, #{mapper := Mapper}) when is_function(Mapper, 3) ->
    Mapper(Event, Measurements, Metadata);
map_event(Event, _Measurements, Metadata, _Config) ->
    default_map_event(Event, Metadata).

default_map_event(Event, Metadata) ->
    case lists:last(Event) of
        init ->
            State = extract_state(Metadata),
            {init, State};
        observe ->
            State = extract_state(Metadata),
            {observe, State};
        step ->
            Action = get_key(action, <<"action">>, Metadata),
            State = extract_step_state(Metadata),
            Args = get_key(args, <<"args">>, Metadata),
            case Action of
                undefined -> {observe, State};
                _ -> {step, Action, Args, State}
            end;
        ActionAtom when is_atom(ActionAtom) ->
            State = extract_state(Metadata),
            Args = get_key(args, <<"args">>, Metadata),
            {step, ActionAtom, Args, State}
    end.

extract_state(Metadata) ->
    case get_key(state, <<"state">>, Metadata) of
        S when is_map(S) -> strip_struct(S);
        _ -> strip_struct(Metadata)
    end.

extract_step_state(Metadata) ->
    case get_key(state, <<"state">>, Metadata) of
        S when is_map(S) ->
            strip_struct(S);
        _ ->
            Clean = maps:without([action, <<"action">>, args, <<"args">>], Metadata),
            strip_struct(Clean)
    end.

strip_struct(#{'__struct__' := _} = Map) ->
    maps:remove('__struct__', Map);
strip_struct(Map) ->
    Map.

get_key(AtomKey, BinKey, Map) ->
    case maps:find(AtomKey, Map) of
        {ok, Val} ->
            Val;
        error ->
            maps:get(BinKey, Map, undefined)
    end.

encode_state(State) ->
    iolist_to_binary(json:encode(#{<<"state">> => strip_struct(State)})).

encode_step(ActionBin, undefined, State) ->
    iolist_to_binary(json:encode(#{
        <<"action">> => ActionBin,
        <<"state">> => strip_struct(State)
    }));
encode_step(ActionBin, Args, State) ->
    iolist_to_binary(json:encode(#{
        <<"action">> => ActionBin,
        <<"args">> => Args,
        <<"state">> => strip_struct(State)
    })).

to_bin(B) when is_binary(B) -> B;
to_bin(A) when is_atom(A) -> atom_to_binary(A, utf8);
to_bin(S) when is_list(S) -> unicode:characters_to_binary(S).
