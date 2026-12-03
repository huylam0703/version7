using Farm.BuildingBlocks.Abstractions;
using Farm.BuildingBlocks.Application;
using FluentValidation;
using NotificationService.Domain.Entities;
using NotificationService.Domain.Interfaces;

namespace NotificationService.Application.Commands;

public class CreateNotificationCommand(Guid userId, string title, string message, string type) : ICommand<Guid>
{
    public Guid UserId { get; } = userId;
    public string Title { get; } = title;
    public string Message { get; } = message;
    public string Type { get; } = type;
}

public class CreateNotificationCommandValidator : AbstractValidator<CreateNotificationCommand>
{
    public CreateNotificationCommandValidator()
    {
        RuleFor(command => command.UserId).NotEmpty().WithMessage("UserId không hợp lệ.");
    }
}

public sealed class CreateNotificationCommandHandler(INotificationStore store)
    : ICommandHandler<CreateNotificationCommand, Guid>
{
    public async Task<Result<Guid>> Handle(CreateNotificationCommand request, CancellationToken cancellationToken)
        => await store.CreateAsync(new Notification
        {
            UserId = request.UserId,
            Title = request.Title,
            Message = request.Message,
            Type = request.Type,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        }, cancellationToken);
}
