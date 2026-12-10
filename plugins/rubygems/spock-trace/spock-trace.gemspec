# frozen_string_literal: true

require_relative "lib/spock/trace/version"

Gem::Specification.new do |spec|
  spec.name = "spock-trace"
  spec.version = Spock::Trace::VERSION
  spec.authors = ["Leandro Ostera"]
  spec.summary = "Record execution traces in Ruby and check them against Spock specs"
  spec.description = "Trace recorder, coverage tracker, and Minitest/RSpec bridges for `spock trace`."
  spec.homepage = "https://github.com/leostera/spock"
  spec.license = "MIT"
  spec.required_ruby_version = ">= 2.6.0"

  spec.metadata["homepage_uri"] = spec.homepage
  spec.metadata["source_code_uri"] = "https://github.com/leostera/spock/tree/main/plugins/rubygems/spock-trace"
  spec.metadata["bug_tracker_uri"] = "https://github.com/leostera/spock/issues"

  spec.files = Dir["lib/**/*.rb", "README.md", "LICENSE"]
  spec.require_paths = ["lib"]
end
