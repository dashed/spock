package dev.leostera.spock.junit5

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.google.gson.JsonSyntaxException
import java.io.File
import java.io.IOException
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.concurrent.TimeUnit

class SpockProtocolException(
    message: String,
    val exitCode: Int? = null,
    val stderr: String = "",
    cause: Throwable? = null,
) : RuntimeException(message, cause)

class SpockConformanceException(
    message: String,
    val report: TraceReport?,
) : AssertionError(message)

data class CoverageSummary(
    val actions: List<String>,
    val leafActions: List<String>,
    val missingActions: List<String>,
    val observedFields: List<String>,
    val specFields: List<String>,
    val missingFields: List<String>,
    val stutters: Int,
)

data class TraceOutcome(
    val kind: String,
    val line: Int? = null,
    val name: String? = null,
    val errors: List<String> = emptyList(),
    val message: String? = null,
)

data class TraceReport(
    val version: Int,
    val spec: String,
    val model: String?,
    val tracePath: String,
    val outcome: TraceOutcome,
    val states: Int,
    val matched: Int,
    val most: Int,
    val generated: Long,
    val seconds: Double,
    val coverage: CoverageSummary?,
    val exitCode: Int,
) {
    val matches: Boolean
        get() = outcome.kind == "matches" && exitCode == 0

    fun summary(): String {
        val label = if (model.isNullOrEmpty()) spec else "$spec (model $model)"
        return when (outcome.kind) {
            "matches" -> "trace conforms to $label ($matched/$states states)"
            "diverges" -> "trace diverges from $label at line ${outcome.line} ($matched/$states states matched)"
            "invariant" -> "trace violates invariant \"${outcome.name}\" in $label at line ${outcome.line} ($matched/$states states)"
            "step_property" -> "trace violates step property \"${outcome.name}\" in $label at line ${outcome.line} ($matched/$states states)"
            "coverage" -> "trace failed coverage gates for $label: ${outcome.errors.joinToString("; ")}"
            "error" -> "spock trace error for $label: ${outcome.message}"
            else -> "spock trace outcome \"${outcome.kind}\" (exit $exitCode)"
        }
    }
}

data class SpockTraceOptions(
    val model: String? = null,
    val root: Path? = null,
    val spockBin: Path? = null,
    val maxStates: Int? = null,
    val timeout: Duration = Duration.ofSeconds(30),
    val requireAllActions: Boolean = false,
    val requireActions: List<String> = emptyList(),
    val requireAllFields: Boolean = false,
    val requireFields: List<String> = emptyList(),
    val maxStutters: Int? = null,
    val coverage: CoverageTracker? = null,
)

object SpockTrace {
    private val exitForKind = mapOf(
        "matches" to 0,
        "invariant" to 12,
        "step_property" to 13,
        "diverges" to 14,
        "coverage" to 16,
        "error" to 150,
    )

    fun findBinary(explicit: Path? = null): Path {
        val candidate = explicit ?: System.getenv("SPOCK_BIN")?.takeIf { it.isNotEmpty() }?.let(Path::of)
        if (candidate != null) {
            val abs = candidate.toAbsolutePath().normalize()
            if (!Files.isRegularFile(abs) || !Files.isExecutable(abs)) {
                throw SpockProtocolException("spock binary not found or not executable: $abs")
            }
            return abs
        }
        val exe = if (System.getProperty("os.name").lowercase().contains("win")) "spock.exe" else "spock"
        val pathVar = System.getenv("PATH").orEmpty()
        for (dir in pathVar.split(File.pathSeparatorChar)) {
            if (dir.isEmpty()) continue
            val p = Path.of(dir, exe)
            if (Files.isRegularFile(p) && Files.isExecutable(p)) {
                return p
            }
        }
        throw SpockProtocolException(
            "spock binary not found (install spock-cli, put `spock` on PATH, or set SPOCK_BIN)"
        )
    }

