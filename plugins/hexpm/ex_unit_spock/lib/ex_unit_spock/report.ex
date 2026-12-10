defmodule ExUnitSpock.Report do
  @moduledoc """
  Validated v1 JSON report returned by `spock trace --json`.
  """

  defmodule CoverageSummary do
    defstruct actions: [],
              leaf_actions: [],
              missing_actions: [],
              observed_fields: [],
              spec_fields: [],
              missing_fields: [],
              stutters: 0

    @type t :: %__MODULE__{
            actions: [String.t()],
            leaf_actions: [String.t()],
            missing_actions: [String.t()],
            observed_fields: [String.t()],
            spec_fields: [String.t()],
            missing_fields: [String.t()],
            stutters: non_neg_integer()
          }
  end

  defstruct version: 1,
            spec: "",
            model: nil,
            trace: "",
            outcome: %{},
            states: 0,
            matched: 0,
            most: 0,
            generated: 0,
            seconds: 0.0,
            behavior: [],
            coverage: nil,
            exit_code: 0

  @type t :: %__MODULE__{
          version: pos_integer(),
          spec: String.t(),
          model: String.t() | nil,
          trace: String.t(),
          outcome: map(),
          states: non_neg_integer(),
          matched: non_neg_integer(),
          most: non_neg_integer(),
          generated: non_neg_integer(),
          seconds: float(),
          behavior: [map()],
          coverage: CoverageSummary.t() | nil,
          exit_code: integer()
        }

  @spec kind(t()) :: String.t()
  def kind(%__MODULE__{outcome: %{"kind" => kind}}), do: kind

  @spec matches?(t()) :: boolean()
  def matches?(%__MODULE__{outcome: %{"kind" => "matches"}, exit_code: 0}), do: true
  def matches?(%__MODULE__{}), do: false

  @spec line(t()) :: integer() | nil
  def line(%__MODULE__{outcome: outcome}), do: Map.get(outcome, "line")

  @spec property_name(t()) :: String.t() | nil
  def property_name(%__MODULE__{outcome: outcome}), do: Map.get(outcome, "name")

  @spec summary(t()) :: String.t()
  def summary(%__MODULE__{} = report) do
    label =
      case report.model do
        m when is_binary(m) and m != "" -> "#{report.spec} (model #{m})"
        _ -> report.spec
      end

    case kind(report) do
      "matches" ->
        "trace conforms to #{label} (#{report.matched}/#{report.states} states)"

      "diverges" ->
        details =
          report.outcome
          |> Map.get("misses", [])
          |> Enum.take(3)
          |> Enum.flat_map(&format_miss/1)

        suffix = if details == [], do: "", else: " — " <> Enum.join(details, " | ")

        "trace diverges from #{label} at line #{line(report)} (#{report.matched}/#{report.states} states matched)#{suffix}"

      "invariant" ->
        "trace violates invariant #{inspect(property_name(report))} in #{label} at line #{line(report)} (#{report.matched}/#{report.states} states)"

      "step_property" ->
        "trace violates step property #{inspect(property_name(report))} in #{label} at line #{line(report)} (#{report.matched}/#{report.states} states)"

      "coverage" ->
        errs = report.outcome |> Map.get("errors", []) |> Enum.join("; ")
        "trace failed coverage gates for #{label}: #{errs}"

      "error" ->
        "spock trace error for #{label}: #{Map.get(report.outcome, "message", "")}"

      other ->
        "spock trace outcome #{inspect(other)} (exit #{report.exit_code})"
    end
  end

  defp format_miss(%{"why" => %{"kind" => "not_enabled"}}), do: ["action is not enabled"]

  defp format_miss(%{"why" => %{"kind" => "differs", "differences" => diffs}})
       when is_list(diffs) do
    text =
      Enum.map_join(diffs, "; ", fn d ->
        "#{d["path"]}: seen #{JSON.encode!(d["seen"])}, spec #{JSON.encode!(d["spec"])}"
      end)

    [text]
  end

  defp format_miss(_), do: []
end
