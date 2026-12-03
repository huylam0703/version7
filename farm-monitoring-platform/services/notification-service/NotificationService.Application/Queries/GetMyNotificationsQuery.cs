using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using NotificationService.Domain.Dtos;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Queries;

public class GetMyNotificationsQuery(Guid userId) : IQuery<NotificationResponse[]>
{
    public Guid UserId { get; } = userId;
}

public sealed class GetMyNotificationsQueryHandler(INotificationStore store)
    : IQueryHandler<GetMyNotificationsQuery, NotificationResponse[]>
{
    public async Task<Result<NotificationResponse[]>> Handle(GetMyNotificationsQuery request, CancellationToken cancellationToken)
    {
        var notifications = await store.GetByUserIdAsync(request.UserId, cancellationToken);
        return notifications.Select(notification => new NotificationResponse(
            notification.Id, notification.UserId, notification.Title, notification.Message,
            notification.Type, notification.IsRead, notification.CreatedAt, notification.ReadAt,
            notification.SourceEventId)).ToArray();
    }
}
