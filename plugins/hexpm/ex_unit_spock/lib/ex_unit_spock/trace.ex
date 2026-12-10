defmodule ExUnitSpock.Trace do
  @moduledoc """
  Immutable trace builder that encodes observations as JSON lines for `spock trace`.
  """

  defstruct lines: []

  @type t :: %__MODULE__{lines: [String.t()]}

  @spec new() :: t()
  def new, do: %__MODULE__{}

  @spec new(map()) :: t()
  def new(initial_state) when is_map(initial_state) do
    init(new(), initial_state)
  end

  @spec init(t(), map()) :: t()
  def init(%__MODULE__{lines: []}, state) when is_map(state) do
    line = encode_line!(%{"state" => state})
    %__MODULE__{lines: [line]}
  end

  def init(%__MODULE__{}, _state) do
    raise ArgumentError, "ExUnitSpock.Trace.init/2 must be called before any step or observe"
  end

  @spec step(t(), String.t(), map(), [term()] | nil) :: t()
  def step(%__MODULE__{lines: lines}, action, state, args \\ nil)
      when is_binary(action) and byte_size(action) > 0 and is_map(state) do
    record =
      case args do
        nil -> %{"action" => action, "state" => state}
        list when is_list(list) -> %{"action" => action, "args" => list, "state" => state}
        _ -> raise ArgumentError, "args must be a list or nil"
      end

    %__MODULE__{lines: [encode_line!(record) | lines]}
  end

  @spec observe(t(), map()) :: t()
  def observe(%__MODULE__{lines: lines}, state) when is_map(state) do
    %__MODULE__{lines: [encode_line!(%{"state" => state}) | lines]}
  end

  @spec length(t()) :: non_neg_integer()
  def length(%__MODULE__{lines: lines}), do: Kernel.length(lines)

  @spec to_ndjson(t()) :: String.t()
  def to_ndjson(%__MODULE__{lines: []}), do: ""

  def to_ndjson(%__MODULE__{lines: lines}) do
    lines
    |> Enum.reverse()
    |> Enum.join("\n")
    |> Kernel.<>("\n")
  end

  defp encode_line!(record) do
    record |> JSON.encode!() |> IO.iodata_to_binary()
  end
end
