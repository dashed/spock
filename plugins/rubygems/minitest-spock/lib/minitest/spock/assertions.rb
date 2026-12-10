# frozen_string_literal: true

module Minitest
  module Spock
    module Assertions
      def assert_conforms_to_spec(trace, spec, **opts)
        report = Minitest::Spock.check(trace, spec, **opts)
        assert report.matches?, report.summary
        report
      end
    end
  end
end

if defined?(Minitest::Test)
  Minitest::Test.include(Minitest::Spock::Assertions)
end
