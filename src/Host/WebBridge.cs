using System.Text.Json;
using W0rmerDock.Models;
using W0rmerDock.Services;

namespace W0rmerDock;

/// <summary>
/// The conversation with one page. It calls { id, method, args } and gets { id, result } or { id, error } back;
/// anything the page did not ask for arrives as { event, data }. The page's half is src/Ui/src/bridge/host.ts.
/// </summary>
public sealed class WebBridge(Action<string> post)
{
    public delegate Task<object?> Method(JsonElement args);

    private readonly Dictionary<string, Method> _methods = [];

    public void On(string name, Method method) => _methods[name] = method;

    public void On(string name, Func<JsonElement, object?> method) => On(name, args => Task.FromResult(method(args)));

    public void On(string name, Action<JsonElement> method) =>
        On(name, new Func<JsonElement, object?>(args => { method(args); return null; }));

    public void Send(string name, object? data) =>
        post(JsonSerializer.Serialize(new { @event = name, data }, DockJson.Compact));

    public async void Receive(string json)
    {
        using var message = JsonDocument.Parse(json);
        var call = message.RootElement;
        var id = call.GetProperty("id").GetInt32();
        var name = call.GetProperty("method").GetString()!;
        try
        {
            if (!_methods.TryGetValue(name, out var method)) throw new InvalidOperationException($"Unknown call {name}.");
            var result = await method(call.TryGetProperty("args", out var args) ? args : default);
            post(JsonSerializer.Serialize(new { id, result }, DockJson.Compact));
        }
        catch (Exception ex)
        {
            Log.Write($"{name} failed: {ex}");
            post(JsonSerializer.Serialize(new { id, error = ex.Message }, DockJson.Compact));
        }
    }
}

internal static class JsonArgs
{
    public static string? Text(this JsonElement args, string name) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    public static bool Flag(this JsonElement args, string name) =>
        args.ValueKind == JsonValueKind.Object && args.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    public static T Read<T>(this JsonElement args, string name) =>
        args.GetProperty(name).Deserialize<T>(DockJson.Options)
        ?? throw new ArgumentException($"{name} is missing.");
}
