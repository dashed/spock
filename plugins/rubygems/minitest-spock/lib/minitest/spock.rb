# frozen_string_literal: true

require_relative "spock/version"
require_relative "spock/recorder"
require_relative "spock/coverage"
require_relative "spock/runner"
require_relative "spock/assertions"

module Minitest
  module Spock
    module_function

    def new(initial_state = nil)
      Recorder.new(initial_state)
    end

    def check(trace, spec, **opts)
      Runner.check(trace, spec, **opts)
    end

    def assert_conforms(trace, spec, **opts)
      Runner.assert_conforms(trace, spec, **opts)
    end

    def find_binary(spock_bin: nil)
      Runner.find_binary(spock_bin: spock_bin)
    end
  end
end
