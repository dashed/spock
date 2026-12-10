# frozen_string_literal: true

require "set"

module Minitest
  module Spock
    CoverageResult = Struct.new(:ok, :missing_actions, :missing_fields, :stutters, :message, keyword_init: true) do
      def ok?
        ok
      end
    end

    class CoverageTracker
      attr_reader :traces, :lines, :stutters, :actions, :leaf_actions, :fields, :spec_fields

      def initialize
        reset!
      end

      def record(report)
        @traces += 1
        @lines += report.states
        cov = report.coverage
        return if cov.nil?

        @stutters += cov.stutters
        @actions.merge(cov.actions)
        @leaf_actions.merge(cov.leaf_actions)
        @fields.merge(cov.observed_fields)
        @spec_fields.merge(cov.spec_fields)
      end

      def check(require_all_actions: false, require_actions: [], require_all_fields: false, require_fields: [], max_stutters: nil)
        missing_actions = Set.new
        missing_actions.merge(@leaf_actions - @actions) if require_all_actions
        require_actions.each do |wanted|
          missing_actions.add(wanted) unless action_matched?(wanted)
        end

        missing_fields = Set.new
        missing_fields.merge(@spec_fields - @fields) if require_all_fields
        require_fields.each do |wanted|
          missing_fields.add(wanted) unless field_matched?(wanted)
        end

        sorted_actions = missing_actions.to_a.sort
        sorted_fields = missing_fields.to_a.sort
        problems = []
        problems << "missing actions: #{sorted_actions.join(', ')}" unless sorted_actions.empty?
        problems << "missing fields: #{sorted_fields.join(', ')}" unless sorted_fields.empty?
        if !max_stutters.nil? && @stutters > max_stutters
          problems << "stutters #{@stutters} exceeded max_stutters #{max_stutters}"
        end

        if problems.empty?
          CoverageResult.new(
            ok: true,
            missing_actions: [],
            missing_fields: [],
            stutters: @stutters,
            message: "spock coverage ok (#{@actions.size}/#{@leaf_actions.size} actions, #{@fields.size}/#{@spec_fields.size} fields, #{@stutters} stutters)"
          )
        else
          CoverageResult.new(
            ok: false,
            missing_actions: sorted_actions,
            missing_fields: sorted_fields,
            stutters: @stutters,
            message: "spock coverage failed: #{problems.join('; ')}"
          )
        end
      end

      def assert_coverage!(**kwargs)
        result = check(**kwargs)
        raise ConformanceError.new(nil, result.message) unless result.ok?

        result
      end

      def reset!
        @traces = 0
        @lines = 0
        @stutters = 0
        @actions = Set.new
        @leaf_actions = Set.new
        @fields = Set.new
        @spec_fields = Set.new
      end

      private

      def action_matched?(wanted)
        return true if @actions.include?(wanted)

        suffix = "::#{wanted}"
        @actions.any? { |name| name.end_with?(suffix) }
      end

      def field_matched?(wanted)
        return true if @fields.include?(wanted)

        prefix = "#{wanted}."
        leaves = @spec_fields.select { |f| f.start_with?(prefix) }
        !leaves.empty? && leaves.all? { |leaf| @fields.include?(leaf) }
      end
    end
  end
end
