using System.Text;
using System.Text.Json;

namespace Spock.Xunit;

/// <summary>
/// Records observed states and actions for a single execution attempt.
/// Every recorded state is immediately serialized to JSON so subsequent mutations
/// to caller objects cannot corrupt recorded history. Thread-safe.
/// </summary>
public sealed class Trace
{
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private readonly object _gate = new();
    private readonly List<string> _lines = new();

    public Trace() { }

    public Trace(object initialState)
    {
        Init(initialState);
    }

    public Trace Init(object state)
    {
        var line = EncodeLine(null, null, state);
        lock (_gate)
        {
            if (_lines.Count > 0)
            {
                throw new InvalidOperationException("Spock.Xunit: Init must be called before any Step or Observe.");
            }
            _lines.Add(line);
        }
        return this;
    }

    public Trace Step(string action, object state, IReadOnlyList<object?>? args = null)
    {
        if (string.IsNullOrEmpty(action))
        {
            throw new ArgumentException("Spock.Xunit: action name must not be empty.", nameof(action));
        }
        var line = EncodeLine(action, args, state);
        lock (_gate)
        {
            _lines.Add(line);
        }
        return this;
    }

    public Trace Observe(object state)
    {
        var line = EncodeLine(null, null, state);
        lock (_gate)
        {
            _lines.Add(line);
        }
        return this;
    }

    public int Count
    {
        get
        {
            lock (_gate)
            {
                return _lines.Count;
            }
        }
    }

    public string ToNdjson()
    {
        lock (_gate)
        {
            if (_lines.Count == 0)
            {
                return string.Empty;
            }
            var sb = new StringBuilder();
            foreach (var line in _lines)
            {
                sb.Append(line).Append('\n');
            }
            return sb.ToString();
        }
    }

    private static string EncodeLine(string? action, IReadOnlyList<object?>? args, object state)
    {
        ArgumentNullException.ThrowIfNull(state);
        using var stateDoc = JsonSerializer.SerializeToDocument(state, SerializerOptions);
        if (stateDoc.RootElement.ValueKind != JsonValueKind.Object)
        {
            throw new ArgumentException("Spock.Xunit: state must serialize to a JSON object.", nameof(state));
        }

        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            if (action is not null)
            {
                writer.WriteString("action", action);
                if (args is not null)
                {
                    writer.WritePropertyName("args");
                    JsonSerializer.Serialize(writer, args, SerializerOptions);
                }
            }
            writer.WritePropertyName("state");
            stateDoc.RootElement.WriteTo(writer);
            writer.WriteEndObject();
        }
        return Encoding.UTF8.GetString(buffer.ToArray());
    }
}
