# spock-trace (Kotlin / JVM / Maven)

Publishable Kotlin/JVM Maven library (`dev.leostera.spock:spock-trace:0.15.0`) bridging JUnit 5 / `kotlin.test` and [`spock trace`](https://github.com/leostera/spock).

## Install (Gradle Kotlin DSL)

```kotlin
dependencies {
    testImplementation("dev.leostera.spock:spock-trace:0.15.0")
}
```

Requires the `spock` CLI on `PATH` or configured via `SPOCK_BIN` / `SpockTraceOptions.spockBin`.

## Usage

```kotlin
import dev.leostera.spock.trace.*
import org.junit.jupiter.api.Test

class WarehouseTest {
    @Test
    fun warehouseConforms() {
        val trace = Trace(mapOf("free" to 2, "held" to 0))
        trace.step("reserve", mapOf("free" to 1, "held" to 1), emptyList())
        trace.step("cancel", mapOf("free" to 2, "held" to 0), emptyList())

        SpockTrace.assertConforms(
            trace,
            "specs/stock_ledger.spock",
            SpockTraceOptions(
                model = "conserved",
                requireAllActions = true,
                requireAllFields = true,
                maxStutters = 0,
            ),
        )
    }
}
```
