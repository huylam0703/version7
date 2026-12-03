using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Commands;

public class MarkAllNotificationsAsReadCommand(Guid userId) : ICommand<int>
{
    public Guid UserId { get; } = userId;
}

public sealed class MarkAllNotificationsAsReadCommandHandler(INotificationStore store)
    : ICommandHandler<MarkAllNotificationsAsReadCommand, int>
{
    public async Task<Result<int>> Handle(MarkAllNotificationsAsReadCommand request, CancellationToken cancellationToken)
        => await store.MarkAllAsReadAsync(request.UserId, cancellationToken);
}
