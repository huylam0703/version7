namespace NotificationService.Domain.Dtos;

public class NotificationResponse(
    Guid id,
    Guid userId,
    string title,
    string message,
    string type,
    bool isRead,
    DateTime createdAt,
    DateTime? readAt,
    Guid? sourceEventId)
{
    public Guid Id { get; } = id;
    public Guid UserId { get; } = userId;
    public string Title { get; } = title;
    public string Message { get; } = message;
    public string Type { get; } = type;
    public bool IsRead { get; } = isRead;
    public DateTime CreatedAt { get; } = createdAt;
    public DateTime? ReadAt { get; } = readAt;
    public Guid? SourceEventId { get; } = sourceEventId;
}

public class NotificationAuthResponse(string message, Guid userId)
{
    public string Message { get; } = message;
    public Guid UserId { get; } = userId;
}

public class UnreadCountResponse(int unreadCount)
{
    public int UnreadCount { get; } = unreadCount;
}

public class NotificationCreatedResponse(string message, Guid notificationId)
{
    public string Message { get; } = message;
    public Guid NotificationId { get; } = notificationId;
}

public class NotificationReadResponse(string message)
{
    public string Message { get; } = message;
}

public class NotificationsReadResponse(string message, int updatedCount)
{
    public string Message { get; } = message;
    public int UpdatedCount { get; } = updatedCount;
}
