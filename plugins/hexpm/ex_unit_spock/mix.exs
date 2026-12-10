defmodule ExUnitSpock.MixProject do
  use Mix.Project

  @version "0.15.0"
  @source_url "https://github.com/leostera/spock"

  def project do
    [
      app: :ex_unit_spock,
      version: @version,
      elixir: "~> 1.18",
      start_permanent: Mix.env() == :prod,
      description: "Trace recorder, coverage tracker, and ExUnit bridge for `spock trace` conformance.",
      package: package(),
      deps: deps(),
      source_url: @source_url
    ]
  end

  def application do
    [extra_applications: [:logger]]
  end

  defp package do
    [
      name: "ex_unit_spock",
      licenses: ["MIT"],
      files: ~w(lib .formatter.exs mix.exs README.md LICENSE),
      links: %{
        "GitHub" => @source_url,
        "Package Directory" => "#{@source_url}/tree/main/plugins/hexpm/ex_unit_spock"
      }
    ]
  end

  defp deps do
    []
  end
end
