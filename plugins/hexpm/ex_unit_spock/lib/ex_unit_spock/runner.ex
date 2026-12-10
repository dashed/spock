defmodule ExUnitSpock.Runner do
  @moduledoc """
  Subprocess transport and v1 JSON report validator for `spock trace`.
  """

  alias ExUnitSpock.{ConformanceError, CoverageTracker, ProtocolError, Report, Trace}
  alias ExUnitSpock.Report.CoverageSummary

  @exit_for_kind %{
    "matches" => 0,
    "invariant" => 12,
    "step_property" => 13,
    "diverges" => 14,
    "coverage" => 16,
    "error" => 150
  }

  @spec find_binary(String.t() | nil) :: {:ok, String.t()} | {:error, ProtocolError.t()}
  def find_binary(explicit \\ nil) do
    candidate = explicit || System.get_env("SPOCK_BIN")

    cond do
      is_binary(candidate) and candidate != "" ->
        path = Path.expand(candidate)

        if File.regular?(path) do
          {:ok, path}
        else
          {:error, ProtocolError.exception(message: "spock binary not found: #{path}")}
        end

      found = System.find_executable("spock") ->
        {:ok, found}

      true ->
        {:error,
         ProtocolError.exception(
           message:
             "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)"
         )}
    end
  end

  @spec check(Trace.t() | String.t(), Path.t(), keyword()) ::
          {:ok, Report.t()} | {:error, ProtocolError.t()}
  def check(trace, spec, opts \\ []) do
    ndjson =
      case trace do
        %Trace{} -> Trace.to_ndjson(trace)
        raw when is_binary(raw) -> raw
      end

    if String.trim(ndjson) == "" do
      {:error, ProtocolError.exception(message: "cannot check an empty trace")}
    else
      with {:ok, bin} <- find_binary(Keyword.get(opts, :spock_bin)),
           {:ok, stdout, stderr, exit_code} <- run_subprocess(bin, Path.expand(spec), ndjson, opts),
           {:ok, report} <- parse_report(stdout, stderr, exit_code, Keyword.get(opts, :model)) do
        if Report.matches?(report) do
          case Keyword.get(opts, :coverage) do
            nil -> :ok
            tracker -> CoverageTracker.record(tracker, report)
          end
        end

        {:ok, report}
      end
    end
  end

  @spec assert_conforms!(Trace.t() | String.t(), Path.t(), keyword()) :: Report.t()
  def assert_conforms!(trace, spec, opts \\ []) do
    case check(trace, spec, opts) do
      {:ok, report} ->
        if Report.matches?(report) do
          report
        else
          raise ConformanceError, message: Report.summary(report), report: report
        end

      {:error, err} ->
        raise err
    end
  end

  defp build_args(spec_path, opts) do
    args = ["trace", spec_path, "-"]
    args = maybe_opt(args, "--model", Keyword.get(opts, :model))

    args =
      case Keyword.get(opts, :root) do
        nil -> args
        root -> args ++ ["--root", Path.expand(root)]
      end

    args = maybe_opt(args, "--max-states", Keyword.get(opts, :max_states))
    args = if Keyword.get(opts, :require_all_actions, false), do: args ++ ["--require-all-actions"], else: args

    args =
      case Keyword.get(opts, :require_actions, []) do
        [] -> args
        list -> args ++ ["--require-actions", Enum.join(list, ",")]
      end

    args = if Keyword.get(opts, :require_all_fields, false), do: args ++ ["--require-all-fields"], else: args

    args =
      case Keyword.get(opts, :require_fields, []) do
        [] -> args
        list -> args ++ ["--require-fields", Enum.join(list, ",")]
      end

    args = maybe_opt(args, "--max-stutters", Keyword.get(opts, :max_stutters))
    args ++ ["--json"]
  end

  defp maybe_opt(args, _flag, nil), do: args
  defp maybe_opt(args, flag, val), do: args ++ [flag, to_string(val)]

  defp run_subprocess(bin, spec_path, ndjson, opts) do
    timeout = Keyword.get(opts, :timeout, 30_000)
    tmp_dir = Path.join(System.tmp_dir!(), "ex_unit_spock_#{System.unique_integer([:positive])}")
    File.mkdir_p!(tmp_dir)
    stdin_file = Path.join(tmp_dir, "trace.ndjson")
    stderr_file = Path.join(tmp_dir, "stderr.log")
    File.write!(stdin_file, ndjson)

    # BEAM ports cannot half-close stdin; redirect from a private temp file
    # using positional args so no path is interpolated into shell source.
    args = build_args(spec_path, opts)
    sh = System.find_executable("sh") || "/bin/sh"
    script = ~s(stdin="$1"; stderr="$2"; bin="$3"; shift 3; exec "$bin" "$@" <"$stdin" 2>"$stderr")

    try do
      port =
        Port.open({:spawn_executable, sh}, [
          :binary,
          :exit_status,
          :hide,
          env: [{~c"NO_COLOR", ~c"1"}],
          args: ["-c", script, "ex_unit_spock", stdin_file, stderr_file, bin | args]
        ])

      case collect_port(port, [], timeout) do
        {:ok, stdout, exit_code} ->
          stderr =
            case File.read(stderr_file) do
              {:ok, data} -> data
              _ -> ""
            end

          {:ok, stdout, stderr, exit_code}

        {:error, reason} ->
          {:error, reason}
      end
    after
      File.rm_rf(tmp_dir)
    end
  end

  defp collect_port(port, acc, timeout) do
    receive do
      {^port, {:data, chunk}} ->
        collect_port(port, [chunk | acc], timeout)

      {^port, {:exit_status, status}} ->
        {:ok, acc |> Enum.reverse() |> IO.iodata_to_binary(), status}
    after
      timeout ->
        Port.close(port)
        {:error, ProtocolError.exception(message: "spock trace timed out after #{timeout}ms")}
    end
  end

  defp parse_report(stdout, stderr, exit_code, expected_model) do
    trimmed = String.trim(stdout)
    err_text = String.trim(stderr)

    cond do
      trimmed == "" ->
        msg =
          "spock trace exited with status #{exit_code} and wrote no JSON report" <>
            if(err_text == "", do: "", else: ": #{err_text}")

        {:error, ProtocolError.exception(message: msg, exit_code: exit_code, stderr: err_text)}

      true ->
        case JSON.decode(trimmed) do
          {:ok, %{"version" => 1, "outcome" => %{"kind" => kind} = outcome} = doc}
          when is_binary(kind) ->
            expected_exit = Map.get(@exit_for_kind, kind)

            cond do
              is_nil(expected_exit) ->
                {:error,
                 ProtocolError.exception(
                   message: "unknown outcome kind #{inspect(kind)}",
                   exit_code: exit_code,
                   stderr: err_text
                 )}

              exit_code != expected_exit ->
                {:error,
                 ProtocolError.exception(
                   message:
                     "exit #{exit_code} disagrees with outcome #{inspect(kind)} (expected #{expected_exit})",
                   exit_code: exit_code,
                   stderr: err_text
                 )}

              is_binary(expected_model) and kind != "error" and doc["model"] != expected_model ->
                {:error,
                 ProtocolError.exception(
                   message:
                     "report model #{inspect(doc["model"])} disagrees with requested #{inspect(expected_model)}",
                   exit_code: exit_code,
                   stderr: err_text
                 )}

              true ->
                {:ok,
                 %Report{
                   version: 1,
                   spec: to_string(doc["spec"] || ""),
                   model: doc["model"],
                   trace: to_string(doc["trace"] || ""),
                   outcome: outcome,
                   states: doc["states"] || 0,
                   matched: doc["matched"] || 0,
                   most: doc["most"] || 0,
                   generated: doc["generated"] || 0,
                   seconds: (doc["seconds"] || 0) * 1.0,
                   behavior: doc["behavior"] || [],
                   coverage: parse_coverage(doc["coverage"]),
                   exit_code: exit_code
                 }}
            end

          {:ok, _} ->
            {:error,
             ProtocolError.exception(
               message: "spock trace report is missing version 1 or outcome.kind",
               exit_code: exit_code,
               stderr: err_text
             )}

          {:error, reason} ->
            {:error,
             ProtocolError.exception(
               message: "spock trace stdout is not valid JSON: #{inspect(reason)}",
               exit_code: exit_code,
               stderr: err_text
             )}
        end
    end
  end

  defp parse_coverage(nil), do: nil

  defp parse_coverage(raw) when is_map(raw) do
    %CoverageSummary{
      actions: raw["actions"] || [],
      leaf_actions: raw["leaf_actions"] || [],
      missing_actions: raw["missing_actions"] || [],
      observed_fields: raw["observed_fields"] || [],
      spec_fields: raw["spec_fields"] || [],
      missing_fields: raw["missing_fields"] || [],
      stutters: raw["stutters"] || 0
    }
  end
end