    fun check(trace: Trace, spec: Path, options: SpockTraceOptions = SpockTraceOptions()): TraceReport =
        checkNdjson(trace.toNdjson(), spec, options)

    fun check(trace: Trace, spec: String, options: SpockTraceOptions = SpockTraceOptions()): TraceReport =
        check(trace, Path.of(spec), options)

    fun checkNdjson(ndjson: String, spec: Path, options: SpockTraceOptions = SpockTraceOptions()): TraceReport {
        if (ndjson.isBlank()) {
            throw SpockProtocolException("cannot check an empty trace")
        }
        val bin = findBinary(options.spockBin)
        val specAbs = spec.toAbsolutePath().normalize()
        val cmd = mutableListOf(bin.toString(), "trace", specAbs.toString(), "-")
        if (!options.model.isNullOrEmpty()) {
            cmd.add("--model")
            cmd.add(options.model)
        }
        if (options.root != null) {
            cmd.add("--root")
            cmd.add(options.root.toAbsolutePath().normalize().toString())
        }
        if (options.maxStates != null) {
            cmd.add("--max-states")
            cmd.add(options.maxStates.toString())
        }
        if (options.requireAllActions) cmd.add("--require-all-actions")
        if (options.requireActions.isNotEmpty()) {
            cmd.add("--require-actions")
            cmd.add(options.requireActions.joinToString(","))
        }
        if (options.requireAllFields) cmd.add("--require-all-fields")
        if (options.requireFields.isNotEmpty()) {
            cmd.add("--require-fields")
            cmd.add(options.requireFields.joinToString(","))
        }
        if (options.maxStutters != null) {
            cmd.add("--max-stutters")
            cmd.add(options.maxStutters.toString())
        }
        cmd.add("--json")

        val pb = ProcessBuilder(cmd)
        pb.environment()["NO_COLOR"] = "1"
        val process = try {
            pb.start()
        } catch (err: IOException) {
            throw SpockProtocolException("failed to spawn spock binary: ${err.message}", cause = err)
        }

        var stdout = ""
        var stderr = ""
        val outThread = Thread { stdout = process.inputStream.bufferedReader(StandardCharsets.UTF_8).readText() }
        val errThread = Thread { stderr = process.errorStream.bufferedReader(StandardCharsets.UTF_8).readText() }
        outThread.start()
        errThread.start()

        try {
            process.outputStream.use { out ->
                out.write(ndjson.toByteArray(StandardCharsets.UTF_8))
                out.flush()
            }
        } catch (_: IOException) {
            // Child exited early on a spec or parse error; preserve its JSON report.
        }

        val finished = process.waitFor(options.timeout.toMillis().coerceAtLeast(1), TimeUnit.MILLISECONDS)
        if (!finished) {
            process.destroyForcibly()
            throw SpockProtocolException("spock trace timed out after ${options.timeout.toMillis()}ms")
        }
        outThread.join()
        errThread.join()

        val report = parseReport(stdout, stderr, process.exitValue(), options.model)
        if (report.matches) {
            options.coverage?.record(report)
        }
        return report
    }

    fun assertConforms(trace: Trace, spec: Path, options: SpockTraceOptions = SpockTraceOptions()): TraceReport {
        val report = check(trace, spec, options)
        if (!report.matches) {
            throw SpockConformanceException(report.summary(), report)
        }
        return report
    }

    fun assertConforms(trace: Trace, spec: String, options: SpockTraceOptions = SpockTraceOptions()): TraceReport =
        assertConforms(trace, Path.of(spec), options)

