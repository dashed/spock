package dev.leostera.spock.junit5

data class CoverageRequirement(
    val requireAllActions: Boolean = false,
    val requireActions: List<String> = emptyList(),
    val requireAllFields: Boolean = false,
    val requireFields: List<String> = emptyList(),
    val maxStutters: Int? = null,
)

data class CoverageResult(
    val ok: Boolean,
    val missingActions: List<String>,
    val missingFields: List<String>,
    val stutters: Int,
    val message: String,
)

/** Thread-safe suite-level coverage tracker across tests. */
class CoverageTracker {
    private val lock = Any()
    private var traces = 0
    private var lines = 0
    private var stutters = 0
    private val actions = linkedSetOf<String>()
    private val leafActions = linkedSetOf<String>()
    private val fields = linkedSetOf<String>()
    private val specFields = linkedSetOf<String>()

    fun record(report: TraceReport) {
        synchronized(lock) {
            traces += 1
            lines += report.states
            val cov = report.coverage ?: return
            stutters += cov.stutters
            actions.addAll(cov.actions)
            leafActions.addAll(cov.leafActions)
            fields.addAll(cov.observedFields)
            specFields.addAll(cov.specFields)
        }
    }

    fun check(req: CoverageRequirement): CoverageResult {
        val curActions: Set<String>
        val curLeafActions: Set<String>
        val curFields: Set<String>
        val curSpecFields: Set<String>
        val curStutters: Int
        synchronized(lock) {
            curActions = actions.toSet()
            curLeafActions = leafActions.toSet()
            curFields = fields.toSet()
            curSpecFields = specFields.toSet()
            curStutters = stutters
        }

        val missingActions = sortedSetOf<String>()
        if (req.requireAllActions) {
            missingActions.addAll(curLeafActions - curActions)
        }
        for (wanted in req.requireActions) {
            val suffix = "::$wanted"
            if (wanted !in curActions && curActions.none { it.endsWith(suffix) }) {
                missingActions.add(wanted)
            }
        }

        val missingFields = sortedSetOf<String>()
        if (req.requireAllFields) {
            missingFields.addAll(curSpecFields - curFields)
        }
        for (wanted in req.requireFields) {
            if (wanted in curFields) continue
            val prefix = "$wanted."
            val leaves = curSpecFields.filter { it.startsWith(prefix) }
            if (leaves.isEmpty() || !leaves.all { it in curFields }) {
                missingFields.add(wanted)
            }
        }

        val problems = mutableListOf<String>()
        if (missingActions.isNotEmpty()) {
            problems.add("missing actions: ${missingActions.joinToString(", ")}")
        }
        if (missingFields.isNotEmpty()) {
            problems.add("missing fields: ${missingFields.joinToString(", ")}")
        }
        if (req.maxStutters != null && curStutters > req.maxStutters) {
            problems.add("stutters $curStutters exceeded maxStutters ${req.maxStutters}")
        }

        return if (problems.isEmpty()) {
            CoverageResult(
                ok = true,
                missingActions = emptyList(),
                missingFields = emptyList(),
                stutters = curStutters,
                message = "spock coverage ok (${curActions.size}/${curLeafActions.size} actions, ${curFields.size}/${curSpecFields.size} fields, $curStutters stutters)",
            )
        } else {
            CoverageResult(
                ok = false,
                missingActions = missingActions.toList(),
                missingFields = missingFields.toList(),
                stutters = curStutters,
                message = "spock coverage failed: ${problems.joinToString("; ")}",
            )
        }
    }

    fun assertCoverage(req: CoverageRequirement) {
        val result = check(req)
        if (!result.ok) {
            throw SpockConformanceException(result.message, null)
        }
    }

    fun reset() {
        synchronized(lock) {
            traces = 0
            lines = 0
            stutters = 0
            actions.clear()
            leafActions.clear()
            fields.clear()
            specFields.clear()
        }
    }
}
