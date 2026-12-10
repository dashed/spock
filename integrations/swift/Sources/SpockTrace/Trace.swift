import Foundation

/// A JSON-compatible value that can be encoded into a `spock trace` record.
public enum JSONValue: Sendable, Equatable, Encodable {
    case null
    case bool(Bool)
    case int(Int64)
    case double(Double)
    case string(String)
    case array([JSONValue])
    case object([String: JSONValue])

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .null:
            try container.encodeNil()
        case .bool(let v):
            try container.encode(v)
        case .int(let v):
            try container.encode(v)
        case .double(let v):
            guard v.isFinite else {
                throw SpockProtocolError("non-finite floating point value in trace: \(v)")
            }
            try container.encode(v)
        case .string(let v):
            try container.encode(v)
        case .array(let v):
            try container.encode(v)
        case .object(let v):
            try container.encode(v)
        }
    }
}

/// Records observed states and actions for a single execution attempt.
/// Every recorded state is immediately JSON-encoded so subsequent caller
/// mutations cannot corrupt recorded history.
public final class Trace: @unchecked Sendable {
    private let lock = NSLock()
    private var lines: [String] = []

    public init() {}

    public convenience init<S: Encodable>(initialState: S) throws {
        self.init()
        try recordInit(initialState)
    }

    public func recordInit<S: Encodable>(_ state: S) throws {
        let encoded = try encodeLine(action: nil, args: nil, state: state)
        lock.lock()
        defer { lock.unlock() }
        guard lines.isEmpty else {
            throw SpockProtocolError("recordInit must be called before any step or observe")
        }
        lines.append(encoded)
    }

    public func step<S: Encodable>(
        _ action: String,
        state: S,
        args: [JSONValue]? = nil
    ) throws {
        guard !action.isEmpty else {
            throw SpockProtocolError("action name must not be empty")
        }
        let encoded = try encodeLine(action: action, args: args, state: state)
        lock.lock()
        defer { lock.unlock() }
        lines.append(encoded)
    }

    public func observe<S: Encodable>(_ state: S) throws {
        let encoded = try encodeLine(action: nil, args: nil, state: state)
        lock.lock()
        defer { lock.unlock() }
        lines.append(encoded)
    }

    public var count: Int {
        lock.lock()
        defer { lock.unlock() }
        return lines.count
    }

    public func ndjson() throws -> String {
        lock.lock()
        let copy = lines
        lock.unlock()
        guard !copy.isEmpty else {
            throw SpockProtocolError("cannot serialize an empty trace")
        }
        return copy.joined(separator: "\n") + "\n"
    }

    private func encodeLine<S: Encodable>(
        action: String?,
        args: [JSONValue]?,
        state: S
    ) throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let stateData = try encoder.encode(state)
        let stateObj = try JSONSerialization.jsonObject(with: stateData, options: [])
        guard stateObj is [String: Any] else {
            throw SpockProtocolError("state must encode to a JSON object")
        }

        var record: [String: Any] = ["state": stateObj]
        if let action {
            record["action"] = action
            if let args {
                let argsData = try encoder.encode(args)
                record["args"] = try JSONSerialization.jsonObject(with: argsData, options: [])
            }
        }
        let data = try JSONSerialization.data(withJSONObject: record, options: [.sortedKeys])
        guard let str = String(data: data, encoding: .utf8) else {
            throw SpockProtocolError("failed to UTF-8 encode trace line")
        }
        return str
    }
}
