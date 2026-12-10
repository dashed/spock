# frozen_string_literal: true

require "json"

module Minitest
  module Spock
    class Recorder
      def initialize(initial_state = nil)
        @records = []
        init(initial_state) unless initial_state.nil?
      end

      def init(state)
        raise ArgumentError, "minitest-spock: init must be called before any step or observe" unless @records.empty?

        @records << { "state" => snapshot_hash(state, "init.state") }
        self
      end

      def step(action, state, args: nil)
        if !action.is_a?(String) || action.empty?
          raise ArgumentError, "minitest-spock: action must be a non-empty String"
        end

        record = {
          "action" => action,
          "state" => snapshot_hash(state, "step(#{action}).state")
        }
        record["args"] = snapshot_array(args, "step(#{action}).args") unless args.nil?
        @records << record
        self
      end

      def observe(state)
        @records << { "state" => snapshot_hash(state, "observe.state") }
        self
      end

      def length
        @records.length
      end
      alias size length

      def lines
        JSON.parse(JSON.generate(@records))
      end

      def to_ndjson
        return "" if @records.empty?

        @records.map { |rec| JSON.generate(rec) }.join("\n") + "\n"
      end

      private

      def snapshot_hash(value, label)
        raise TypeError, "minitest-spock: #{label} must be a Hash" unless value.is_a?(Hash)

        validate_json_value!(value, label)
        JSON.parse(JSON.generate(value))
      end

      def snapshot_array(value, label)
        raise TypeError, "minitest-spock: #{label} must be an Array" unless value.is_a?(Array)

        validate_json_value!(value, label)
        JSON.parse(JSON.generate(value))
      end

      def validate_json_value!(value, path)
        case value
        when Float
          raise RangeError, "minitest-spock: #{path} must be finite (got #{value})" unless value.finite?
        when Hash
          value.each { |k, v| validate_json_value!(v, "#{path}.#{k}") }
        when Array
          value.each_with_index { |v, i| validate_json_value!(v, "#{path}[#{i}]") }
        end
      end
    end
  end
end
