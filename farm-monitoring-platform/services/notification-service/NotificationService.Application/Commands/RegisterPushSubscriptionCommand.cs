using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Commands;

public class RegisterPushSubscriptionCommand(Guid userId, string token) : ICommand<Guid?>
{
    public Guid UserId { get; } = userId;
    public string Token { get; } = token;
}

public sealed class RegisterPushSubscriptionCommandHandler(IPushSubscriptionStore service, NotificationDeliveryOptions options)
    : ICommandHandler<RegisterPushSubscriptionCommand, Guid?>
{
    public async Task<Result<Guid?>> Handle(RegisterPushSubscriptionCommand request, CancellationToken cancellationToken)
    {
        if (!options.PushEnabled)
            return new Error("PUSH_DISABLED", "Push notifications are disabled.");

        return await service.RegisterAsync(request.UserId, request.Token, cancellationToken);
    }
}
