namespace NotificationService.Domain.Entities;

public sealed class EmailPreference
{
    public Guid UserId { get; set; }
    public bool Enabled { get; set; } = true;
}

// Assignment is managed by ADMIN; it is not a self-service subscription.
public sealed class FarmNotificationRecipient
{
    public Guid FarmId { get; set; }
    public Guid UserId { get; set; }
}
