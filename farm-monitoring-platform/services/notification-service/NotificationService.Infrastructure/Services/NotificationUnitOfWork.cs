using Farm.BuildingBlocks.Abstractions;

namespace NotificationService.Infrastructure.Services;

// The notification stores commit their own changes, including explicit transactions.
internal sealed class NotificationUnitOfWork : IUnitOfWork
{
    public Task<int> SaveChangesAsync(CancellationToken ct = default) => Task.FromResult(0);
}
