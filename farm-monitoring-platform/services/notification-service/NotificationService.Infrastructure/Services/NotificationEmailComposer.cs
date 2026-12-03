using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;
using NotificationService.Application.Events;

namespace NotificationService.Infrastructure.Services;

internal sealed class NotificationEmailComposer(IConfiguration configuration, IHttpClientFactory clients)
{
    private static readonly Regex Sensor = new(
        @"^Sensor\s+(\S+)\s+value\s+([+-]?[\d.]+(?:e[+-]?\d+)?)\s*(.*?)\s+is\s+(?:above maximum|below minimum)\s+threshold\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex Mission = new(@"\bMission:\s*([a-fA-F0-9-]{36})\b");

    public async Task<(string Subject, string Body)> ComposeAsync(NotificationEvent ev, CancellationToken ct)
    {
        var missionId = ev.MissionId;
        if (!missionId.HasValue && Guid.TryParse(Mission.Match(ev.Message).Groups[1].Value, out var parsed))
            missionId = parsed;
        string? missionName = null, farmName = null;
        using var client = clients.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(15);
        // Only request credentials when at least one configured lookup is required.
        if ((missionId.HasValue && configuration["Mission:BaseUrl"] is not null)
            || (ev.FarmId.HasValue && configuration["FarmDevice:BaseUrl"] is not null))
        {
            using var tokenResponse = await client.PostAsync(
                new Uri(new Uri(configuration["UserAuth:BaseUrl"]!), "connect/token"),
                new FormUrlEncodedContent(new Dictionary<string, string>
                {
                    ["grant_type"] = "client_credentials",
                    ["client_id"] = configuration["UserAuth:ClientId"] ?? "notification-service",
                    ["client_secret"] = configuration["UserAuth:ClientSecret"] ?? ""
                }), ct);
            tokenResponse.EnsureSuccessStatusCode();
            using var token = JsonDocument.Parse(await tokenResponse.Content.ReadAsStringAsync(ct));
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer",
                token.RootElement.GetProperty("access_token").GetString());
            if (missionId.HasValue)
                missionName = await LookupName(client, configuration["Mission:BaseUrl"],
                    $"internal/v1/notification-missions/{missionId}", ct);
            if (ev.FarmId.HasValue)
                farmName = await LookupName(client, configuration["FarmDevice:BaseUrl"],
                    $"api/v1/farms/{ev.FarmId}", ct);
        }

        var sensor = Sensor.Match(ev.Message);
        var subject = ev.Title;
        string content;
        if (sensor.Success)
        {
            var unit = sensor.Groups[3].Value.Trim();
            if (unit is "PERCENT" or "PERCENTAGE") unit = "%";
            if (unit is "CM" or "CENTIMETER") unit = "cm";
            content = $"Cảm biến {sensor.Groups[1].Value} có giá trị: {sensor.Groups[2].Value} {unit} đã vượt ngưỡng cho phép.";
            subject = $"Cảnh báo vượt ngưỡng - {sensor.Groups[1].Value}";
        }
        else if (ev.EventType == "mission.status_changed")
            content = ev.Title.EndsWith("PARTIAL", StringComparison.Ordinal)
                ? "Nhiệm vụ chỉ hoàn thành một phần." : "Nhiệm vụ thực hiện thất bại.";
        else
            content = Regex.Replace(ev.Message.Split('|')[0],
                @"\b[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}\b", "(không có thông tin)").Trim();

        var lines = new List<string> { content };
        if (missionId.HasValue) lines.Add($"Nhiệm vụ: {CleanName(missionName, "Không còn thông tin nhiệm vụ")}");
        if (ev.FarmId.HasValue) lines.Add($"Trang trại: {CleanName(farmName, "Không còn thông tin trang trại")}");
        if (Uri.TryCreate(configuration["Notifications:PublicAppUrl"], UriKind.Absolute, out var url)
            && url.Scheme is "https" or "http")
            lines.Add($"Xem chi tiết: {url.ToString().TrimEnd('/')}/alerts");
        return (subject, string.Join("\n\n", lines));
    }

    private static string CleanName(string? value, string fallback)
        => string.IsNullOrWhiteSpace(value) ? fallback : value.Replace('\r', ' ').Replace('\n', ' ').Trim();

    private static async Task<string?> LookupName(HttpClient client, string? baseUrl, string path, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(baseUrl)) return null;
        using var response = await client.GetAsync(new Uri(new Uri(baseUrl), path), ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        // Transient failures are retried through the existing event queue, not saved with missing names.
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        var root = json.RootElement;
        if (root.TryGetProperty("result", out var result)) root = result;
        return root.TryGetProperty("name", out var name) ? name.GetString() : null;
    }

    public static string RenderHtml(string body)
    {
        var paragraphs = body.Replace("\r\n", "\n").Split("\n\n").Select(line =>
        {
            var sensor = Regex.Match(line, @"^Cảm biến (\S+) có giá trị: (.+) đã vượt ngưỡng cho phép\.$");
            if (sensor.Success)
                return $"Cảm biến <strong>{WebUtility.HtmlEncode(sensor.Groups[1].Value)}</strong> có giá trị: <strong>{WebUtility.HtmlEncode(sensor.Groups[2].Value)}</strong> đã vượt ngưỡng cho phép.";
            foreach (var label in new[] { "Nhiệm vụ: ", "Trang trại: " })
                if (line.StartsWith(label, StringComparison.Ordinal))
                    return $"{label}<strong>{WebUtility.HtmlEncode(line[label.Length..])}</strong>";
            const string linkLabel = "Xem chi tiết: ";
            if (line.StartsWith(linkLabel, StringComparison.Ordinal)
                && Uri.TryCreate(line[linkLabel.Length..], UriKind.Absolute, out var url)
                && url.Scheme is "https" or "http")
                return $"<a href=\"{WebUtility.HtmlEncode(url.ToString())}\">Xem chi tiết cảnh báo</a>";
            return WebUtility.HtmlEncode(line).Replace("\n", "<br>");
        });
        return "<!doctype html><html lang=\"vi\"><meta charset=\"utf-8\"><body>"
            + string.Join("", paragraphs.Select(p => $"<p>{p}</p>")) + "</body></html>";
    }
}
