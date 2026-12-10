# spock-trace (Ruby)

Ruby gem bridging Minitest / RSpec and [`spock trace`](https://github.com/leostera/spock).

## Install

```sh
gem install spock-trace
```

Or in your `Gemfile`:

```ruby
group :test do
  gem "spock-trace", "~> 0.15"
end
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `spock_bin:`.

## Usage (Minitest)

```ruby
require "minitest/autorun"
require "spock/trace"

class WarehouseTest < Minitest::Test
  include Spock::Trace::MinitestAssertions

  def test_conforms_to_spec
    trace = Spock::Trace.new({ free: 2, held: 0 })
    trace.step("reserve", { free: 1, held: 1 }, args: [])
    trace.step("cancel", { free: 2, held: 0 }, args: [])

    assert_conforms_to_spec(
      trace,
      "specs/stock_ledger.spock",
      model: "conserved",
      require_all_actions: true,
      require_all_fields: true,
      max_stutters: 0
    )
  end
end
```

## Usage (RSpec)

```ruby
RSpec.configure do |config|
  config.include Spock::Trace::RSpecMatchers
end

expect(trace).to conform_to_spec("specs/stock_ledger.spock", model: "conserved")
```
