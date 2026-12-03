using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using MediatR;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Commands;

public class UnregisterPushSubscriptionCommand(Guid id, Guid userId) : ICommand<Unit>
{
    public Guid Id { get; } = id;
    public Guid UserId { get; } = userId;
}

public sealed class UnregisterPushSubscriptionCommandHandler(IPushSubscriptionStore service)
    : ICommandHandler<UnregisterPushSubscriptionCommand, Unit>
{
    public async Task<Result<Unit>> Handle(UnregisterPushSubscriptionCommand request, CancellationToken cancellationToken)
    {
        await service.UnregisterAsync(request.Id, request.UserId, cancellationToken);
        return Result.Success();
    }
}
