using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Commands;

public class MarkNotificationAsReadCommand(Guid id, Guid userId) : ICommand<bool>
{
    public Guid Id { get; } = id;
    public Guid UserId { get; } = userId;
}

public sealed class MarkNotificationAsReadCommandHandler(INotificationStore store)
    : ICommandHandler<MarkNotificationAsReadCommand, bool>
{
    public async Task<Result<bool>> Handle(MarkNotificationAsReadCommand request, CancellationToken cancellationToken)
        => await store.MarkAsReadAsync(request.Id, request.UserId, cancellationToken);
}
