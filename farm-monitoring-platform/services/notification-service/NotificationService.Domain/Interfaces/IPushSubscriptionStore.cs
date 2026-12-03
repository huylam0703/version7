namespace NotificationService.Domain.Interfaces;

public interface IPushSubscriptionStore
{
    Task<Guid?> RegisterAsync(Guid userId, string token, CancellationToken cancellationToken);
    Task UnregisterAsync(Guid id, Guid userId, CancellationToken cancellationToken);
}
