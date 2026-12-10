defmodule ExUnitSpock do
  @moduledoc """
  Record execution traces from Elixir programs and validate them against Spock
  specifications using `spock trace --json`.
  """

  alias ExUnitSpock.{Report, Runner, Trace}

  defdelegate new(), to: Trace
  defdelegate new(initial_state), to: Trace
  defdelegate init(trace, state), to: Trace
  defdelegate step(trace, action, state), to: Trace
  defdelegate step(trace, action, state, args), to: Trace
  defdelegate observe(trace, state), to: Trace
  defdelegate to_ndjson(trace), to: Trace

  @spec find_binary(String.t() | nil) :: {:ok, String.t()} | {:error, ExUnitSpock.ProtocolError.t()}
  defdelegate find_binary(explicit \\ nil), to: Runner

  @spec check(Trace.t() | String.t(), Path.t(), keyword()) ::
          {:ok, Report.t()} | {:error, ExUnitSpock.ProtocolError.t()}
  defdelegate check(trace, spec, opts \\ []), to: Runner

  @spec assert_conforms!(Trace.t() | String.t(), Path.t(), keyword()) :: Report.t()
  defdelegate assert_conforms!(trace, spec, opts \\ []), to: Runner
end
