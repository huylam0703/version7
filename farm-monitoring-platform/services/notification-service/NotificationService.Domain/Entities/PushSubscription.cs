namespace NotificationService.Domain.Entities;

public sealed class PushSubscription
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public string Token { get; set; } = "";
    public string TokenHash { get; set; } = "";
}
