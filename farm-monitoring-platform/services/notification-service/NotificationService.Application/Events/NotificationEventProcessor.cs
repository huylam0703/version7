using System.Net.Mail;
using System.Text.Json;

namespace NotificationService.Application.Events;

public sealed class InvalidNotificationEventException(string message, Exception? inner = null)
    : Exception(message, inner);

public sealed class NotificationEventProcessor(
    INotificationEventStore events,
    INotificationRecipients recipients,
    NotificationDeliveryOptions options)
{
    public async Task ProcessAsync(ReadOnlyMemory<byte> body, CancellationToken cancellationToken)
    {
        var notificationEvent = Parse(body);
        if (notificationEvent is null ||
            await events.ContainsAsync(notificationEvent.EventId, cancellationToken))
            return;

        var targets = ValidateRecipients(await recipients.GetAsync(cancellationToken));
        await events.SaveAsync(notificationEvent, targets, options.EmailEnabled, options.PushEnabled, cancellationToken);
    }

    private IReadOnlyList<NotificationRecipient> ValidateRecipients(IReadOnlyList<NotificationRecipient> recipients)
    {
        if (recipients.Count == 0 || recipients.Any(r => r.UserId == Guid.Empty))
            throw new InvalidOperationException("No valid notification recipients are available");
        if (options.EmailEnabled &&
            recipients.Any(r => string.IsNullOrWhiteSpace(r.Email) ||
                !MailAddress.TryCreate(r.Email, out var address) || address.Address != r.Email))
            throw new InvalidOperationException("Email delivery requires a valid address for every recipient");
        if (recipients.GroupBy(r => r.UserId).Any(g => g.Select(r => r.Email).Distinct().Count() > 1))
            throw new InvalidOperationException("Conflicting email addresses for the same recipient");
        return recipients.DistinctBy(r => r.UserId).ToArray();
    }

    private NotificationEvent? Parse(ReadOnlyMemory<byte> body)
    {

        var missionSource = options.MissionSource;
        if (missionSource is not ("Direct" or "Alert"))
            throw new InvalidOperationException("Notifications:MissionSource must be Direct or Alert");
        try
        {
            using var document = JsonDocument.Parse(body);
            var root = document.RootElement;
            var eventId = RequiredId(root, "eventId");
            if (root.GetProperty("version").GetInt32() != 1)
                throw new InvalidNotificationEventException("Unsupported event version");
            var eventType = RequiredText(root, "eventType");
            var payload = root.GetProperty("payload");

            if (eventType == "alert.created")
            {
                RequiredId(payload, "alertId");
                var type = RequiredText(payload, "type");
                // Older Alert deployments sent the sensor code as the alert type.
                var legacySensorCode = type is "AIR_TEMP" or "AIR_HUMIDITY" or "SOIL_MOISTURE" or "LIGHT" or "PH" or "WATER_LEVEL"
                    ? type
                    : null;
                if (legacySensorCode is not null)
                    type = "OUT_OF_RANGE";
                var severity = RequiredText(payload, "severity");
                var message = RequiredText(payload, "message");
                if (type is not ("OUT_OF_RANGE" or "DATA_TIMEOUT" or "LOW_BATTERY" or "COLLECTION_FAILED" or "MISSION_FAILED") ||
                    severity is not ("LOW" or "MEDIUM" or "HIGH" or "CRITICAL") || message.Length > 500)
                    throw new InvalidNotificationEventException("Invalid alert payload");
                // In Direct mode mission incidents are already handled by mission.status_changed.
                if (missionSource == "Direct" && (type == "MISSION_FAILED" ||
                    (type == "COLLECTION_FAILED" && payload.TryGetProperty("missionId", out var missionId) &&
                        missionId.ValueKind != JsonValueKind.Null))) return null;
                var title = legacySensorCode is null
                    ? $"Alert {severity}: {type}"
                    : $"Alert {severity}: {type} ({legacySensorCode})";
                return new NotificationEvent(eventId, eventType, "ALERT", title, message);
            }

            if (eventType == "mission.status_changed")
            {
                var missionId = RequiredId(payload, "missionId");
                RequiredId(payload, "farmId");
                RequiredId(payload, "uavId");
                RequiredId(payload, "gatewayId");
                payload.GetProperty("changedAt").GetDateTimeOffset();
                var status = RequiredText(payload, "newStatus");
                if (status is not ("DRAFT" or "PLANNED" or "RUNNING" or "COMPLETED" or "PARTIAL" or "FAILED" or "CANCELLED"))
                    throw new InvalidNotificationEventException("Unknown mission status");
                if (missionSource == "Alert" || status is not ("FAILED" or "PARTIAL")) return null;
                return new NotificationEvent(eventId, eventType, "MISSION", $"Mission {status}",
                    $"Mission {missionId} changed to {status}.");
            }

            throw new InvalidNotificationEventException("Unsupported event type");
        }
        catch (Exception exception) when (exception is JsonException or KeyNotFoundException or FormatException or InvalidOperationException)
        {
            throw new InvalidNotificationEventException("Malformed event payload", exception);
        }
    }

    private static Guid RequiredId(JsonElement element, string property)
    {
        if (!element.TryGetProperty(property, out var value) || value.ValueKind != JsonValueKind.String ||
            !value.TryGetGuid(out var id) || id == Guid.Empty)
            throw new InvalidNotificationEventException($"Invalid {property}");
        return id;
    }

    private static string RequiredText(JsonElement element, string property)
    {
        if (!element.TryGetProperty(property, out var value) || value.ValueKind != JsonValueKind.String ||
            string.IsNullOrWhiteSpace(value.GetString()))
            throw new InvalidNotificationEventException($"Invalid {property}");
        return value.GetString()!;
    }


}
