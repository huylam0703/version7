using Microsoft.Extensions.Configuration;
using NotificationService.Application.Events;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Infrastructure.Services;

public sealed class NotificationRecipients(IConfiguration configuration, IHttpClientFactory httpClientFactory,
    NotificationDbContext database) : INotificationRecipients
{
    public async Task<IReadOnlyList<NotificationRecipient>> GetAsync(Guid? farmId, CancellationToken cancellationToken)
    {
        NotificationRecipient[] recipients;
        var mode = configuration["Notifications:RecipientSource"] ?? "Configuration";
        if (mode == "UserAuth")
        {
            using var client = httpClientFactory.CreateClient();
            client.BaseAddress = new Uri(configuration["UserAuth:BaseUrl"]
                ?? throw new InvalidOperationException("UserAuth:BaseUrl is required"));
            client.Timeout = TimeSpan.FromSeconds(15);
            using var tokenResponse = await client.PostAsync("connect/token", new FormUrlEncodedContent(
                new Dictionary<string, string>
                {
                    ["grant_type"] = "client_credentials",
                    ["client_id"] = configuration["UserAuth:ClientId"] ?? "notification-service",
                    ["client_secret"] = configuration["UserAuth:ClientSecret"]
                        ?? throw new InvalidOperationException("UserAuth:ClientSecret is required")
                }), cancellationToken);
            tokenResponse.EnsureSuccessStatusCode();
            var token = await tokenResponse.Content.ReadFromJsonAsync<ServiceToken>(cancellationToken);
            if (string.IsNullOrWhiteSpace(token?.AccessToken))
                throw new InvalidOperationException("UserAuth returned an empty service token");
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken);
            var response = await client.GetFromJsonAsync<RecipientsResponse>(
                configuration["UserAuth:RecipientsPath"] ?? "internal/v1/users/notification-recipients",
                cancellationToken);
            recipients = response?.Result ?? throw new InvalidOperationException("Invalid recipient response");
            // An explicit scope list is the source of truth for non-global administrators.
            var assigned = farmId.HasValue
                ? await database.FarmNotificationRecipients.Where(r => r.FarmId == farmId.Value)
                    .Select(r => r.UserId).ToListAsync(cancellationToken)
                : [];
            recipients = recipients.Where(r => r.Role == "ADMIN" || assigned.Contains(r.UserId)).ToArray();
        }
        else if (mode == "Configuration")
        {
            recipients = configuration.GetSection("Notifications:Recipients").Get<NotificationRecipient[]>() ?? [];
            if (recipients.Length == 0)
                recipients = (configuration.GetSection("Notifications:AdminUserIds").Get<Guid[]>() ?? [])
                    .Select(id => new NotificationRecipient { UserId = id }).ToArray();
        }
        else throw new InvalidOperationException("Unknown Notifications:RecipientSource");

        if (mode == "Configuration" && (recipients.Length == 0 || recipients.Any(r => r.UserId == Guid.Empty)))
            throw new InvalidOperationException("Configure a non-empty notification recipient UserId");
        var disabled = await database.EmailPreferences.Where(p => !p.Enabled)
            .Select(p => p.UserId).ToListAsync(cancellationToken);
        return recipients.Select(r => new NotificationRecipient
        {
            UserId = r.UserId, Email = r.Email, Role = r.Role,
            EmailEnabled = r.EmailEnabled && !disabled.Contains(r.UserId)
        }).ToArray();
    }

    private class ServiceToken
    {
        [JsonPropertyName("access_token")]
        public string? AccessToken { get; init; }
    }
    private class RecipientsResponse
    {
        public NotificationRecipient[]? Result { get; init; }
    }
}