    private fun parseReport(stdout: String, stderr: String, exitCode: Int, expectedModel: String?): TraceReport {
        val trimmed = stdout.trim()
        val errText = stderr.trim()
        if (trimmed.isEmpty()) {
            val suffix = if (errText.isEmpty()) "" else ": $errText"
            throw SpockProtocolException(
                "spock trace exited with status $exitCode and wrote no JSON report$suffix",
                exitCode = exitCode,
                stderr = errText,
            )
        }
        val parsed = try {
            JsonParser.parseString(trimmed)
        } catch (err: JsonSyntaxException) {
            throw SpockProtocolException(
                "spock trace stdout is not valid JSON: ${err.message}",
                exitCode = exitCode,
                stderr = errText,
                cause = err,
            )
        }
        if (!parsed.isJsonObject) {
            throw SpockProtocolException("spock trace report is not a JSON object", exitCode, errText)
        }
        val root = parsed.asJsonObject
        val version = root.get("version")?.takeIf { it.isJsonPrimitive }?.asInt
        val outObj = root.get("outcome")?.takeIf { it.isJsonObject }?.asJsonObject
        val kind = outObj?.get("kind")?.takeIf { it.isJsonPrimitive }?.asString
        if (version != 1 || outObj == null || kind == null) {
            throw SpockProtocolException("spock trace report missing version 1 or outcome.kind", exitCode, errText)
        }
        val expectedExit = exitForKind[kind]
            ?: throw SpockProtocolException("unknown outcome kind \"$kind\"", exitCode, errText)
        if (exitCode != expectedExit) {
            throw SpockProtocolException(
                "exit $exitCode disagrees with outcome \"$kind\" (expected $expectedExit)",
                exitCode,
                errText,
            )
        }
        val model = root.get("model")?.takeIf { it.isJsonPrimitive }?.asString
        if (!expectedModel.isNullOrEmpty() && kind != "error" && model != expectedModel) {
            throw SpockProtocolException(
                "report model \"$model\" disagrees with requested \"$expectedModel\"",
                exitCode,
                errText,
            )
        }

        val outcome = TraceOutcome(
            kind = kind,
            line = outObj.get("line")?.takeIf { it.isJsonPrimitive }?.asInt,
            name = outObj.get("name")?.takeIf { it.isJsonPrimitive }?.asString,
            errors = readStringList(outObj, "errors"),
            message = outObj.get("message")?.takeIf { it.isJsonPrimitive }?.asString,
        )

        val covObj = root.get("coverage")?.takeIf { it.isJsonObject }?.asJsonObject
        val coverage = covObj?.let {
            CoverageSummary(
                actions = readStringList(it, "actions"),
                leafActions = readStringList(it, "leaf_actions"),
                missingActions = readStringList(it, "missing_actions"),
                observedFields = readStringList(it, "observed_fields"),
                specFields = readStringList(it, "spec_fields"),
                missingFields = readStringList(it, "missing_fields"),
                stutters = it.get("stutters")?.takeIf { s -> s.isJsonPrimitive }?.asInt ?: 0,
            )
        }

        return TraceReport(
            version = 1,
            spec = root.get("spec")?.takeIf { it.isJsonPrimitive }?.asString ?: "",
            model = model,
            tracePath = root.get("trace")?.takeIf { it.isJsonPrimitive }?.asString ?: "",
            outcome = outcome,
            states = root.get("states")?.takeIf { it.isJsonPrimitive }?.asInt ?: 0,
            matched = root.get("matched")?.takeIf { it.isJsonPrimitive }?.asInt ?: 0,
            most = root.get("most")?.takeIf { it.isJsonPrimitive }?.asInt ?: 0,
            generated = root.get("generated")?.takeIf { it.isJsonPrimitive }?.asLong ?: 0L,
            seconds = root.get("seconds")?.takeIf { it.isJsonPrimitive }?.asDouble ?: 0.0,
            coverage = coverage,
            exitCode = exitCode,
        )
    }

    private fun readStringList(obj: JsonObject, key: String): List<String> {
        val arr = obj.get(key)?.takeIf { it.isJsonArray }?.asJsonArray ?: return emptyList()
        return arr.mapNotNull { el -> el.takeIf { it.isJsonPrimitive }?.asString }
    }
}
