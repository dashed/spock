# frozen_string_literal: true

require_relative "trace/version"
require_relative "trace/recorder"
require_relative "trace/coverage"
require_relative "trace/runner"
require_relative "trace/assertions"

module Spock
  module Trace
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
