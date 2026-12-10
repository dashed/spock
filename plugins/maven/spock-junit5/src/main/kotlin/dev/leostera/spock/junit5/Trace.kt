package dev.leostera.spock.junit5

import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import java.util.Collections

/**
 * Records observed states and actions for a single execution attempt.
 * Every recorded state is immediately JSON-serialized so subsequent mutations
 * to caller-owned objects cannot corrupt recorded history. Thread-safe.
 */
class Trace() {
    private val lock = Any()
    private val lines = mutableListOf<String>()

    constructor(initialState: Map<String, Any?>) : this() {
        init(initialState)
    }

    fun init(state: Map<String, Any?>): Trace {
        val line = encodeLine(action = null, args = null, state = state)
        synchronized(lock) {
            check(lines.isEmpty()) { "spock-trace: init() must be called before any step or observe" }
            lines.add(line)
        }
        return this
    }

    fun step(action: String, state: Map<String, Any?>, args: List<Any?>? = null): Trace {
        require(action.isNotEmpty()) { "spock-trace: action name must not be empty" }
        val line = encodeLine(action = action, args = args, state = state)
        synchronized(lock) {
            lines.add(line)
        }
        return this
    }

    fun observe(state: Map<String, Any?>): Trace {
        val line = encodeLine(action = null, args = null, state = state)
        synchronized(lock) {
            lines.add(line)
        }
        return this
    }

    val size: Int
        get() = synchronized(lock) { lines.size }

    fun toNdjson(): String = synchronized(lock) {
        if (lines.isEmpty()) "" else lines.joinToString("\n", postfix = "\n")
    }

    companion object {
        private val gson: Gson = GsonBuilder().serializeNulls().create()

        private fun validateFinite(value: Any?, path: String) {
            when (value) {
                is Double -> require(value.isFinite()) { "spock-trace: $path must be finite (got $value)" }
                is Float -> require(value.isFinite()) { "spock-trace: $path must be finite (got $value)" }
                is Map<*, *> -> value.forEach { (k, v) -> validateFinite(v, "$path.$k") }
                is Iterable<*> -> value.forEachIndexed { idx, v -> validateFinite(v, "$path[$idx]") }
            }
        }

        private fun encodeLine(action: String?, args: List<Any?>?, state: Map<String, Any?>): String {
            validateFinite(state, "state")
            val stateEl: JsonElement = gson.toJsonTree(state)
            require(stateEl.isJsonObject) { "spock-trace: state must serialize to a JSON object" }
            val record = JsonObject()
            if (action != null) {
                record.addProperty("action", action)
                if (args != null) {
                    validateFinite(args, "args")
                    record.add("args", gson.toJsonTree(args))
                }
            }
            record.add("state", stateEl)
            return gson.toJson(record)
        }
    }
}
