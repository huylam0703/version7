namespace NotificationService.Application.Events;

public class NotificationEvent(Guid eventId, string eventType, string notificationType, string title, string message)
{
    public Guid EventId { get; } = eventId;
    public string EventType { get; } = eventType;
    public string NotificationType { get; } = notificationType;
    public string Title { get; } = title;
    public string Message { get; } = message;
}
public class NotificationRecipient
{
    public Guid UserId { get; init; }
    public string? Email { get; init; }
}

public interface INotificationRecipients
{
    Task<IReadOnlyList<NotificationRecipient>> GetAsync(CancellationToken cancellationToken);
}

public interface INotificationEventStore
{
    Task<bool> ContainsAsync(Guid eventId, CancellationToken cancellationToken);

    Task SaveAsync(
        NotificationEvent notificationEvent,
        IReadOnlyList<NotificationRecipient> targets,
        bool emailEnabled,
        bool pushEnabled,
        CancellationToken cancellationToken);
}
