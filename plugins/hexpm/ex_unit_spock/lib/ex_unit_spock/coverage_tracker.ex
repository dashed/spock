defmodule ExUnitSpock.CoverageTracker do
  @moduledoc """
  Process-backed suite coverage tracker accumulating exercised actions, observed
  state fields, and stutter counts across ExUnit tests.
  """

  use Agent

  alias ExUnitSpock.{ConformanceError, Report}

  def start_link(_opts \\ []) do
    Agent.start_link(fn -> initial_state() end)
  end

  def record(tracker, %Report{} = report) do
    Agent.update(tracker, fn st ->
      st = %{st | traces: st.traces + 1, lines: st.lines + report.states}

      case report.coverage do
        nil ->
          st

        cov ->
          %{
            st
            | stutters: st.stutters + cov.stutters,
              actions: MapSet.union(st.actions, MapSet.new(cov.actions)),
              leaf_actions: MapSet.union(st.leaf_actions, MapSet.new(cov.leaf_actions)),
              fields: MapSet.union(st.fields, MapSet.new(cov.observed_fields)),
              spec_fields: MapSet.union(st.spec_fields, MapSet.new(cov.spec_fields))
          }
      end
    end)
  end

  def check(tracker, opts \\ []) do
    st = Agent.get(tracker, & &1)

    missing_actions =
      if Keyword.get(opts, :require_all_actions, false) do
        MapSet.difference(st.leaf_actions, st.actions)
      else
        MapSet.new()
      end

    missing_actions =
      opts
      |> Keyword.get(:require_actions, [])
      |> Enum.reduce(missing_actions, fn wanted, acc ->
        if action_matched?(st.actions, wanted), do: acc, else: MapSet.put(acc, wanted)
      end)

    missing_fields =
      if Keyword.get(opts, :require_all_fields, false) do
        MapSet.difference(st.spec_fields, st.fields)
      else
        MapSet.new()
      end

    missing_fields =
      opts
      |> Keyword.get(:require_fields, [])
      |> Enum.reduce(missing_fields, fn wanted, acc ->
        if field_matched?(st.fields, st.spec_fields, wanted), do: acc, else: MapSet.put(acc, wanted)
      end)

    sorted_actions = missing_actions |> MapSet.to_list() |> Enum.sort()
    sorted_fields = missing_fields |> MapSet.to_list() |> Enum.sort()
    max_stutters = Keyword.get(opts, :max_stutters)

    problems =
      []
      |> maybe_add(sorted_actions != [], "missing actions: #{Enum.join(sorted_actions, ", ")}")
      |> maybe_add(sorted_fields != [], "missing fields: #{Enum.join(sorted_fields, ", ")}")
      |> maybe_add(
        not is_nil(max_stutters) and st.stutters > max_stutters,
        "stutters #{st.stutters} exceeded max_stutters #{max_stutters}"
      )

    if problems == [] do
      %{
        ok: true,
        missing_actions: [],
        missing_fields: [],
        stutters: st.stutters,
        message:
          "spock coverage ok (#{MapSet.size(st.actions)}/#{MapSet.size(st.leaf_actions)} actions, " <>
            "#{MapSet.size(st.fields)}/#{MapSet.size(st.spec_fields)} fields, #{st.stutters} stutters)"
      }
    else
      %{
        ok: false,
        missing_actions: sorted_actions,
        missing_fields: sorted_fields,
        stutters: st.stutters,
        message: "spock coverage failed: #{Enum.join(problems, "; ")}"
      }
    end
  end

  def assert_coverage!(tracker, opts \\ []) do
    result = check(tracker, opts)
    if not result.ok, do: raise(ConformanceError, message: result.message, report: nil)
    result
  end

  def reset(tracker) do
    Agent.update(tracker, fn _ -> initial_state() end)
  end

  defp initial_state do
    %{
      traces: 0,
      lines: 0,
      stutters: 0,
      actions: MapSet.new(),
      leaf_actions: MapSet.new(),
      fields: MapSet.new(),
      spec_fields: MapSet.new()
    }
  end

  defp action_matched?(observed, wanted) do
    MapSet.member?(observed, wanted) or
      Enum.any?(observed, &String.ends_with?(&1, "::#{wanted}"))
  end

  defp field_matched?(observed, spec_fields, wanted) do
    if MapSet.member?(observed, wanted) do
      true
    else
      prefix = "#{wanted}."
      leaves = Enum.filter(spec_fields, &String.starts_with?(&1, prefix))
      leaves != [] and Enum.all?(leaves, &MapSet.member?(observed, &1))
    end
  end

  defp maybe_add(list, true, item), do: list ++ [item]
  defp maybe_add(list, false, _item), do: list
end
