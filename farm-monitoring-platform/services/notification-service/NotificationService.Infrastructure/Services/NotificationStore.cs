using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Interfaces;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Infrastructure.Services;

internal sealed class NotificationStore(NotificationDbContext database, IConfiguration configuration) : INotificationStore
{
    public async Task<IReadOnlyList<Notification>> GetByUserIdAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        return await database.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == userId)
            .OrderByDescending(n => n.CreatedAt)
            .ToListAsync(cancellationToken);
    }

    public async Task<int> GetUnreadCountAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        return await database.Notifications
            .CountAsync(
                n => n.UserId == userId && !n.IsRead,
                cancellationToken);
    }

    public async Task<Guid> CreateAsync(
        Notification notification,
        CancellationToken cancellationToken = default)
    {
        database.Notifications.Add(notification);
        if (configuration.GetValue("Push:Enabled", false))
        {
            var subscriptions = await database.PushSubscriptions
                .Where(s => s.UserId == notification.UserId)
                .Select(s => s.Id).ToListAsync(cancellationToken);
            database.PushDeliveries.AddRange(subscriptions.Select(id => new PushDelivery
            {
                NotificationId = notification.Id,
                SubscriptionId = id
            }));
        }
        // Persist the inbox entry and its push jobs in one transaction.
        await database.SaveChangesAsync(cancellationToken);
        return notification.Id;
    }

    public async Task<bool> MarkAsReadAsync(
        Guid notificationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var ownedNotification = database.Notifications
            .Where(n => n.Id == notificationId && n.UserId == userId);

        // Only the first update sets ReadAt, even when requests run concurrently.
        var updated = await ownedNotification
            .Where(n => !n.IsRead)
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(n => n.IsRead, true)
                    .SetProperty(n => n.ReadAt, DateTime.UtcNow),
                cancellationToken);

        return updated > 0 || await ownedNotification.AnyAsync(cancellationToken);
    }

    public async Task<int> MarkAllAsReadAsync(
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        return await database.Notifications
            .Where(n => n.UserId == userId && !n.IsRead)
            .ExecuteUpdateAsync(
                setters => setters
                    .SetProperty(n => n.IsRead, true)
                    .SetProperty(n => n.ReadAt, DateTime.UtcNow),
                cancellationToken);
    }

    public async Task<bool> DeleteAsync(
        Guid notificationId,
        Guid userId,
        CancellationToken cancellationToken = default)
    {
        var deletedCount = await database.Notifications
            .Where(n => n.Id == notificationId && n.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);

        return deletedCount > 0;
    }
}
