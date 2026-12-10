# minitest-spock (RubyGems)

Minitest plugin, trace recorder, and coverage tracker for [`spock trace`](https://github.com/leostera/spock).

## Install

```sh
gem install minitest-spock
```

Or in your `Gemfile`:

```ruby
group :test do
  gem "minitest-spock", "~> 0.15"
end
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `spock_bin:`.

## Usage

Requiring `minitest/spock` adds `assert_conforms_to_spec` directly to `Minitest::Assertions`:

```ruby
require "minitest/autorun"
require "minitest/spock"

class WarehouseTest < Minitest::Test
  def test_conforms_to_spec
    trace = Minitest::Spock.new({ free: 2, held: 0 })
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
