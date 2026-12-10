# frozen_string_literal: true

module Spock
  module Trace
    module MinitestAssertions
      def assert_conforms_to_spec(trace, spec, **opts)
        report = Spock::Trace.check(trace, spec, **opts)
        assert report.matches?, report.summary
        report
      end
    end

    module RSpecMatchers
      class ConformToSpecMatcher
        def initialize(spec, opts)
          @spec = spec
          @opts = opts
          @report = nil
        end

        def matches?(trace)
          @report = Spock::Trace.check(trace, @spec, **@opts)
          @report.matches?
        end

        def failure_message
          @report.summary
        end

        def failure_message_when_negated
          "expected trace not to conform to #{@spec}, but it matched all #{@report.states} states"
        end
      end

      def conform_to_spec(spec, **opts)
        ConformToSpecMatcher.new(spec, opts)
      end
    end
  end
end
