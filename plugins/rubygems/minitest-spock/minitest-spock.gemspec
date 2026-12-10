# frozen_string_literal: true

require_relative "lib/minitest/spock/version"

Gem::Specification.new do |spec|
  spec.name = "minitest-spock"
  spec.version = Minitest::Spock::VERSION
  spec.authors = ["Leandro Ostera"]
  spec.summary = "Minitest plugin, trace recorder, and coverage tracker for `spock trace`"
  spec.description = "Record execution traces in Ruby and verify them against Spock specs in Minitest."
  spec.homepage = "https://github.com/leostera/spock"
  spec.license = "MIT"
  spec.required_ruby_version = ">= 2.6.0"

  spec.metadata["homepage_uri"] = spec.homepage
  spec.metadata["source_code_uri"] = "https://github.com/leostera/spock/tree/main/plugins/rubygems/minitest-spock"
  spec.metadata["bug_tracker_uri"] = "https://github.com/leostera/spock/issues"

  spec.files = Dir["lib/**/*.rb", "README.md", "LICENSE"]
  spec.require_paths = ["lib"]
end
