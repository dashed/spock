package dev.leostera.spock.junit5

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.file.Path

class SpockJUnit5Test {
    private val specPath: Path = Path.of("../../../examples/stock_ledger.spock").toAbsolutePath().normalize()

    private class Warehouse(var free: Int, private val dropCredit: Boolean = false) {
        var held: Int = 0
        fun snapshot(): Map<String, Any> = mapOf("free" to free, "held" to held)
        fun reserve() { free -= 1; held += 1 }
        fun cancel() {
            held -= 1
            if (!dropCredit) free += 1
        }
    }

    @Test
    fun healthyRunConforms() {
        val w = Warehouse(2)
        val trace = Trace(w.snapshot())
        w.reserve()
        trace.step("reserve", w.snapshot(), emptyList())
        w.cancel()
        trace.step("cancel", w.snapshot(), emptyList())

        val tracker = CoverageTracker()
        val report = SpockTrace.assertConforms(
            trace,
            specPath,
            SpockTraceOptions(
                model = "conserved",
                requireAllActions = true,
                requireAllFields = true,
                maxStutters = 0,
                coverage = tracker,
            ),
        )
        assertTrue(report.matches)
        assertEquals(3, report.matched)
        assertEquals(3, report.states)
        tracker.assertCoverage(
            CoverageRequirement(
                requireAllActions = true,
                requireAllFields = true,
                maxStutters = 0,
            ),
        )
    }

    @Test
    fun droppedCreditDivergesAtLine3() {
        val w = Warehouse(2, dropCredit = true)
        val trace = Trace(w.snapshot())
        w.reserve()
        trace.step("reserve", w.snapshot(), emptyList())
        w.cancel()
        trace.step("cancel", w.snapshot(), emptyList())

        val report = SpockTrace.check(trace, specPath, SpockTraceOptions(model = "conserved"))
        assertEquals(14, report.exitCode)
        assertEquals("diverges", report.outcome.kind)
        assertEquals(3, report.outcome.line)
        assertEquals(2, report.matched)

        assertThrows(SpockConformanceException::class.java) {
            SpockTrace.assertConforms(trace, specPath, SpockTraceOptions(model = "conserved"))
        }
    }

    @Test
    fun lostUnitExpectDoesNotMaskInvariantViolation() {
        val w = Warehouse(2, dropCredit = true)
        val trace = Trace(w.snapshot())
        w.reserve()
        trace.step("reserve", w.snapshot(), emptyList())
        w.cancel()
        trace.step("cancel", w.snapshot(), emptyList())

        val report = SpockTrace.check(trace, specPath, SpockTraceOptions(model = "lost_unit"))
        assertEquals(12, report.exitCode)
        assertEquals("invariant", report.outcome.kind)
        assertEquals(3, report.outcome.line)
    }

    @Test
    fun coverageGateFailureProducesExit16() {
        val w = Warehouse(2)
        val trace = Trace(w.snapshot())
        w.reserve()
        trace.step("reserve", w.snapshot(), emptyList())

        val report = SpockTrace.check(
            trace,
            specPath,
            SpockTraceOptions(model = "conserved", requireAllActions = true),
        )
        assertEquals(16, report.exitCode)
        assertEquals("coverage", report.outcome.kind)
    }

    @Test
    fun missingBinaryThrowsProtocolException() {
        val trace = Trace(mapOf("free" to 2, "held" to 0))
        assertThrows(SpockProtocolException::class.java) {
            SpockTrace.check(
                trace,
                specPath,
                SpockTraceOptions(model = "conserved", spockBin = Path.of("/nonexistent/spock-binary")),
            )
        }
    }
}
