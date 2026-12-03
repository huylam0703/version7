using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

using NotificationService.Application.Events;
using NotificationService.Domain.Entities;
using NotificationService.Infrastructure.Data;

namespace NotificationService.Infrastructure.Services;

internal sealed class NotificationEventStore(NotificationDbContext database)
    : INotificationEventStore
{
    public Task<bool> ContainsAsync(Guid eventId, CancellationToken cancellationToken)
        => database.ProcessedNotificationEvents.AnyAsync(e => e.EventId == eventId, cancellationToken);

    public async Task SaveAsync(
        NotificationEvent notificationEvent,
        IReadOnlyList<NotificationRecipient> targets,
        bool emailEnabled,
        bool pushEnabled,
        CancellationToken cancellationToken)
    {
        database.ProcessedNotificationEvents.Add(new ProcessedNotificationEvent
        {
            EventId = notificationEvent.EventId,
            EventType = notificationEvent.EventType,
            ProcessedAt = DateTime.UtcNow
        });

        foreach (var target in targets)
        {
            var notification = new Notification
            {
                UserId = target.UserId,
                SourceEventId = notificationEvent.EventId,
                Title = notificationEvent.Title,
                Message = notificationEvent.Message,
                Type = notificationEvent.NotificationType
            };
            database.Notifications.Add(notification);
            if (pushEnabled)
            {
                var subscriptions = await database.PushSubscriptions
                    .Where(s => s.UserId == target.UserId).Select(s => s.Id).ToListAsync(cancellationToken);
                database.PushDeliveries.AddRange(subscriptions.Select(id => new PushDelivery
                {
                    NotificationId = notification.Id,
                    SubscriptionId = id
                }));
            }
            if (emailEnabled)
                database.NotificationEmails.Add(new NotificationEmail
                {
                    EventId = notificationEvent.EventId,
                    UserId = target.UserId,
                    Recipient = target.Email!,
                    Subject = notificationEvent.Title,
                    Body = notificationEvent.Message
                });
        }

        try
        {
            // Commit the receipt, inbox entries and delivery jobs together.
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (exception.InnerException is SqlException { Number: 2601 or 2627 })
        {
            // Another consumer may have committed this event after our initial lookup.
            database.ChangeTracker.Clear();
            if (!await database.ProcessedNotificationEvents.AnyAsync(
                    e => e.EventId == notificationEvent.EventId, cancellationToken)) throw;
        }
    }
}
