using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Queries;

public class GetUnreadCountQuery(Guid userId) : IQuery<int>
{
    public Guid UserId { get; } = userId;
}

public sealed class GetUnreadCountQueryHandler(INotificationStore store)
    : IQueryHandler<GetUnreadCountQuery, int>
{
    public async Task<Result<int>> Handle(GetUnreadCountQuery request, CancellationToken cancellationToken)
        => await store.GetUnreadCountAsync(request.UserId, cancellationToken);
}
