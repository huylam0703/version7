using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Commands;

public class DeleteNotificationCommand(Guid id, Guid userId) : ICommand<bool>
{
    public Guid Id { get; } = id;
    public Guid UserId { get; } = userId;
}

public sealed class DeleteNotificationCommandHandler(INotificationStore store)
    : ICommandHandler<DeleteNotificationCommand, bool>
{
    public async Task<Result<bool>> Handle(DeleteNotificationCommand request, CancellationToken cancellationToken)
        => await store.DeleteAsync(request.Id, request.UserId, cancellationToken);
}
