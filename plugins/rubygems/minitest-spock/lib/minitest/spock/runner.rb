# frozen_string_literal: true

require "json"
require "open3"
require "timeout"

module Minitest
  module Spock
    EXIT_FOR_KIND = {
      "matches" => 0,
      "invariant" => 12,
      "step_property" => 13,
      "diverges" => 14,
      "coverage" => 16,
      "error" => 150
    }.freeze

    class ProtocolError < StandardError
      attr_reader :exit_code, :stderr

      def initialize(message, exit_code: nil, stderr: "")
        super(message)
        @exit_code = exit_code
        @stderr = stderr
      end
    end

    class ConformanceError < StandardError
      attr_reader :report

      def initialize(report, message = nil)
        @report = report
        super(message || report.summary)
      end
    end

    CoverageSummary = Struct.new(
      :actions, :leaf_actions, :missing_actions,
      :observed_fields, :spec_fields, :missing_fields, :stutters,
      keyword_init: true
    )

    Report = Struct.new(
      :version, :spec, :model, :trace, :outcome,
      :states, :matched, :most, :generated, :seconds,
      :behavior, :coverage, :exit_code,
      keyword_init: true
    ) do
      def kind
        outcome["kind"]
      end

      def matches?
        kind == "matches" && exit_code == 0
      end

      def line
        outcome["line"]
      end

      def property_name
        outcome["name"]
      end

      def summary
        label = model && !model.empty? ? "#{spec} (model #{model})" : spec
        case kind
        when "matches"
          "trace conforms to #{label} (#{matched}/#{states} states)"
        when "diverges"
          details = Array(outcome["misses"]).first(3).map do |miss|
            why = miss.is_a?(Hash) ? miss["why"] : nil
            next unless why.is_a?(Hash)

            if why["kind"] == "not_enabled"
              "action is not enabled"
            elsif why["kind"] == "differs"
              Array(why["differences"]).map do |d|
                "#{d['path']}: seen #{JSON.generate(d['seen'])}, spec #{JSON.generate(d['spec'])}"
              end.join("; ")
            end
          end.compact
          suffix = details.empty? ? "" : " — #{details.join(' | ')}"
          "trace diverges from #{label} at line #{line} (#{matched}/#{states} states matched)#{suffix}"
        when "invariant"
          "trace violates invariant #{property_name.inspect} in #{label} at line #{line} (#{matched}/#{states} states)"
        when "step_property"
          "trace violates step property #{property_name.inspect} in #{label} at line #{line} (#{matched}/#{states} states)"
        when "coverage"
          "trace failed coverage gates for #{label}: #{Array(outcome['errors']).join('; ')}"
        when "error"
          "spock trace error for #{label}: #{outcome['message']}"
        else
          "spock trace outcome #{kind.inspect} (exit #{exit_code})"
        end
      end
    end

    module Runner
      module_function

      def find_binary(spock_bin: nil)
        explicit = spock_bin || ENV["SPOCK_BIN"]
        if explicit && !explicit.empty?
          path = File.expand_path(explicit)
          unless File.file?(path) && File.executable?(path)
            raise ProtocolError.new("spock binary not found or not executable: #{path}")
          end
          return path
        end

        ENV.fetch("PATH", "").split(File::PATH_SEPARATOR).each do |dir|
          next if dir.empty?

          candidate = File.join(dir, "spock")
          return candidate if File.file?(candidate) && File.executable?(candidate)
        end

        raise ProtocolError.new(
          "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)"
        )
      end

      def check(
        trace,
        spec,
        model: nil,
        root: nil,
        spock_bin: nil,
        max_states: nil,
        timeout: 30,
        require_all_actions: false,
        require_actions: [],
        require_all_fields: false,
        require_fields: [],
        max_stutters: nil,
        coverage: nil
      )
        ndjson = trace.is_a?(Recorder) ? trace.to_ndjson : trace.to_s
        raise ProtocolError.new("cannot check an empty trace") if ndjson.strip.empty?

        bin = find_binary(spock_bin: spock_bin)
        spec_path = File.expand_path(spec.to_s)
        cmd = [bin, "trace", spec_path, "-"]
        cmd.push("--model", model.to_s) unless model.nil? || model.to_s.empty?
        cmd.push("--root", File.expand_path(root.to_s)) unless root.nil? || root.to_s.empty?
        cmd.push("--max-states", max_states.to_s) unless max_states.nil?
        cmd.push("--require-all-actions") if require_all_actions
        cmd.push("--require-actions", Array(require_actions).join(",")) unless Array(require_actions).empty?
        cmd.push("--require-all-fields") if require_all_fields
        cmd.push("--require-fields", Array(require_fields).join(",")) unless Array(require_fields).empty?
        cmd.push("--max-stutters", max_stutters.to_s) unless max_stutters.nil?
        cmd.push("--json")

        stdout, stderr, status = run_subprocess(cmd, ndjson, timeout)
        report = parse_report(stdout, stderr, status, model)
        coverage.record(report) if report.matches? && !coverage.nil?
        report
      end

      def assert_conforms(trace, spec, **opts)
        report = check(trace, spec, **opts)
        raise ConformanceError.new(report) unless report.matches?

        report
      end

      def run_subprocess(cmd, ndjson, timeout)
        env = { "NO_COLOR" => "1" }
        Open3.popen3(env, *cmd) do |stdin, stdout, stderr, wait_thr|
          out_buf = +""
          err_buf = +""
          out_reader = Thread.new { out_buf << stdout.read }
          err_reader = Thread.new { err_buf << stderr.read }
          begin
            stdin.write(ndjson)
          rescue Errno::EPIPE
            # Child exited early on a spec or parse error; preserve its JSON report.
          ensure
            stdin.close unless stdin.closed?
          end

          status = Timeout.timeout(timeout) { wait_thr.value }
          out_reader.join
          err_reader.join
          [out_buf, err_buf, status]
        end
      rescue Timeout::Error
        raise ProtocolError.new("spock trace timed out after #{timeout}s")
      rescue SystemCallError => err
        raise ProtocolError.new("failed to execute spock binary: #{err.message}")
      end

      def parse_report(stdout, stderr, status, expected_model)
        if status.signaled?
          raise ProtocolError.new("spock trace terminated by signal #{status.termsig}", stderr: stderr.strip)
        end

        exit_code = status.exitstatus
        trimmed = stdout.strip
        if trimmed.empty?
          msg = "spock trace exited with status #{exit_code} and wrote no JSON report"
          msg += ": #{stderr.strip}" unless stderr.strip.empty?
          raise ProtocolError.new(msg, exit_code: exit_code, stderr: stderr.strip)
        end

        doc = JSON.parse(trimmed)
        unless doc.is_a?(Hash)
          raise ProtocolError.new("spock trace report is not a JSON object", exit_code: exit_code, stderr: stderr.strip)
        end
        unless doc["version"] == 1
          raise ProtocolError.new("unsupported report version #{doc['version'].inspect}", exit_code: exit_code, stderr: stderr.strip)
        end

        outcome = doc["outcome"]
        unless outcome.is_a?(Hash) && outcome["kind"].is_a?(String)
          raise ProtocolError.new("spock trace report missing outcome.kind", exit_code: exit_code, stderr: stderr.strip)
        end

        kind = outcome["kind"]
        expected_exit = EXIT_FOR_KIND[kind]
        if expected_exit.nil?
          raise ProtocolError.new("unknown outcome kind #{kind.inspect}", exit_code: exit_code, stderr: stderr.strip)
        end
        if exit_code != expected_exit
          raise ProtocolError.new(
            "exit #{exit_code} disagrees with outcome #{kind.inspect} (expected #{expected_exit})",
            exit_code: exit_code,
            stderr: stderr.strip
          )
        end
        if expected_model && kind != "error" && doc["model"] != expected_model
          raise ProtocolError.new(
            "report model #{doc['model'].inspect} disagrees with requested #{expected_model.inspect}",
            exit_code: exit_code,
            stderr: stderr.strip
          )
        end

        raw_cov = doc["coverage"]
        cov = if raw_cov.is_a?(Hash)
                CoverageSummary.new(
                  actions: Array(raw_cov["actions"]),
                  leaf_actions: Array(raw_cov["leaf_actions"]),
                  missing_actions: Array(raw_cov["missing_actions"]),
                  observed_fields: Array(raw_cov["observed_fields"]),
                  spec_fields: Array(raw_cov["spec_fields"]),
                  missing_fields: Array(raw_cov["missing_fields"]),
                  stutters: raw_cov["stutters"].to_i
                )
              end

        Report.new(
          version: 1,
          spec: doc["spec"].to_s,
          model: doc["model"],
          trace: doc["trace"].to_s,
          outcome: outcome,
          states: doc["states"].to_i,
          matched: doc["matched"].to_i,
          most: doc["most"].to_i,
          generated: doc["generated"].to_i,
          seconds: doc["seconds"].to_f,
          behavior: Array(doc["behavior"]),
          coverage: cov,
          exit_code: exit_code
        )
      rescue JSON::ParserError => err
        raise ProtocolError.new("spock trace stdout is not valid JSON: #{err.message}", exit_code: status.exitstatus, stderr: stderr.strip)
      end
    end
  end
end
